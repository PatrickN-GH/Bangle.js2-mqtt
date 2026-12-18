var defaultHttpConfig = {
  baseUrl: "https://mqtt.example.com",
  topic: "home/temp",
  pollInterval: 10000,
  requestTimeout: 15000
};

function loadHttpConfig() {
  var config = {};
  var key;
  for (key in defaultHttpConfig) config[key] = defaultHttpConfig[key];
  try {
    var raw = require("Storage").read("mqtt-display-http.config");
    if (raw) {
      var saved = JSON.parse(raw);
      for (key in saved) {
        if (saved.hasOwnProperty(key)) config[key] = saved[key];
      }
    }
  } catch (e) {}
  return config;
}

function buildHttpUrl(config) {
  var base = String(config.baseUrl || "").replace(/\/+$/, "");
  return base + "/api/mqtt/latest?topic=" + encodeURIComponent(config.topic);
}

function parseHttpMessage(message) {
  if (!message || message.t !== "http") return null;
  if (message.err) return { error: String(message.err) };
  var response = message.resp;
  if (typeof response === "string") {
    try {
      response = JSON.parse(response);
    } catch (e) {
      return { error: "Invalid JSON response" };
    }
  }
  if (!response || typeof response !== "object") return { error: "Empty response" };
  return {
    topic: response.topic === undefined ? "" : String(response.topic),
    payload: response.payload === undefined ? "" : String(response.payload),
    receivedAt: response.receivedAt === undefined ? "" : String(response.receivedAt)
  };
}

function truncateHttp(text, maxLength) {
  text = String(text || "");
  return text.length > maxLength ? text.substr(0, maxLength - 3) + "..." : text;
}

function wrapHttp(text, maxChars, maxLines) {
  text = String(text || "");
  var lines = [];
  for (var i = 0; i < text.length && lines.length < maxLines; i += maxChars) {
    lines.push(text.substr(i, maxChars));
  }
  if (lines.length === maxLines && text.length > maxLines * maxChars) {
    lines[maxLines - 1] = truncateHttp(lines[maxLines - 1], maxChars);
  }
  return lines;
}

function startHttpApp() {
  var config = loadHttpConfig();
  var closed = false;
  var awaitingResponse = false;
  var status = "Waiting for Gadgetbridge";
  var currentTopic = "";
  var currentPayload = "";
  var incoming = "";
  var pollTimer;
  var startTimer;
  var responseTimer;

  function draw() {
    g.clear(1);
    g.setFont("6x8");
    g.drawString("X", 5, 5);
    g.drawString("MQTT HTTP", 30, 5);
    g.drawString(truncateHttp(status, 27), 5, 30);
    if (currentTopic) g.drawString(truncateHttp(currentTopic, 27), 5, 60);
    var lines = wrapHttp(currentPayload, 27, 4);
    for (var i = 0; i < lines.length; i++) g.drawString(lines[i], 5, 85 + i * 12);
    g.flip();
  }

  function drawStatus(value) {
    status = value;
    draw();
  }

  function requestData() {
    if (closed || awaitingResponse) return;
    awaitingResponse = true;
    drawStatus("Requesting...");
    try {
      Bluetooth.println(JSON.stringify({
        t: "http",
        url: buildHttpUrl(config),
        id: "mqtt-http"
      }));
    } catch (e) {
      awaitingResponse = false;
      drawStatus("BLE not ready");
      return;
    }
    responseTimer = setTimeout(function() {
      if (!closed && awaitingResponse) {
        awaitingResponse = false;
        drawStatus("Request timeout");
      }
    }, config.requestTimeout);
  }

  function onHttpMessage(message) {
    if (!message || message.t !== "http" || message.id !== "mqtt-http") return;
    if (responseTimer) clearTimeout(responseTimer);
    awaitingResponse = false;
    var result = parseHttpMessage(message);
    if (!result) return;
    if (result.error) {
      drawStatus(result.error);
      return;
    }
    currentTopic = result.topic;
    currentPayload = result.payload;
    drawStatus("Received");
  }

  function onBluetoothData(data) {
    incoming += data;
    var lines = incoming.split("\n");
    incoming = lines.pop();
    for (var i = 0; i < lines.length; i++) {
      var line = lines[i].trim();
      if (!line || line[0] !== "{") continue;
      try {
        onHttpMessage(JSON.parse(line));
      } catch (e) {}
    }
  }

  function onTouch(event) {
    if (event.x < 24 && event.y < 24) closeApp();
  }

  function closeApp() {
    if (closed) return;
    closed = true;
    clearInterval(pollTimer);
    clearTimeout(startTimer);
    clearTimeout(responseTimer);
    Bluetooth.removeListener("data", onBluetoothData);
    Bangle.removeListener("touch", onTouch);
    Bangle.setUI();
  }

  Bangle.setUI("updown", function(dir) {
    if (dir === 0) closeApp();
  });
  Bangle.on("touch", onTouch);
  Bluetooth.on("data", onBluetoothData);
  pollTimer = setInterval(requestData, config.pollInterval);
  startTimer = setTimeout(requestData, 1000);
  draw();
}

if (typeof Bangle !== "undefined" && typeof Bluetooth !== "undefined") startHttpApp();

if (typeof module !== "undefined" && module.exports) {
  module.exports = {
    buildHttpUrl: buildHttpUrl,
    parseHttpMessage: parseHttpMessage
  };
}
