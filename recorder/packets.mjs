// The meeting's sound from the packets the call received, put back together after the meeting.
//
// The server's CPUs stop for up to 0.7 s at a time (its host is shared, measured 14 Dec 2026), and sound recorded as
// Chrome plays it has a hole for each stop: 47 cuts a minute of speech. The packets themselves wait in line and all
// arrive. So the page hands every incoming sound packet to Node (hookAudioTracks in bot/page.mjs), they're saved as
// they are, and this file places them on the recording's timeline by the sender's own clock.
// The live recording is the check: the rebuilt sound is only used when it has the speech that one has.
import { spawn } from 'node:child_process';
import { createWriteStream } from 'node:fs';
import { readFile, rename, rm, stat } from 'node:fs/promises';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
/** Bytes before each packet's data: ssrc u32, rtp time u32, sequence u16, arrival f64 (ms), codec u8, length u16. */
const HEAD = 21;
const OPUS = 1;
const RED = 2;

/** Every whole packet in the file (a half-written last one is left out), with RED unpacked to plain Opus. */
export function readPackets(buf) {
  const out = [];
  let other = 0;
  for (let p = 0; p + HEAD <= buf.length;) {
    const len = buf.readUInt16LE(p + 19);
    if (p + HEAD + len > buf.length) break;
    const codec = buf[p + 18];
    let data = buf.subarray(p + HEAD, p + HEAD + len);
    if (codec === RED) data = redPrimary(data);
    if ((codec === OPUS || codec === RED) && data?.length) out.push({ ssrc: buf.readUInt32LE(p), ts: buf.readUInt32LE(p + 4), seq: buf.readUInt16LE(p + 8), at: buf.readDoubleLE(p + 10), data });
    else if (codec !== OPUS && codec !== RED) other++;
    p += HEAD + len;
  }
  return { packets: out, other };
}

// RED (RFC 2198): copies of earlier packets first, then this one's own sound.
function redPrimary(d) {
  let p = 0, skip = 0;
  while (p < d.length && d[p] & 0x80) {
    if (p + 4 > d.length) return null;
    skip += ((d[p + 2] & 3) << 8) | d[p + 3];
    p += 4;
  }
  const start = p + 1 + skip;
  return start < d.length ? d.subarray(start) : null;
}

/** How long an Opus packet plays, in ms (RFC 6716, section 3.1). */
export function opusMs(d) {
  const config = d[0] >> 3;
  const frame = config < 12 ? [10, 20, 40, 60][config & 3] : config < 16 ? [10, 20][config & 1] : [2.5, 5, 10, 20][config & 3];
  const code = d[0] & 3;
  return frame * (code === 0 ? 1 : code === 3 ? (d[1] ?? 1) & 63 : 2);
}

/**
 * One stream's packets on the meeting's clock: [{ t, ms, data }], t in ms. Inside a stretch of talking the sender's
 * clock decides. Where a stretch starts is the least delayed arrival around then, so a packet that came late because
 * the server stopped still goes where it belongs. Around then is two seconds: longer than a stop, and short enough to
 * follow a sender whose own sound hung (its clock falls behind, and the sound moves with it).
 */
export function placeStream(packets) {
  const BUCKET = 1000, AROUND = 2, JUMP = 2000, SLIP = 300;
  const list = [...packets].sort((a, b) => a.at - b.at);
  let prev = null, long = 0;
  for (const p of list) {
    // The 32-bit clock wraps after a day, and can start anywhere.
    if (prev !== null) long += ((p.ts - prev) << 0) / 48;
    prev = p.ts;
    p.clock = long;
    p.ms = opusMs(p.data);
  }
  // The stream's clock started over (the meeting server switched its source): count from there again.
  let epoch = 0, last = null;
  for (const p of list) {
    const d = p.at - p.clock;
    if (last !== null && Math.abs(d - last) > JUMP) epoch++;
    last = d;
    p.epoch = epoch;
  }
  const least = new Map();
  for (const p of list) {
    const key = `${p.epoch}:${Math.floor(p.at / BUCKET)}`;
    least.set(key, Math.min(least.get(key) ?? Infinity, p.at - p.clock));
  }
  const offset = (p) => {
    const b = Math.floor(p.at / BUCKET);
    let m = Infinity;
    for (let i = b - AROUND; i <= b + AROUND; i++) m = Math.min(m, least.get(`${p.epoch}:${i}`) ?? Infinity);
    return m;
  };
  list.sort((a, b) => a.epoch - b.epoch || a.clock - b.clock);
  const out = [];
  let end = -Infinity, shift = 0, before = null;
  for (const p of list) {
    if (before && before.epoch === p.epoch && p.clock === before.clock) continue; // the same packet twice
    if (!before || before.epoch !== p.epoch || p.clock - (before.clock + before.ms) > 100 || offset(p) - shift > SLIP) shift = Math.max(offset(p), end - p.clock);
    const t = p.clock + shift;
    out.push({ t, ms: p.ms, data: p.data });
    end = t + p.ms;
    before = p;
  }
  return out;
}

