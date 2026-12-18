# Bangle.js2 MQTT

MQTT-Daten auf der Bangle.js v2 anzeigen. Die Watch hat kein WLAN und baut deshalb keine direkte TCP-Verbindung zum Broker auf. Stattdessen funktioniert die Verbindung über Bluetooth:

```text
Bangle.js v2  -- BLE UART -->  Android mit Termux  -- TCP -->  lokaler MQTT-Broker
```

Die Android-Bridge ist ein transparenter Byte-Stream zwischen dem MQTT-Protokoll auf der Watch und dem TCP-Socket des Brokers. Broker-Adresse und Port werden nur auf dem Smartphone konfiguriert.

## Dateien

- `watch/mqtt-display.app.js`: Bangle.js-App mit MQTT-Client und Anzeige
- `watch/mqtt-display.info`: Launcher-Informationen für die Watch
- `watch/mqtt-display.config.example`: Beispielkonfiguration für Topic und Zugangsdaten
- `android-bridge/mqtt_bridge.py`: Android-Bridge über Termux und Bluetooth LE
- `android-bridge/requirements.txt`: Python-Abhängigkeit der Bridge
- `tests/`: Tests für MQTT-Pakete und Bridge-Hilfsfunktionen

## Watch einrichten

1. Lade `mqtt-display.app.js` und `mqtt-display.info` über den Espruino IDE in den Storage der Bangle.js.
2. Kopiere `mqtt-display.config.example` auf der Watch als `mqtt-display.config` und passe sie an:
   - `clientId`: eindeutige MQTT-Client-ID
   - `topic`: MQTT-Topic-Filter, zum Beispiel `home/#`
   - `username` und `password`: nur ausfüllen, wenn der Broker eine Authentifizierung verlangt
   - `keepAlive`: MQTT-Keepalive in Sekunden
3. Starte die App **MQTT Display** über den Launcher der Watch.

Die App zeigt Verbindungsstatus, Topic und die letzten empfangenen Daten an. Ein kurzer Druck auf die Seitentaste oder ein Tipp auf das **X** oben links beendet die App.

## Android-Bridge einrichten

Die Bridge läuft auf Android mit [Termux](https://termux.dev/). Kopiere den Ordner `android-bridge` auf das Smartphone und führe dort aus:

```sh
pkg install python
pip install -r requirements.txt
python3 mqtt_bridge.py --host 192.168.1.10 --port 1883
```

`--host` muss die IP oder der Hostname des MQTT-Brokers sein, wie er **vom Smartphone aus erreichbar** ist. `localhost` auf dem Smartphone zeigt nicht auf einen Broker auf einem anderen Rechner. Optional kann die Watch per `--name` oder `--address` ausgewählt werden:

```sh
python3 mqtt_bridge.py --host 192.168.1.10 --address AA:BB:CC:DD:EE:FF
```

Starte die Watch-App, bevor du die Bridge startest. Die Bridge sucht die Watch, verbindet sich über Bluetooth und öffnet anschließend den TCP-Socket zum Broker. Bei Verbindungsproblemen wiederholt sie den Vorgang automatisch.

## Daten testen

Von einem Rechner im gleichen Netzwerk wie der Broker:

```sh
mosquitto_pub -h 192.168.1.10 -t home/temp -m "21.5"
```

Die Watch abonniert standardmäßig `home/#` und sollte Topic und Payload anzeigen.

## Tests

```sh
node --test tests/test_watch_app.js
python3 -m unittest tests/test_bridge.py
```

## Hinweis zur Sicherheit

MQTT läuft über die Bluetooth-Verbindung des Smartphones. Verwende nur vertrauenswürdige Geräte und Netzwerke. Zugangsdaten werden in der Watch-Konfiguration gespeichert und beim MQTT-Connect an den Broker übergeben.
