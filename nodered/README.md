# Node-RED als MQTT-zu-HTTPS-Middleware

Diese Anleitung beschreibt den Aufbau eines Flows in einem bereits vorhandenen Node-RED-System.

## Datenfluss

```text
MQTT Broker → MQTT In → Function (Cache) → HTTP Endpoint → JSON Antwort
```

## Flow erstellen

1. Füge einen **MQTT In**-Knoten hinzu:
   - Broker: Konfiguration deines lokalen MQTT-Brokers
   - Topic: `home/#`
   - QoS: `0`
2. Verbinde ihn mit einem **Function**-Knoten mit diesem Code:

```js
const value = {
  topic: msg.topic,
  payload: msg.payload.toString(),
  receivedAt: new Date().toISOString()
};
context.global.set('mqtt:' + msg.topic, value);
return null;
```

3. Füge einen **HTTP In**-Knoten hinzu:
   - Method: `GET`
   - URL: `/api/mqtt/latest`
4. Verbinde ihn mit einem weiteren **Function**-Knoten:

```js
const topic = msg.req.query.topic || 'home/temp';
const key = 'mqtt:' + topic;
const value = context.global.get(key) || {
  topic: topic,
  payload: '',
  receivedAt: null
};
msg.payload = JSON.stringify(value);
msg.headers = { 'Content-Type': 'application/json' };
return msg;
```

5. Verbinde den Function-Knoten mit einem **HTTP Response**-Knoten und deploye den Flow.

## Testen

Publiziere eine Testnachricht:

```sh
mosquitto_pub -h 192.168.1.10 -t home/temp -m "21.5"
```

Frage den Endpoint ab:

```sh
curl "http://192.168.1.20:1880/api/mqtt/latest?topic=home/temp"
```

Erwartete Antwort:

```json
{
  "topic": "home/temp",
  "payload": "21.5",
  "receivedAt": "2026-01-01T12:00:00Z"
}
```

## HTTPS für Bangle.js

Bangle.js Gadgetbridge benötigt HTTPS mit einem gültigen Zertifikat. Stelle Caddy oder Nginx vor Node-RED und verwende einen öffentlich gültigen Hostnamen, zum Beispiel:

```text
https://mqtt.example.com/api/mqtt/latest?topic=home/temp
```

Sichere den Endpoint mit einem API-Token oder einer Reverse-Proxy-Authentifizierung ab. Der Node-RED-Editor und der MQTT-Broker sollten nicht unnötig öffentlich erreichbar sein.