/** Packets that never arrived, from the holes in the sequence numbers. */
export function missingPackets(packets) {
  const list = [...packets].sort((a, b) => a.at - b.at);
  let missing = 0, high = null;
  for (const p of list) {
    if (high === null) { high = p.seq; continue; }
    const d = ((p.seq - high) << 16) >> 16;
    if (d > 0) { if (d < 1000) missing += d - 1; high = p.seq; }
    else if (d < 0 && d > -1000) missing = Math.max(0, missing - 1); // a late one filled its hole
  }
  return missing;
}

/* ---------- WebM with the packets as they are ---------- */

const size = (n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n) | 0x0100000000000000n); return b; };
const el = (id, body) => Buffer.concat([Buffer.from(id, 'hex'), size(body.length), body]);
const uint = (id, n) => { const b = Buffer.alloc(8); b.writeBigUInt64BE(BigInt(n)); return el(id, b); };
const text = (id, s) => el(id, Buffer.from(s));
const SILENCE = Buffer.from('f8fffe', 'hex'); // 20 ms of Opus
const UNKNOWN = Buffer.from('01ffffffffffffff', 'hex');

async function writeWebm(file, placed, fromMs) {
  const head = Buffer.alloc(19);
  head.write('OpusHead', 0); head[8] = 1; head[9] = 2; head.writeUInt32LE(48000, 12);
  const rate = Buffer.alloc(8); rate.writeDoubleBE(48000);
  const out = createWriteStream(file);
  const failed = new Promise((_, no) => out.on('error', no));
  failed.catch(() => {});
  const write = (b) => (out.write(b) ? null : Promise.race([new Promise((r) => out.once('drain', r)), failed]));
  await write(Buffer.concat([
    el('1a45dfa3', Buffer.concat([uint('4286', 1), uint('42f7', 1), uint('42f2', 4), uint('42f3', 8), text('4282', 'webm'), uint('4287', 4), uint('4285', 2)])),
    Buffer.from('18538067', 'hex'), UNKNOWN,
    el('1549a966', Buffer.concat([uint('2ad7b1', 1_000_000), text('4d80', 'sprint2go'), text('5741', 'sprint2go')])),
    el('1654ae6b', el('ae', Buffer.concat([uint('d7', 1), uint('73c5', 1), uint('83', 2), text('86', 'A_OPUS'), el('63a2', head), el('e1', Buffer.concat([el('b5', rate), uint('9f', 2)]))]))),
  ]));
  let cluster = null, blocks = [];
  const close = () => { const b = blocks.length ? el('1f43b675', Buffer.concat([uint('e7', cluster), ...blocks])) : null; blocks = []; return b ? write(b) : null; };
  // ffmpeg starts a file at its first packet, which would move someone who speaks up later to the start of the
  // meeting. A silent packet at zero keeps everyone in place.
  for (const p of [{ t: fromMs, data: SILENCE }, ...placed]) {
    const t = Math.round(p.t - fromMs);
    if (t < 0) continue;
    if (cluster === null || t - cluster > 5000) { await close(); cluster = t; }
    const h = Buffer.alloc(4);
    h[0] = 0x81; h.writeInt16BE(t - cluster, 1); h[3] = 0x80;
    blocks.push(el('a3', Buffer.concat([h, p.data])));
  }
  await close();
  await Promise.race([new Promise((r) => out.end(r)), failed]);
}

/* ---------- comparing with the live recording ---------- */

function run(args, onData) {
  return new Promise((resolve, reject) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-v', 'error', '-y', ...args], { stdio: ['ignore', 'pipe', 'pipe'] });
    let err = '';
    p.stdout.on('data', (d) => onData?.(d));
    p.stderr.on('data', (d) => (err = (err + d).slice(-2000)));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve() : reject(new Error(err.trim().split('\n').pop() || 'ffmpeg failed'))));
  });
}

