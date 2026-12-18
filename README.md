# Bangle.js2 MQTT

MQTT-Daten auf der Bangle.js v2 anzeigen. Die Watch hat kein WLAN. Es gibt zwei Möglichkeiten:

1. **Direkte BLE-Brücke mit Termux:** Die Watch spricht rohes MQTT über Bluetooth, das Smartphone leitet die Bytes per TCP an den Broker weiter.
2. **Vorhandenes Node-RED mit Bangle.js Gadgetbridge:** Die Watch fragt einen HTTPS-JSON-Endpoint ab, den Node-RED aus MQTT-Daten erzeugt.

```text
Variante 1: Bangle.js v2 -- BLE UART --> Android/Termux -- TCP --> MQTT Broker
Variante 2: Bangle.js v2 -- Gadgetbridge --> HTTPS/JSON --> Node-RED --> MQTT Broker
```

## Dateien

- `watch/mqtt-display.app.js`: Watch-App für die direkte BLE/Termux-Brücke
- `watch/mqtt-display.info`: Launcher-Informationen für Variante 1
- `watch/mqtt-display.config.example`: Konfiguration für Variante 1
- `watch/mqtt-display-http.app.js`: alternative Watch-App für Node-RED und Gadgetbridge
- `watch/mqtt-display-http.info`: Launcher-Informationen für Variante 2
- `watch/mqtt-display-http.config.example`: Konfiguration für Variante 2
- `android-bridge/mqtt_bridge.py`: Termux-Bridge für Variante 1
- `android-bridge/requirements.txt`: Python-Abhängigkeit der Termux-Bridge
- `nodered/README.md`: Aufbau des Node-RED-Flows für Variante 2
- `tests/`: Tests für beide Watch-Apps und die Bridge

## Variante 1: Direkte BLE-Brücke mit Termux

### Watch einrichten

1. Lade `mqtt-display.app.js` und `mqtt-display.info` über die Espruino IDE in den Storage der Bangle.js.
2. Kopiere `mqtt-display.config.example` auf der Watch als `mqtt-display.config` und passe sie an:
   - `clientId`: eindeutige MQTT-Client-ID
   - `topic`: MQTT-Topic-Filter, zum Beispiel `home/#`
   - `username` und `password`: nur ausfüllen, wenn der Broker eine Authentifizierung verlangt
   - `keepAlive`: MQTT-Keepalive in Sekunden
3. Starte die App **MQTT Display** über den Launcher der Watch.

### Android-Bridge einrichten

Die Bridge läuft auf Android mit [Termux](https://termux.dev/). Kopiere den Ordner `android-bridge` auf das Smartphone und führe dort aus:

```sh
pkg install python
pip install -r requirements.txt
python3 mqtt_bridge.py --host 192.168.1.10 --port 1883
```

`--host` muss die IP oder der Hostname des MQTT-Brokers sein, wie er **vom Smartphone aus erreichbar** ist. Optional kann die Watch per `--name` oder `--address` ausgewählt werden:

```sh
python3 mqtt_bridge.py --host 192.168.1.10 --address AA:BB:CC:DD:EE:FF
```

Starte die Watch-App, bevor du die Bridge startest. Die Bridge sucht die Watch, verbindet sich über Bluetooth und öffnet anschließend den TCP-Socket zum Broker. Bei Verbindungsproblemen wiederholt sie den Vorgang automatisch.

### Daten testen

Von einem Rechner im gleichen Netzwerk wie der Broker:

```sh
mosquitto_pub -h 192.168.1.10 -t home/temp -m "21.5"
```

Die Watch abonniert standardmäßig `home/#` und sollte Topic und Payload anzeigen.

## Variante 2: Vorhandenes Node-RED mit Bangle.js Gadgetbridge

1. Erstelle den in [nodered/README.md](nodered/README.md) beschriebenen Flow. Der Endpoint lautet `/api/mqtt/latest?topic=...`.
2. Stelle Caddy oder Nginx mit einem gültigen HTTPS-Zertifikat und einer Authentifizierung vor Node-RED.
3. Installiere **Bangle.js Gadgetbridge** auf dem Smartphone und die **Android Integration**-App auf der Watch.
4. Aktiviere in den Gadgetbridge-Geräteeinstellungen **Allow Internet Access**.
5. Lade `mqtt-display-http.app.js` und `mqtt-display-http.info` in den Storage der Watch.
6. Kopiere `mqtt-display-http.config.example` als `mqtt-display-http.config` und setze:
   - `baseUrl`: HTTPS-Adresse des Node-RED-Systems, zum Beispiel `https://mqtt.example.com`
   - `topic`: abzufragendes MQTT-Topic, zum Beispiel `home/temp`
   - `pollInterval`: Abfrageintervall in Millisekunden
7. Starte die App **MQTT HTTP**.

Diese Variante benötigt **kein Termux** und kein rohes MQTT auf der Watch. Das Smartphone stellt die HTTPS-Anfrage an Node-RED; die Watch zeigt die JSON-Antwort an.

## Tests

```sh
node --test tests/test_watch_app.js
node --test tests/test_watch_http_app.js
python3 -m unittest tests/test_bridge.py
```

## Hinweis zur Sicherheit

Bei Variante 1 werden MQTT-Zugangsdaten in der Watch-Konfiguration gespeichert und beim MQTT-Connect an den Broker übergeben. Bei Variante 2 bleiben die Broker-Zugangsdaten in Node-RED; der HTTPS-Endpoint muss zusätzlich abgesichert werden. Verwende nur vertrauenswürdige Geräte und Netzwerke.
