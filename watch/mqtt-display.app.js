var defaultConfig = {
  clientId: "bangle2-mqtt",
  username: "",
  password: "",
  topic: "home/#",
  keepAlive: 60,
  reconnectDelay: 5000
};

function toBytes(data) {
  if (typeof data === "string") {
    var result = [];
    for (var i = 0; i < data.length; i++) result.push(data.charCodeAt(i) & 255);
    return result;
  }
  if (data instanceof Array) return data.slice(0);
  if (data && data.buffer) {
    var view = new Uint8Array(data.buffer, data.byteOffset || 0, data.byteLength);
    var out = [];
    for (var j = 0; j < view.length; j++) out.push(view[j]);
    return out;
  }
  if (data && data.length !== undefined) {
    var array = [];
    for (var k = 0; k < data.length; k++) array.push(data[k] & 255);
    return array;
  }
  return [];
}

function pushUtf8(bytes, code) {
  if (code < 0x80) {
    bytes.push(code);
  } else if (code < 0x800) {
    bytes.push(0xC0 | (code >> 6), 0x80 | (code & 63));
  } else if (code < 0x10000) {
    bytes.push(0xE0 | (code >> 12), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  } else {
    bytes.push(0xF0 | (code >> 18), 0x80 | ((code >> 12) & 63), 0x80 | ((code >> 6) & 63), 0x80 | (code & 63));
  }
}

function utf8Bytes(value) {
  var text = String(value);
  var bytes = [];
  for (var i = 0; i < text.length; i++) {
    var code = text.charCodeAt(i);
    if (code >= 0xD800 && code <= 0xDBFF && i + 1 < text.length) {
      var next = text.charCodeAt(i + 1);
      if (next >= 0xDC00 && next <= 0xDFFF) {
        code = 0x10000 + ((code - 0xD800) << 10) + (next - 0xDC00);
        i++;
      }
    }
    if (code >= 0xD800 && code <= 0xDFFF) code = 0xFFFD;
    pushUtf8(bytes, code);
  }
  return bytes;
}

function utf8Decode(bytes) {
  var text = "";
  var i = 0;
  while (i < bytes.length) {
    var first = bytes[i++];
    var code;
    if (first < 0x80) {
      code = first;
    } else if ((first & 0xE0) === 0xC0 && i < bytes.length) {
      code = ((first & 31) << 6) | (bytes[i++] & 63);
    } else if ((first & 0xF0) === 0xE0 && i + 1 < bytes.length) {
      code = ((first & 15) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    } else if ((first & 0xF8) === 0xF0 && i + 2 < bytes.length) {
      code = ((first & 7) << 18) | ((bytes[i++] & 63) << 12) | ((bytes[i++] & 63) << 6) | (bytes[i++] & 63);
    } else {
      code = 0xFFFD;
    }
    if (code <= 0xFFFF) {
      text += String.fromCharCode(code);
    } else {
      code -= 0x10000;
      text += String.fromCharCode(0xD800 + (code >> 10), 0xDC00 + (code & 1023));
    }
  }
  return text;
}

function encodeString(value) {
  var bytes = utf8Bytes(value);
  return [(bytes.length >> 8) & 255, bytes.length & 255].concat(bytes);
}

function encodeRemainingLength(length) {
  var bytes = [];
  do {
    var digit = length % 128;
    length = Math.floor(length / 128);
    if (length > 0) digit |= 128;
    bytes.push(digit);
  } while (length > 0);
  return bytes;
}

function makePacket(header, body) {
  return [header].concat(encodeRemainingLength(body.length), body);
}

function encodeConnect(options) {
  var keepAlive = options.keepAlive || 60;
  var flags = 0x02;
  var payload = encodeString(options.clientId || "bangle2-mqtt");
  if (options.username || options.password) {
    flags |= 0x80;
    payload = payload.concat(encodeString(options.username || ""));
  }
  if (options.password) {
    flags |= 0x40;
    payload = payload.concat(encodeString(options.password));
  }
  var body = [0, 4, 77, 81, 84, 84, 4, flags, (keepAlive >> 8) & 255, keepAlive & 255].concat(payload);
  return makePacket(0x10, body);
}

function encodeSubscribe(topic, packetId) {
  var body = [(packetId >> 8) & 255, packetId & 255].concat(encodeString(topic), [0]);
  return makePacket(0x82, body);
}

function encodePuback(packetId) {
  return makePacket(0x40, [(packetId >> 8) & 255, packetId & 255]);
}

function encodePingreq() {
  return [0xC0, 0x00];
}

function encodeDisconnect() {
  return [0xE0, 0x00];
}

function createParser(onPacket) {
  var buffer = [];
  return function(data) {
    buffer = buffer.concat(toBytes(data));
    while (buffer.length >= 2) {
      var multiplier = 1;
      var remaining = 0;
      var pos = 1;
      var digit;
      do {
        if (pos >= buffer.length) return;
        digit = buffer[pos++];
        remaining += (digit & 127) * multiplier;
        multiplier *= 128;
      } while (digit & 128);
      if (remaining > 2048) {
        buffer = [];
        return;
      }
      var total = pos + remaining;
      if (buffer.length < total) return;
      var header = buffer[0];
      var body = buffer.slice(pos, total);
      buffer = buffer.slice(total);
      onPacket(header, body);
    }
  };
}

function parsePublish(header, body) {
  if (body.length < 2) return null;
  var qos = (header >> 1) & 3;
  var topicLength = (body[0] << 8) | body[1];
  if (body.length < 2 + topicLength) return null;
  var topic = utf8Decode(body.slice(2, 2 + topicLength));
  var offset = 2 + topicLength;
  var packetId;
  if (qos > 0) {
    if (body.length < offset + 2) return null;
    packetId = (body[offset] << 8) | body[offset + 1];
    offset += 2;
  }
  return {
    topic: topic,
    payload: utf8Decode(body.slice(offset)),
    qos: qos,
    packetId: packetId
  };
}

function loadConfig() {
  var config = {};
  var key;
  for (key in defaultConfig) config[key] = defaultConfig[key];
  try {
    var raw = require("Storage").read("mqtt-display.config");
    if (raw) {
      var saved = JSON.parse(raw);
      for (key in saved) {
        if (saved.hasOwnProperty(key)) config[key] = saved[key];
      }
    }
  } catch (e) {}
  return config;
}

function truncate(text, maxLength) {
  text = String(text || "");
  return text.length > maxLength ? text.substr(0, maxLength - 3) + "..." : text;
}

function wrap(text, maxChars, maxLines) {
  text = String(text || "");
  var lines = [];
  for (var i = 0; i < text.length && lines.length < maxLines; i += maxChars) {
    lines.push(text.substr(i, maxChars));
  }
  if (lines.length === maxLines && text.length > maxLines * maxChars) {
    lines[maxLines - 1] = truncate(lines[maxLines - 1], maxChars);
  }
  return lines;
}

function startApp() {
  var config = loadConfig();
  var connected = false;
  var awaitingPing = false;
  var closed = false;
  var status = "Waiting for phone";
  var currentTopic = "";
  var currentPayload = "";
  var connectTimer;
  var pingTimer;

  function draw() {
    g.clear(1);
    g.setFont("6x8");
    g.drawString("X", 5, 5);
    g.drawString("MQTT", 30, 5);
    g.drawString(truncate(status, 27), 5, 30);
    if (currentTopic) g.drawString(truncate(currentTopic, 27), 5, 60);
    var lines = wrap(currentPayload, 27, 4);
    for (var i = 0; i < lines.length; i++) g.drawString(lines[i], 5, 85 + i * 12);
    g.flip();
  }

  function drawStatus(value) {
    status = value;
    draw();
  }

  function send(bytes) {
    try {
      Bluetooth.write(bytes);
      return true;
    } catch (e) {
      return false;
    }
  }

  function sendConnect() {
    if (closed) return;
    connected = false;
    awaitingPing = false;
    drawStatus("Connecting...");
    if (!send(encodeConnect(config))) drawStatus("BLE not ready");
  }

  function onPacket(header, body) {
    var type = header >> 4;
    if (type === 2) {
      if (body.length >= 2 && body[1] === 0) {
        connected = true;
        awaitingPing = false;
        drawStatus("Subscribing...");
        send(encodeSubscribe(config.topic, 1));
      } else {
        connected = false;
        drawStatus("MQTT error " + (body.length > 1 ? body[1] : "?"));
      }
    } else if (type === 3) {
      var publish = parsePublish(header, body);
      if (publish) {
        currentTopic = publish.topic;
        currentPayload = publish.payload;
        drawStatus("Received");
        if (publish.qos === 1 && publish.packetId) send(encodePuback(publish.packetId));
      }
    } else if (type === 9) {
      drawStatus("Subscribed");
    } else if (type === 13) {
      awaitingPing = false;
      drawStatus("Connected");
    }
  }

  var parser = createParser(onPacket);

  function onBluetoothData(data) {
    parser(data);
  }

  function onBleConnect() {
    sendConnect();
  }

  function onBleDisconnect() {
    connected = false;
    awaitingPing = false;
    drawStatus("Waiting for phone");
  }

  function onTouch(event) {
    if (event.x < 24 && event.y < 24) closeApp();
  }

  function closeApp() {
    if (closed) return;
    closed = true;
    clearInterval(connectTimer);
    clearInterval(pingTimer);
    send(encodeDisconnect());
    Bluetooth.removeListener("data", onBluetoothData);
    NRF.removeListener("connect", onBleConnect);
    NRF.removeListener("disconnect", onBleDisconnect);
    Bangle.removeListener("touch", onTouch);
    Bangle.setUI();
  }

  Bangle.setUI("updown", function(dir) {
    if (dir === 0) closeApp();
  });
  Bangle.on("touch", onTouch);
  Bluetooth.on("data", onBluetoothData);
  NRF.on("connect", onBleConnect);
  NRF.on("disconnect", onBleDisconnect);
  connectTimer = setInterval(function() {
    if (!connected) sendConnect();
  }, config.reconnectDelay);
  pingTimer = setInterval(function() {
    if (!connected) return;
    if (awaitingPing) {
      connected = false;
      drawStatus("Broker lost");
      return;
    }
    awaitingPing = true;
    send(encodePingreq());
  }, Math.max(10, Math.floor(config.keepAlive / 2)) * 1000);
  draw();
  sendConnect();
}

if (typeof Bangle !== "undefined" && typeof Bluetooth !== "undefined" && typeof NRF !== "undefined") startApp();

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    toBytes: toBytes,
    utf8Bytes: utf8Bytes,
    utf8Decode: utf8Decode,
    encodeConnect: encodeConnect,
    encodeSubscribe: encodeSubscribe,
    encodePuback: encodePuback,
    encodePingreq: encodePingreq,
    encodeDisconnect: encodeDisconnect,
    createParser: createParser,
    parsePublish: parsePublish
  };
}
