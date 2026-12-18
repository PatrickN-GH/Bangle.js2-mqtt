import importlib.util
import pathlib
import unittest

MODULE_PATH = pathlib.Path(__file__).parents[1] / "android-bridge" / "mqtt_bridge.py"
SPEC = importlib.util.spec_from_file_location("mqtt_bridge", MODULE_PATH)
mqtt_bridge = importlib.util.module_from_spec(SPEC)
SPEC.loader.exec_module(mqtt_bridge)


class FakeDevice:
    def __init__(self, address, name):
        self.address = address
        self.name = name


class BridgeTests(unittest.TestCase):
    def test_chunked_splits_payload(self):
        self.assertEqual(list(mqtt_bridge.chunked(b"abcdef", 2)), [b"ab", b"cd", b"ef"])

    def test_chunked_rejects_invalid_size(self):
        with self.assertRaises(ValueError):
            list(mqtt_bridge.chunked(b"abc", 0))

    def test_select_device_by_address(self):
        devices = [FakeDevice("AA:BB", "Bangle.js 2"), FakeDevice("CC:DD", "Other")]
        selected = mqtt_bridge.select_device(devices, "Bangle", "cc:dd")
        self.assertEqual(selected.address, "CC:DD")

    def test_select_device_by_name_prefix(self):
        devices = [FakeDevice("AA:BB", "Bangle.js 2"), FakeDevice("CC:DD", "Other")]
        selected = mqtt_bridge.select_device(devices, "Bangle", None)
        self.assertEqual(selected.address, "AA:BB")

    def test_select_device_returns_none_when_missing(self):
        devices = [FakeDevice("AA:BB", "Other")]
        self.assertIsNone(mqtt_bridge.select_device(devices, "Bangle", None))


if __name__ == "__main__":
    unittest.main()
