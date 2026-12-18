const test = require('node:test');
const assert = require('node:assert/strict');
const app = require('../watch/mqtt-display.app.js');

function ascii(text) {
  return Array.from(text).map(character => character.charCodeAt(0));
}

test('encodeConnect builds an authenticated MQTT connect packet', () => {
  const packet = app.encodeConnect({
    clientId: 'bangle2',
    username: 'user',
    password: 'pass',
    keepAlive: 60
  });
  assert.equal(packet[0], 0x10);
  assert.equal(packet[1], 31);
  assert.equal(packet.length, 33);
  assert.deepEqual(packet.slice(2, 12), [0, 4, 77, 81, 84, 84, 4, 0xC2, 0, 60]);
  assert.deepEqual(packet.slice(12, 21), [0, 7, ...ascii('bangle2')]);
  assert.deepEqual(packet.slice(21, 27), [0, 4, ...ascii('user')]);
  assert.deepEqual(packet.slice(27), [0, 4, ...ascii('pass')]);
});

test('encodeSubscribe requests QoS zero', () => {
  assert.deepEqual(app.encodeSubscribe('home/#', 1), [
    0x82, 0x0B, 0, 1, 0, 6, ...ascii('home/#'), 0
  ]);
});

test('parser handles split and coalesced packets', () => {
  const packets = [];
  const parser = app.createParser((header, body) => packets.push({ header, body }));
  parser([0x20]);
  parser([0x02, 0x00]);
  parser([0x00, 0xD0, 0x00]);
  assert.equal(packets.length, 2);
  assert.equal(packets[0].header, 0x20);
  assert.deepEqual(packets[0].body, [0, 0]);
  assert.equal(packets[1].header, 0xD0);
  assert.deepEqual(packets[1].body, []);
});

test('parsePublish decodes topic and payload', () => {
  const topic = ascii('home/temp');
  const payload = ascii('21.5');
  const body = [0, topic.length, ...topic, ...payload];
  const packet = [0x30, body.length, ...body];
  const packets = [];
  const parser = app.createParser((header, receivedBody) => packets.push({ header, body: receivedBody }));
  parser(packet.slice(0, 4));
  parser(packet.slice(4));
  assert.equal(packets.length, 1);
  const publish = app.parsePublish(packets[0].header, packets[0].body);
  assert.equal(publish.topic, 'home/temp');
  assert.equal(publish.payload, '21.5');
  assert.equal(publish.qos, 0);
});

test('parsePublish reads QoS one packet identifier', () => {
  const topic = ascii('home/temp');
  const body = [0, topic.length, ...topic, 0x12, 0x34, ...ascii('22')];
  const publish = app.parsePublish(0x32, body);
  assert.equal(publish.packetId, 0x1234);
  assert.equal(publish.payload, '22');
  assert.deepEqual(app.encodePuback(publish.packetId), [0x40, 0x02, 0x12, 0x34]);
});

test('UTF-8 helpers round-trip text', () => {
  const text = 'Temperatur °C';
  assert.equal(app.utf8Decode(app.utf8Bytes(text)), text);
});