// Holes between packets become silence, with nothing stretched to cover them.
const ON_TIME = 'aresample=48000:async=1:min_hard_comp=0.005:first_pts=0';
const STEP = 20; // ms per loudness value

/** How loud a recording is, one value per 20 ms. */
async function loudness(file) {
  const out = [];
  let carry = Buffer.alloc(0), sum = 0, n = 0;
  await run(['-i', file, '-map', '0:a:0', '-af', `${ON_TIME},aresample=8000`, '-ac', '1', '-f', 's16le', '-'], (chunk) => {
    const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
    const even = buf.length & ~1;
    for (let i = 0; i < even; i += 2) {
      const v = buf.readInt16LE(i);
      sum += v * v;
      if (++n === (8000 * STEP) / 1000) { out.push(Math.sqrt(sum / n)); sum = 0; n = 0; }
    }
    carry = Buffer.from(buf.subarray(even));
  });
  return Float32Array.from(out);
}

/**
 * Rebuilds the sound of a meeting from its saved packets into `out` (Opus in WebM), on the timeline of `liveFile`.
 * `startedAt`: when the live recording's first picture was taken (ms); `delayMs`: how long after
 * arriving the picture was on screen, so the sound waits as long. Returns what it did, or { why } when the live sound should stay.
 */
export async function rebuildSound(packetFile, liveFile, out, startedAt, delayMs) {
  const { packets, other } = readPackets(await readFile(packetFile));
  if (!packets.length) return { why: other ? 'the call used a sound format it can’t read' : 'no sound packets came through' };
  const streams = new Map();
  for (const p of packets) {
    if (!streams.has(p.ssrc)) streams.set(p.ssrc, []);
    streams.get(p.ssrc).push(p);
  }
  const parts = [];
  const draft = `${out}.draft.webm`, tmp = `${out}.rebuilding.webm`;
  try {
    let missing = 0;
    for (const [ssrc, list] of streams) {
      missing += missingPackets(list);
      const file = `${out}.${ssrc}.part.webm`;
      parts.push(file);
      await writeWebm(file, placeStream(list), startedAt - delayMs);
    }
    const mix = parts.length > 1 ? `;${parts.map((_, i) => `[a${i}]`).join('')}amix=inputs=${parts.length}:normalize=0:dropout_transition=0,alimiter=limit=0.9:level=disabled[out]` : ';[a0]anull[out]';
    await run([...parts.flatMap((f) => ['-i', f]), '-filter_complex', parts.map((_, i) => `[${i}:a]${ON_TIME}[a${i}]`).join(';') + mix, '-map', '[out]', '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', draft]);

    const [rebuilt, live] = await Promise.all([loudness(draft), loudness(liveFile)]);
    const speech = (v) => Math.round((v.subarray(0, live.length).reduce((n, x) => n + (x > 300), 0) * STEP) / 1000);
    const info = { streams: streams.size, packets: packets.length, missing, liveSec: speech(live), newSec: speech(rebuilt) };
    if (missing > packets.length * 0.03) return { ...info, why: 'too many packets never arrived' };
    // The live sound stretches some words to cover its holes, so it can count a little more speech than there was.
    if (info.newSec < info.liveSec * 0.6) return { ...info, why: 'it has less speech than the live sound' };
    // As long as the live recording, so captions and picture still line up.
    await run(['-i', draft, '-af', `apad,atrim=end=${(live.length * STEP) / 1000}`, '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', tmp]);
    if (!((await stat(tmp).catch(() => null))?.size > 1000)) return { ...info, why: 'it came out empty' };
    await rename(tmp, out);
    return { ...info, ok: true };
  } finally {
    for (const f of [...parts, draft, tmp]) await rm(f, { force: true });
  }
}

/** Puts `sound` into a recording in place of its own, the picture copied as it is. */
export async function replaceSound(recording, sound) {
  const tmp = `${recording}.sound.mkv`;
  try {
    await run(['-i', recording, '-i', sound, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', tmp]);
    if (!(await stat(tmp).catch(() => null))?.size) throw new Error('empty file');
    await rename(tmp, recording);
  } finally {
    await rm(tmp, { force: true });
  }
}
