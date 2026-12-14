// node --test recorder/packets.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { missingPackets, opusMs, placeStream, readPackets } from './packets.mjs';

const OPUS20 = Buffer.from([0x78, 1, 2, 3]); // one 20 ms frame
const talk = (n, { at = 1_000_000, ts = 5000, seq = 10 } = {}) => Array.from({ length: n }, (_, i) => ({ ssrc: 1, ts: (ts + i * 960) >>> 0, seq: (seq + i) & 0xffff, at: at + i * 20, data: OPUS20 }));
const near = (a, b) => assert.ok(Math.abs(a - b) < 1, `${a} is not ${b}`);

test('packets held up by a pause go back where they belong', () => {
  const list = talk(200);
  for (let i = 50; i < 85; i++) list[i].at = 1_000_000 + 85 * 20; // 0.7 s of them arrive at once
  placeStream(list).forEach((p, i) => near(p.t, 1_000_000 + i * 20));
});

test('a stretch that starts during a pause still starts on time', () => {
  const a = talk(100), b = talk(100, { at: 1_010_000, ts: 5000 + 480_000, seq: 110 });
  for (let i = 0; i < 30; i++) b[i].at = 1_010_600;
  near(placeStream([...a, ...b])[100].t, 1_010_000);
});

test('the clock running over, a doubled packet and a restarted clock are handled', () => {
  const over = placeStream(talk(100, { ts: 0xffffffff - 960 * 50 }));
  near(over[99].t - over[0].t, 99 * 20);
  const list = talk(10);
  assert.equal(placeStream([...list, { ...list[4] }]).length, 10);
  const moved = placeStream([...talk(100), ...talk(100, { at: 1_060_000, ts: 900_000_000, seq: 5 })]);
  near(moved[100].t, 1_060_000);
});

test('a sender whose sound hung for a second moves on with it', () => {
  const list = talk(400).map((p, i) => (i < 100 ? p : { ...p, at: p.at + 1000 }));
  near(placeStream(list)[399].t, 1_000_000 + 399 * 20 + 1000);
});

test('missing packets are counted, late ones are not', () => {
  const list = talk(100, { seq: 65500 });
  assert.equal(missingPackets(list), 0);
  assert.equal(missingPackets(list.filter((_, i) => i !== 40 && i !== 41)), 2);
  const late = list.map((p) => ({ ...p }));
  late[40].at += 65;
  assert.equal(missingPackets(late), 0);
});

test('reads the file, unpacks RED, and leaves out a half-written packet', () => {
  const rec = (codec, data) => { const h = Buffer.alloc(21); h.writeUInt32LE(7, 0); h[18] = codec; h.writeUInt16LE(data.length, 19); return Buffer.concat([h, data]); };
  const red = Buffer.from([0x80 | 111, 0, 0, 2, 111, 9, 9, ...OPUS20]);
  const { packets, other } = readPackets(Buffer.concat([rec(1, OPUS20), rec(2, red), rec(0, OPUS20), rec(1, OPUS20).subarray(0, 23)]));
  assert.deepEqual(packets.map((p) => p.data), [OPUS20, OPUS20]);
  assert.equal(other, 1);
});

test('knows how long an Opus packet plays', () => {
  assert.equal(opusMs(OPUS20), 20);
  assert.equal(opusMs(Buffer.from([0x79])), 40);
  assert.equal(opusMs(Buffer.from([0x1b, 2])), 120);
});
