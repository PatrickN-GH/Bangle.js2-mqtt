const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../watch/mqtt-display-http.app.js');

test('buildHttpUrl creates the Node-RED endpoint URL', () => {
  const url = app.buildHttpUrl({
    baseUrl: 'https://mqtt.example.com/',
    topic: 'home/temperature outside'
  });
  assert.equal(
    url,
    'https://mqtt.example.com/api/mqtt/latest?topic=home%2Ftemperature%20outside'
  );
});

test('parseHttpMessage decodes a JSON response string', () => {
  const result = app.parseHttpMessage({
    t: 'http',
    id: 'mqtt-http',
    resp: JSON.stringify({
      topic: 'home/temp',
      payload: '21.5',
      receivedAt: '2026-01-01T12:00:00Z'
    })
  });
  assert.deepEqual(result, {
    topic: 'home/temp',
    payload: '21.5',
    receivedAt: '2026-01-01T12:00:00Z'
  });
});

test('parseHttpMessage accepts an object response', () => {
  const result = app.parseHttpMessage({
    t: 'http',
    resp: { topic: 'home/temp', payload: 22 }
  });
  assert.equal(result.topic, 'home/temp');
  assert.equal(result.payload, '22');
});

test('parseHttpMessage reports request errors', () => {
  const result = app.parseHttpMessage({ t: 'http', err: 'network unavailable' });
  assert.equal(result.error, 'network unavailable');
});

test('parseHttpMessage rejects invalid JSON', () => {
  const result = app.parseHttpMessage({ t: 'http', resp: 'not json' });
  assert.equal(result.error, 'Invalid JSON response');
});
