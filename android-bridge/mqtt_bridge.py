#!/usr/bin/env python3
import argparse
import asyncio
import logging

NUS_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
NUS_RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
NUS_TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"


def chunked(data, size):
    if size < 1:
        raise ValueError("size must be positive")
    for offset in range(0, len(data), size):
        yield data[offset : offset + size]


def select_device(devices, name, address):
    for device in devices:
        if address and device.address.lower() == address.lower():
            return device
        if not address and (device.name or "").startswith(name):
            return device
    return None


async def bridge_once(args):
    from bleak import BleakClient, BleakScanner

    logging.info("Scanning for %s", args.address or f"name prefix {args.name!r}")
    devices = await BleakScanner.discover(timeout=args.scan_timeout)
    device = select_device(devices.values(), args.name, args.address)
    if device is None:
        raise RuntimeError("Bangle.js not found; start the watch app and try again")

    logging.info("Connecting to %s (%s)", device.name, device.address)
    async with BleakClient(device) as client:
        services = await client.get_services()
        service = services.get_service(NUS_SERVICE_UUID)
        if service is None:
            raise RuntimeError("Nordic UART service not found on the watch")
        rx_characteristic = service.get_characteristic(NUS_RX_UUID)
        tx_characteristic = service.get_characteristic(NUS_TX_UUID)
        if rx_characteristic is None or tx_characteristic is None:
            raise RuntimeError("Nordic UART characteristics not found on the watch")

        loop = asyncio.get_running_loop()
        queue = asyncio.Queue(maxsize=100)

        def enqueue(data):
            if not queue.full():
                queue.put_nowait(data)

        def on_notification(sender, data):
            loop.call_soon_threadsafe(enqueue, bytes(data))

        await client.start_notify(tx_characteristic, on_notification)
        reader, writer = await asyncio.open_connection(args.host, args.port)
        logging.info("Connected to MQTT broker %s:%s", args.host, args.port)

        async def ble_to_tcp():
            while True:
                data = await queue.get()
                writer.write(data)
                await writer.drain()

        async def tcp_to_ble():
            while True:
                data = await reader.read(1024)
                if not data:
                    raise ConnectionError("MQTT broker closed the connection")
                for chunk in chunked(data, args.ble_chunk):
                    await client.write_gatt_char(rx_characteristic, chunk, response=True)

        tasks = [asyncio.create_task(ble_to_tcp()), asyncio.create_task(tcp_to_ble())]
        done, pending = await asyncio.wait(tasks, return_when=asyncio.FIRST_COMPLETED)
        for task in pending:
            task.cancel()
        writer.close()
        try:
            await writer.wait_closed()
        except Exception:
            pass
        for task in done:
            task.result()


async def run(args):
    while True:
        try:
            await bridge_once(args)
        except asyncio.CancelledError:
            raise
        except Exception as error:
            logging.error("%s", error)
        logging.info("Reconnecting in %s seconds", args.reconnect_delay)
        await asyncio.sleep(args.reconnect_delay)


def main():
    parser = argparse.ArgumentParser(description="Bridge Bangle.js BLE UART to a local MQTT broker")
    parser.add_argument("--host", required=True, help="MQTT broker hostname or IP reachable from the phone")
    parser.add_argument("--port", type=int, default=1883, help="MQTT broker TCP port")
    parser.add_argument("--name", default="Bangle", help="BLE device name prefix")
    parser.add_argument("--address", help="BLE device address; overrides --name")
    parser.add_argument("--scan-timeout", type=int, default=30, help="BLE scan timeout in seconds")
    parser.add_argument("--ble-chunk", type=int, default=20, help="Maximum BLE write size in bytes")
    parser.add_argument("--reconnect-delay", type=int, default=5, help="Reconnect delay in seconds")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
    try:
        asyncio.run(run(args))
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
