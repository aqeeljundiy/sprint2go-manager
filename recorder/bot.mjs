// One bot = one process = one meeting. The recorder server forks this with the job in a file
// (deleted as soon as it's read) and tells it to stop over IPC. Everything the bot learns goes
// back to sprint2go by HTTP: status, log lines, live captions, and at the end the transcript.
// Audio only: the meeting's mixed sound, recorded as Opus in WebM.
import { chromium } from 'playwright';
import { cpSync, createWriteStream, existsSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { setPriority, tmpdir } from 'node:os';
import { join } from 'node:path';
import { platforms } from './bot/platforms.mjs';
import { stopRecorder, startCompositeRecorder, startTrackRecorders, stopTrackRecorders, grabTabAudio, audioLevel, hookAudioTracks, flushPackets, captionSnapshot, CaptionAssembler } from './bot/page.mjs';
import { fixRecording, durationSec, mixTracks, peakDb, cutsPerMinute, swapVideoAudio, extractAudio, compressVideo, transcribeRecording, FFMPEG_BIN, LANGUAGES, TRANSCRIBERS } from './transcribe.mjs';
import { rebuildSound, replaceSound } from './packets.mjs';

const jobFile = process.argv[2];
const job = JSON.parse(readFileSync(jobFile, 'utf8'));
rmSync(jobFile, { force: true });
const { id, callback, secret, recDir } = job;
const platform = platforms[/zoom\./i.test(job.url) ? 'zoom' : 'meet'];

const ADMIT_TIMEOUT_MS = Number(process.env.ADMIT_TIMEOUT_MIN || 30) * 60_000;
// Google Meet drops a request nobody answers after about 10 minutes, so the bot asks again just before that.
const ASK_AGAIN_MS = Number(process.env.ASK_AGAIN_MIN || 9.5) * 60_000;
const MAX_MEETING_MS = Number(process.env.MAX_MEETING_MIN || 180) * 60_000;
// The company's meeting-bot hours left this month (sprint2go sends it): the bot leaves when they run out.
const PLAN_MS = Number(job.maxMinutes) > 0 ? Number(job.maxMinutes) * 60_000 : Infinity;
const ALONE_TIMEOUT_MS = Number(process.env.ALONE_TIMEOUT_MIN || 1) * 60_000;
const HEADLESS = process.env.BOT_HEADLESS === '1';
// Meet and Zoom sometimes turn a guest away before the host is ever asked. The same meeting often takes
// the next knock, so the bot tries again with a fresh browser: directly first (the route that got in every
// time when tested on the server), then through BOT_PROXY_URL when one is set, then directly once more.
const PROXY_URL = (process.env.BOT_PROXY_URL || '').trim();
const JOIN_TRIES = Math.max(1, Number(process.env.JOIN_TRIES || 3));
const refused = (message) => Object.assign(new Error(message), { refused: true });

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- talking to sprint2go ---------- */

// Log lines and captions are batched and sent every 2 seconds; status changes go at once.
let pending = { log: [], utterances: [] };
let sending = Promise.resolve();
function post(body) {
  sending = sending.then(async () => {
    for (let i = 0; i < 4; i++) {
      const ok = await fetch(callback, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${secret}` }, body: JSON.stringify({ id, ...body }) })
        .then((r) => r.ok, () => false);
      if (ok) return;
      await sleep(1000 * 2 ** i);
    }
    console.error(`[${id}] Could not reach sprint2go`);
  });
  return sending;
}
function flush() {
  if (!pending.log.length && !pending.utterances.length) return sending;
  const body = pending;
  pending = { log: [], utterances: [] };
  return post(body);
}
const flushTimer = setInterval(flush, 2000);
const log = (message) => {
  console.log(`[${id}] ${message}`);
  pending.log.push({ message, at: new Date().toISOString() });
};
const setStatus = (status, error) => {
  log(`Status: ${status}${error ? ` (${error})` : ''}`);
  return flush().then(() => post({ status, ...(error ? { error } : {}) }));
};

let stopAsked = false;
// Another meeting needs this bot's place (server.mjs): only a bot still waiting to be let in gives it up.
let makeRoom = false;
process.on('message', (m) => { if (m?.stop) stopAsked = true; if (m?.makeRoom) makeRoom = true; });

/* ---------- the sound system: one output per bot ---------- */
// Chrome plays the meeting into this bot's own PulseAudio sink (PULSE_SINK), and ffmpeg records that sink next
// to the recordings made inside the page. It runs outside the page with its own buffer, so when the page is busy
// (video, a loaded server) this copy keeps sound the in-page ones cut. Afterwards the copy that cuts least is kept.
const SINK = `s2g_${String(id).replace(/\W/g, '').slice(-16)}`;
const pulseFile = join(recDir, `${id}.pulse.webm`);
let sinkModule = null;
let pulseRec = null;
const pactl = (args) => new Promise((resolve) => {
  const p = spawn('pactl', args, { stdio: ['ignore', 'pipe', 'ignore'] });
  let out = '';
  p.stdout.on('data', (d) => (out += d));
  p.on('error', () => resolve(null));
  p.on('close', (code) => resolve(code === 0 ? out.trim() : null));
});
async function makeSink() {
  if (process.platform !== 'linux' || sinkModule) return;
  sinkModule = await pactl(['load-module', 'module-null-sink', `sink_name=${SINK}`, 'rate=48000', 'channels=2', `sink_properties=device.description=${SINK}`]);
}
async function dropSink() {
  if (sinkModule) await pactl(['unload-module', sinkModule]);
  sinkModule = null;
}
function startPulseRecording() {
  if (!sinkModule) return;
  startedAt.pulse = Date.now();
  pulseRec = spawn(FFMPEG_BIN, ['-hide_banner', '-v', 'error', '-y', '-thread_queue_size', '4096', '-f', 'pulse', '-i', `${SINK}.monitor`,
    '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', pulseFile], { stdio: ['pipe', 'ignore', 'ignore'] });
  pulseRec.on('error', () => { pulseRec = null; });
}
async function stopPulseRecording() {
  const p = pulseRec;
  pulseRec = null;
  if (!p) return;
  await new Promise((resolve) => {
    p.on('close', resolve);
    try { p.stdin.write('q'); p.stdin.end(); } catch {}
    setTimeout(() => p.kill('SIGINT'), 4000);
    setTimeout(resolve, 10000);
  });
}

/* ---------- the recording: one ffmpeg, the bot's own screen and sound ---------- */
// Recording inside Chrome's page fell behind on a loaded server: the sound cut out up to 170 times a
// minute and the video ran at 6 to 7 frames a second with freezes, its seek points up to 80 s apart.
// Now each bot gets its own screen (video bots) and sound output, and from the moment it's let in one
// ffmpeg records both into one file, outside Chrome, at a steady rate. After the meeting that file is
// compressed into MP4s the app can stream (QUALITIES). Recording in the page stays only as a fallback.
const SCREEN_W = 1280;
const SCREEN_H = 720;
// The video is made 854x480 at a steady 12 frames a second (16 Dec 2026: 1280x720 at 15 came out at 13.2 a second with
// 202 freezes, an 8 Mbit/s file too heavy to stream, and the smaller sizes ready 67 minutes after the meeting). The
// screen stays 1280 wide so Meet lays out the same; ffmpeg shrinks it. When the server stalls and a frame is missed,
// the one before is shown again, so the video keeps an even pace instead of stuttering.
const SCREEN_FPS = 12;
const VIDEO_W = 854;
const VIDEO_H = 480;
// Meet keeps about 305 px at the bottom for its captions and controls (hidden, but still taking the room) and
// 56 px at the top for its bar, so at 1280x720 the people filled only the top 60% of the video (9 and 10 Dec
// 2026). Video bots get a taller window and record only the 1280x720 band below the top bar, where the people are.
const WINDOW_H_VIDEO = 1080;
const CAPTURE_TOP = 56;
const screenH = () => (wantVideo && process.platform === 'linux' ? WINDOW_H_VIDEO : SCREEN_H);
const QUALITIES = [VIDEO_H, 360];
const captureFile = join(recDir, `${id}.capture.mkv`);
const qualityFile = (h) => join(recDir, `${id}.v${h}.mp4`);
let display = null;
let xvfbProc = null;
let captureProc = null;
let captureUsed = false;
const captureFrames = { frame: 0, dup_frames: 0, drop_frames: 0 };
// When each recording started (ms): the recording's start time, and lining up a fallback's sound.
const startedAt = { capture: 0, first: 0, page: 0, pulse: 0 };
// The call's sound packets as they arrive (packets.mjs). KEEP_PACKETS=1 keeps the file, to look into a bad one.
const packetFile = join(recDir, `${id}.packets`);
const MAX_PACKET_BYTES = 1_000_000_000;
// The picture is on screen this long after Chrome is done holding it back (decoding, drawing, the screen grab).
// Measured with flashes and beeps on the server, 14 Dec 2026: 280 to 380 ms, whether or not Chrome syncs the two.
const DRAW_MS = 350;
let packetOut = null;
let packetBytes = 0;
async function makeScreen() {
  if (process.platform !== 'linux' || HEADLESS || display) return;
  for (let n = 100 + Math.floor(Math.random() * 50), tries = 0; tries < 20; n++, tries++) {
    if (existsSync(`/tmp/.X11-unix/X${n}`) || existsSync(`/tmp/.X${n}-lock`)) continue;
    const p = spawn('Xvfb', [`:${n}`, '-screen', '0', `${SCREEN_W}x${screenH()}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
    p.on('error', () => {});
    for (let i = 0; i < 50 && !existsSync(`/tmp/.X11-unix/X${n}`) && p.exitCode === null; i++) await sleep(100);
    if (existsSync(`/tmp/.X11-unix/X${n}`) && p.exitCode === null) { xvfbProc = p; display = `:${n}`; return; }
    p.kill('SIGKILL');
  }
  log('Could not make a screen of its own; recording the video inside the page');
}
function dropScreen() {
  captureProc?.kill('SIGKILL');
  captureProc = null;
  xvfbProc?.kill('SIGKILL');
  xvfbProc = null;
}
// Starts the one ffmpeg; resolves true once it is clearly running. Needs the bot's sound output, and for
// video its screen too.
async function startCapture() {
  if (!sinkModule || (wantVideo && !display)) return false;
  const args = ['-hide_banner', '-nostats', '-v', 'info', '-y'];
  if (wantVideo) args.push('-thread_queue_size', '512', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', String(SCREEN_FPS), '-video_size', `${SCREEN_W}x${SCREEN_H}`, '-i', screenH() > SCREEN_H ? `${display}+0,${CAPTURE_TOP}` : display);
  args.push('-thread_queue_size', '4096', '-f', 'pulse', '-fragment_size', '9600', '-i', `${SINK}.monitor`);
  // Already the size people watch, with a seek point every 2 s: after the meeting the picture is only copied.
  if (wantVideo) args.push('-map', '0:v', '-map', '1:a', '-vf', `scale=${VIDEO_W}:${VIDEO_H}:flags=bilinear`, '-fps_mode', 'cfr', '-r', String(SCREEN_FPS), '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '28', '-g', String(SCREEN_FPS * 2), '-pix_fmt', 'yuv420p', '-threads', '2');
  // How many frames ffmpeg had to repeat because the screen fell behind (read at the end: videoGaps).
  args.push('-progress', 'pipe:1', '-stats_period', '5');
  args.push('-c:a', 'libopus', '-b:a', '64k', '-ac', '1', captureFile);
  startedAt.capture = Date.now();
  const p = spawn(FFMPEG_BIN, args, { stdio: ['pipe', 'pipe', 'pipe'] });
  p.stdout.on('data', (d) => {
    for (const [, k, v] of String(d).matchAll(/^(frame|dup_frames|drop_frames)=(\d+)/gm)) captureFrames[k] = Number(v);
  });
  let err = '';
  // ffmpeg says when its first picture (audio only: first sound) was taken. On a busy server that's up to a second
  // after it was asked to start, and the call's packets are lined up with it (packets.mjs).
  p.stderr.on('data', (d) => {
    if (err.length > 20_000) return;
    err += d;
    const first = Number(/start: (\d{10}\.\d+)/.exec(err)?.[1]) * 1000;
    if (first && Math.abs(first - Date.now()) < 60_000 && !startedAt.first) startedAt.first = first;
  });
  p.on('error', () => {});
  await sleep(1200);
  if (p.exitCode !== null) { log(`Could not start the recording (${err.trim().split('\n').pop().slice(0, 160) || 'ffmpeg stopped'}); recording inside the page instead`); startedAt.capture = 0; return false; }
  captureProc = p;
  return true;
}
async function stopCapture() {
  const p = captureProc;
  captureProc = null;
  if (!p) return;
  await new Promise((resolve) => {
    p.on('close', resolve);
    try { p.stdin.write('q'); p.stdin.end(); } catch {}
    setTimeout(() => p.kill('SIGINT'), 5000);
    setTimeout(resolve, 15000);
  });
}

/* ---------- the browser ---------- */

let browser;
let chromeProc;
let profileDir;
let recStart = 0;
let recDone;
let videoDone;
// <id>.webm is always the audio (what gets transcribed and played); <id>.video.webm only when video was asked for.
const recFile = join(recDir, `${id}.webm`);
const videoFile = join(recDir, `${id}.video.webm`);
const wantVideo = job.video === true;
// One part per speaker stream of the call (<id>.part0.webm ...), mixed into <id>.webm after the meeting.
const trackParts = new Map();
// The page calls these with a stream number: only a small whole number names a file (a page that sent '/../x' could
// otherwise write over any file in the recordings folder), and all parts together stay under a size cap.
const MAX_PARTS = 64;
const MAX_TRACK_BYTES = 3 * 1024 ** 3;
let trackBytes = 0;
const okPart = (i) => Number.isInteger(i) && i >= 0 && i < MAX_PARTS;
const trackPart = (i) => {
  if (!okPart(i)) throw new Error('bad stream number');
  if (!trackParts.has(i)) { const file = join(recDir, `${id}.part${i}.webm`); trackParts.set(i, { file, out: createWriteStream(file), offsetMs: 0 }); }
  return trackParts.get(i);
};

/**
 * The page is on Google or Zoom (after any redirects): Meet, Google's own sign-in pages, or a Zoom domain. Nobody else's
 * page may call the bot's recorder functions or keep the bot.
 */
function onMeetingHost(page) {
  try {
    const u = new URL(page.url());
    const h = u.hostname;
    return u.protocol === 'https:' && (['meet.google.com', 'accounts.google.com', 'workspace.google.com'].includes(h) || h === 'zoom.us' || h.endsWith('.zoom.us'));
  } catch {
    return false;
  }
}

function chromePath() {
  return [process.env.CHROME_PATH, '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome-stable', '/usr/bin/google-chrome',
    ...(process.platform === 'win32' ? [process.env.PROGRAMFILES, process.env['PROGRAMFILES(X86)'], process.env.LOCALAPPDATA].filter(Boolean).map((d) => join(d, 'Google', 'Chrome', 'Application', 'chrome.exe')) : [])]
    .find((p) => p && existsSync(p));
}

async function launchBrowser({ viaProxy = false } = {}) {
  const flags = [
    '--auto-accept-this-tab-capture',
    '--autoplay-policy=no-user-gesture-required',
    // Keep timers and audio running even when the window is covered or in the background.
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows',
    '--no-first-run', '--no-default-browser-check',
    '--lang=en-US', '--accept-lang=en-US,en',
    // Kiosk alone left Chrome about 1050 px wide on the server's screen (no window manager there), so the
    // recording had a black strip on the right (7 Dec 2026). The window size makes it fill the screen.
    ...(process.platform === 'linux' ? ['--kiosk', `--window-size=${SCREEN_W},${screenH()}`, '--start-fullscreen'] : ['--window-size=1280,807']),
    '--window-position=0,0',
    ...(process.platform === 'linux' ? ['--disable-gpu', '--disable-software-rasterizer'] : []),
    '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-default-apps',
    '--disable-blink-features=AutomationControlled',
    // Sound: Chrome's audio in its own process with its small default buffer dropped out 45 times in 15 s
    // on the server (a test tone into the bot's sound device); in-process with a 4096-sample buffer and
    // PULSE_LATENCY_MSEC=200 (chromeEnv), none.
    '--disable-features=Translate,MediaRouter,OptimizationHints,CalculateNativeWinOcclusion,InterestFeedContentSuggestions,AudioServiceOutOfProcess',
    // A busy server (load 24 on 12 cores on 7 Dec 2026) still cut the sound ~30 times a minute at 4096:
    // a larger buffer only adds delay, which a recording doesn't mind.
    ...(process.platform === 'linux' ? ['--audio-buffer-size=8192'] : []),
    '--metrics-recording-only', '--no-pings',
  ];
  if (HEADLESS) flags.push('--headless=new');
  if (process.getuid?.() === 0) flags.push('--no-sandbox');
  if (process.platform === 'linux') flags.push('--disable-dev-shm-usage');
  if (viaProxy && PROXY_URL) {
    flags.push(`--proxy-server=${PROXY_URL}`, '--proxy-bypass-list=127.0.0.1;localhost');
    log('Going through the configured proxy');
  }
  const exe = chromePath() || chromium.executablePath();
  profileDir = mkdtempSync(join(tmpdir(), 's2g-chrome-'));
  // Google Meet scores a guest's browser before it lets it ask to join, and answers a low score with
  // "You can't join this video call" (a 403 on the knock, the host never sees a request). A server
  // looks wrong in two ways a real laptop doesn't: no camera at all, and a clock in UTC. Tested on the
  // live server against an ask-to-join meeting: refused every time without these, in the waiting room
  // every time with them. The fake camera stays off and the fake microphone plays silence.
  const chromeEnv = { ...process.env, LANG: 'en_US.UTF-8', LANGUAGE: 'en_US:en', ...(sinkModule ? { PULSE_SINK: SINK, PULSE_LATENCY_MSEC: '500' } : {}), ...(display ? { DISPLAY: display } : {}) };
  if (process.platform === 'linux') {
    const silence = join(profileDir, 'silence.wav');
    const wav = Buffer.alloc(44 + 48000 * 2);   // 1 s of 48 kHz mono 16-bit silence, looped by Chrome
    wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(48000, 24); wav.writeUInt32LE(96000, 28);
    wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34); wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
    writeFileSync(silence, wav);
    flags.push('--use-fake-device-for-media-stream', `--use-file-for-fake-audio-capture=${silence}`);
    chromeEnv.TZ = process.env.BOT_TZ || 'Europe/Berlin';
  }
  // Optional signed-in Google bot profile (e.g. BOT_PROFILE_DIR=/app/data/chrome-profile):
  // copied into a fresh per-meeting dir so parallel meetings never hit Chrome's SingletonLock,
  // allowing the bot to click "Ask to join" on personal Gmail and Trusted Workspace Google Meets.
  const seedProfile = process.env.BOT_PROFILE_DIR;
  if (seedProfile && existsSync(seedProfile)) {
    try {
      cpSync(seedProfile, profileDir, {
        recursive: true,
        filter: (src) => !/(SingletonLock|SingletonCookie|SingletonSocket|Cache|Code Cache|GPUCache|ShaderCache|Crashpad)$/i.test(src),
      });
      log('Loaded signed-in bot profile');
    } catch (e) {
      log(`Could not copy BOT_PROFILE_DIR: ${e.message}`);
    }
  }
  const port = 9300 + Math.floor(Math.random() * 600);
  chromeProc = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${profileDir}`, ...flags, '--app=about:blank'], { stdio: 'ignore', env: chromeEnv });
  for (let i = 0; i < 60 && !browser; i++) {
    await sleep(250);
    browser = await chromium.connectOverCDP(`http://127.0.0.1:${port}`).catch(() => null);
  }
  if (!browser) throw new Error('Could not start Chrome');
  const context = browser.contexts()[0];
  for (const origin of ['https://meet.google.com', 'https://app.zoom.us', 'https://zoom.us']) {
    await context.grantPermissions(['microphone', 'camera'], { origin }).catch(() => {});
  }
  // Optional signed-in Google cookies (BOT_COOKIES_JSON env var or BOT_COOKIES_FILE / /app/data/google-cookies.json):
  // lets the bot click "Ask to join" on personal Gmail and Trusted Workspace Google Meets without needing VNC.
  const cookieRaw = process.env.BOT_COOKIES_JSON || (() => {
    const f = process.env.BOT_COOKIES_FILE || '/app/data/google-cookies.json';
    return existsSync(f) ? readFileSync(f, 'utf8') : '';
  })();
  if (cookieRaw) {
    try {
      const parsed = JSON.parse(cookieRaw);
      const list = (Array.isArray(parsed) ? parsed : parsed.cookies || []).map((c) => ({
        name: String(c.name),
        value: String(c.value),
        domain: String(c.domain || '.google.com'),
        path: String(c.path || '/'),
        ...(c.secure != null ? { secure: Boolean(c.secure) } : { secure: true }),
        ...(c.httpOnly != null ? { httpOnly: Boolean(c.httpOnly) } : {}),
        ...(c.sameSite && /^(Strict|Lax|None)$/i.test(c.sameSite) ? { sameSite: c.sameSite[0].toUpperCase() + c.sameSite.slice(1).toLowerCase() } : {}),
        ...(typeof c.expirationDate === 'number' ? { expires: c.expirationDate } : typeof c.expires === 'number' ? { expires: c.expires } : {}),
      })).filter((c) => c.name && c.value);
      if (list.length) {
        await context.addCookies(list);
        log(`Loaded ${list.length} Google bot cookies`);
      }
    } catch (e) {
      log(`Could not load Google bot cookies: ${e.message}`);
    }
  }
  return context;
}

async function closeBrowser() {
  await browser?.close().catch(() => {});
  browser = undefined;
  chromeProc?.kill();
  chromeProc = undefined;
  try { if (profileDir) rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
  profileDir = undefined;
}

/* ---------- the meeting ---------- */

const captions = [];

async function main() {
  await setStatus('joining');
  await makeSink();
  if (wantVideo) await makeScreen();

  // With video recorded in the page, its main recorder writes the video and a second, cheap one writes the
  // audio, so the sound survives even if the video stutters. Audio only, or video from the bot's screen
  // (ffmpeg): the page's main recorder is the audio. Which one is decided when the recording starts.
  const audioOut = createWriteStream(recFile);
  const videoOut = wantVideo ? createWriteStream(videoFile) : null;
  let pageVideo = wantVideo;
  let resolveRec, resolveVideo;
  recDone = new Promise((r) => { resolveRec = r; });
  videoDone = new Promise((r) => { resolveVideo = r; });
  if (!wantVideo) resolveVideo();
  const wire = async (page) => {
    await page.exposeFunction('__mbChunk', (b64) => { (pageVideo ? videoOut : audioOut).write(Buffer.from(b64, 'base64')); });
    await page.exposeFunction('__mbRecStopped', () => (pageVideo ? videoOut.end(resolveVideo) : audioOut.end(resolveRec)));
    if (wantVideo) {
      await page.exposeFunction('__mbAudioChunk', (b64) => { audioOut.write(Buffer.from(b64, 'base64')); });
      await page.exposeFunction('__mbAudioStopped', () => audioOut.end(resolveRec));
    }
    await page.exposeFunction('__mbRecState', (state, detail) => log(`Recorder ${state}: ${detail}`));
    await page.exposeFunction('__mbTrackChunk', (i, b64) => {
      if (!okPart(i) || typeof b64 !== 'string' || !onMeetingHost(page)) return;
      const buf = Buffer.from(b64, 'base64');
      if ((trackBytes += buf.length) > MAX_TRACK_BYTES) return;
      trackPart(i).out.write(buf);
    });
    await page.exposeFunction('__mbTrackInfo', (i, offsetMs) => { if (okPart(i) && Number.isFinite(offsetMs)) trackPart(i).offsetMs = offsetMs; });
    await page.exposeFunction('__mbPackets', (b64) => {
      if (typeof b64 !== 'string' || !onMeetingHost(page)) return;
      const buf = Buffer.from(b64, 'base64');
      if (packetBytes + buf.length > MAX_PACKET_BYTES) return;
      packetBytes += buf.length;
      if (!packetOut) { packetOut = createWriteStream(packetFile); packetOut.on('error', () => {}); }
      packetOut.write(buf);
    });
    await page.addInitScript(hookAudioTracks);
  };

  // One try: a fresh Chrome, the join screen, the knock, then waiting to be let in. Returns the page once
  // the bot is in the call, or null when it was asked to stop first. A refusal throws with `refused` set.
  const admitDeadline = Date.now() + ADMIT_TIMEOUT_MS;   // over every try together
  let waitingSaid = false;
  const tryJoin = async (viaProxy) => {
    // Anonymous guest in a real Chrome attached over CDP: Google Meet turns away browsers that look automated.
    const context = await launchBrowser({ viaProxy });
    const page = context.pages()[0] || (await context.newPage());
    await wire(page);
    log(`Opening ${platform.name}`);
    await page.goto(platform.joinUrl(job.url), { waitUntil: 'domcontentloaded', timeout: 60000 });
    // The link was checked before, but it can redirect: the bot stays only on Google Meet or Zoom itself.
    if (!onMeetingHost(page)) throw Object.assign(new Error('That link doesn’t open a Google Meet or Zoom meeting.'), { refused: true });
    await platform.prejoin(page, job.botName, log);

    let askedAt = Date.now();
    for (;;) {
      if (stopAsked) { await finish(page, 'stopped'); return null; }
      const state = await platform.state(page);
      if (state === 'in_call') { process.send?.({ waiting: false }); return page; }
      if (state === 'bot_blocked') throw refused('Zoom turned the bot away as an automated guest (the host was never asked)');
      // Once the host has seen the request, a "no" is the host's answer: don't knock again.
      if (state === 'denied') throw waitingSaid ? new Error('The host didn’t let the bot in') : refused(platform === platforms.meet ? 'Google Meet refused the bot’s request to join (the host was never asked)' : 'The meeting refused to let the bot in');
      if (state === 'ended') throw new Error('The meeting ended before the bot was let in');
      if (state === 'waiting' && !waitingSaid) { waitingSaid = true; process.send?.({ waiting: true }); await setStatus('waiting_room'); }
      if (makeRoom) { log('Gave its place to another meeting'); throw new Error('Nobody let the bot in'); }
      if (Date.now() > admitDeadline) throw new Error('Nobody let the bot in');
      if (state === 'expired' || (platform === platforms.meet && state === 'waiting' && Date.now() - askedAt > ASK_AGAIN_MS)) {
        log('Nobody answered yet. Asking again');
        await page.goto(platform.joinUrl(job.url), { waitUntil: 'domcontentloaded', timeout: 60000 });
        await platform.prejoin(page, job.botName, log);
        askedAt = Date.now();
      }
      await platform.dismissDialogs?.(page, log);
      await sleep(2000);
    }
  };

  let page;
  for (let attempt = 1; ; attempt++) {
    const viaProxy = Boolean(PROXY_URL) && attempt % 2 === 0;
    try {
      page = await tryJoin(viaProxy);
      break;
    } catch (err) {
      if (!err.refused || attempt >= JOIN_TRIES || stopAsked) throw err;
      const nextProxy = Boolean(PROXY_URL) && (attempt + 1) % 2 === 0;
      const said = await browser?.contexts?.()[0]?.pages?.()[0]?.evaluate(() => document.body?.innerText || '').catch(() => '');
      if (said) log(`Page said: ${said.replace(/\s+/g, ' ').slice(0, 300)}`);
      log(`${platform.name} turned the bot away before anyone was asked (try ${attempt} of ${JOIN_TRIES}). Trying again${nextProxy ? ' through the proxy' : PROXY_URL ? ' directly' : ''}`);
      await closeBrowser();
      await sleep(4000 + Math.random() * 4000);
    }
  }
  if (!page) return;

  log('Let in');
  // Recording starts the moment the bot is in. Layout, captions and the chat notice come after: done
  // first, they took 25 s on 3 Dec 2026 and the start of the meeting was lost.
  if (await startCapture()) {
    // The normal way: one ffmpeg records the bot's screen and sound into one file; nothing records in the page.
    captureUsed = true;
    audioOut.end(resolveRec);
    videoOut?.end(resolveVideo);
    log(`Recording ${wantVideo ? `video (${VIDEO_W}x${VIDEO_H}, ${SCREEN_FPS} frames a second) and sound` : 'sound'} from the bot's ${wantVideo ? 'screen and ' : ''}sound system`);
  } else {
    // Fallback (no sound system or screen of its own): record inside the page, as before.
    startPulseRecording();
    if (process.env.BOT_TAB_AUDIO !== '0') await grabTabAudio(page);
    startedAt.page = Date.now();
    const r = await startCompositeRecorder(page, { video: pageVideo });
    const streams = await startTrackRecorders(page).catch(() => 0);
    log(`Recording inside the page: ${wantVideo ? 'video and ' : ''}sound from ${streams ? `${streams} speaker stream${streams === 1 ? '' : 's'} and ${r.tabAudio ? 'the tab' : 'a live mix'}` : r.tabAudio ? 'the tab' : 'a live mix'}`);
    setTimeout(async () => {
      const lvl = await audioLevel(page, 8000).catch(() => null);
      if (lvl != null) log(lvl > 0.002 ? 'Sound is coming through' : 'Silent so far (nobody talking yet, or no sound reaching the bot)');
    }, 20000);
  }
  recStart = startedAt.capture || startedAt.pulse || startedAt.page;
  prioritize();
  // Meet's bars off the picture at once (they were in the first 45 s of every recording).
  if (wantVideo) await platform.cleanView?.(page, job.botName);
  try { cpuAtStart = cpuParts(); } catch {}
  await setStatus('recording');
  await post({ startedAt: new Date(recStart).toISOString() });
  // The meeting's name as Google Meet shows it (a calendar meeting's title), so a meeting sent by link is named
  // at once. A meeting started on the spot only has its code; the server ignores that.
  if (platform === platforms.meet) {
    const name = await page.evaluate(() => {
      const el = document.querySelector('[data-meeting-title]');
      return (el?.getAttribute('data-meeting-title') || el?.textContent || document.title.replace(/^(Google )?Meet\s*[-–:]\s*/i, '') || '').trim();
    }).catch(() => '');
    if (name && !/^(Google )?Meet$/i.test(name)) {
      log(`Meeting name: ${name.slice(0, 120)}`);
      await post({ meetingTitle: name.slice(0, 120) });
    }
  }

  // Meet's captions name the speakers, and are the only text left if the recording is lost. Indonesian
  // captions whenever the company speaks Indonesian (they cope with English mixed in; English captions of
  // Indonesian speech were gibberish on 8 Dec 2026), else its first language Meet has captions for.
  const langs = job.stt?.languages?.length ? job.stt.languages : [job.stt?.language].filter(Boolean);
  const lang = langs.includes('id') ? 'id' : langs.find((l) => l !== 'en' && LANGUAGES[l]?.meet) || 'en';
  const setup = { botName: job.botName, video: wantVideo, captionLanguage: LANGUAGES[lang]?.meet && lang !== 'en' ? { name: LANGUAGES[lang].label.split(' (')[0], pattern: LANGUAGES[lang].meet } : null };
  let setupFailed = (await platform.afterJoin(page, log, setup)) ?? [];
  let setupTries = 0;
  // Where the people are on the screen, against the band being recorded (checks CAPTURE_TOP and WINDOW_H_VIDEO).
  if (wantVideo && screenH() > SCREEN_H) {
    const area = await page.evaluate(() => {
      const rs = [...document.querySelectorAll('[data-participant-id]')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 120 && r.height > 80);
      return rs.length ? { top: Math.round(Math.min(...rs.map((r) => r.top))), bottom: Math.round(Math.max(...rs.map((r) => r.bottom))), h: innerHeight } : null;
    }).catch(() => null);
    if (area) log(`People on screen from ${area.top} to ${area.bottom} px of ${area.h}; recording ${CAPTURE_TOP} to ${CAPTURE_TOP + SCREEN_H}`);
  }
  if (job.announce !== false) await platform.announce(page, `Hi, I'm ${job.botName}. I'm recording this meeting${wantVideo ? '' : "'s audio"} and taking notes.`, log);

  const assembler = new CaptionAssembler((speaker, text, at) => {
    const line = { speaker, text, at: Math.max(0, at - recStart) };
    captions.push({ speaker, text, t_ms: line.at });
    pending.utterances.push(line);
  });

  let aloneSince = null;
  let tick = 0;
  let housekeepingFailed = false;
  for (;;) {
    await sleep(1000);
    tick++;
    let snapshot = null;
    for (const frame of page.frames()) {
      snapshot = await frame.evaluate(captionSnapshot, platform.captionSelectors).catch(() => null);
      if (snapshot) break;
    }
    assembler.push(snapshot, Date.now());

    if (stopAsked) { assembler.flush(); log('Asked to leave'); return finish(page); }
    if (tick % 5) continue;
    // Housekeeping never ends a recording: on 8 Dec 2026 a pop-up button Meet wouldn't let us click
    // (someone was presenting) timed out and 18 minutes of a meeting were thrown away.
    try {
      await platform.ensureMuted?.(page, log);
      await platform.dismissDialogs?.(page);
      if (wantVideo) await platform.cleanView?.(page, job.botName);
      if (tick % 60 === 0) prioritize();
      // Setup steps that failed after joining (a pop-up in the way, the toolbar hidden): again every 30 s, 6 times.
      if (setupFailed.length && tick % 30 === 0 && setupTries < 6 && platform.retrySetup) {
        setupTries++;
        setupFailed = await platform.retrySetup(page, setupFailed, setup, log);
        if (setupFailed.length && setupTries === 6) log(`Gave up on: ${setupFailed.join(', ')}`);
      }
    } catch (e) {
      if (!housekeepingFailed) log(`Skipped a tidy-up step: ${String(e.message).split('\n')[0].slice(0, 120)}`);
      housekeepingFailed = true;
    }
    const s = await platform.state(page).catch(() => null);
    if (s === 'ended' || s === 'denied') { log('The meeting ended'); assembler.flush(); return finish(page); }
    if (Date.now() - recStart > MAX_MEETING_MS) { log('Hit the maximum meeting length'); assembler.flush(); return finish(page); }
    if (Date.now() - recStart > PLAN_MS) { log('The company’s meeting-bot hours for this month ran out'); assembler.flush(); return finish(page); }
    const n = await platform.participants(page);
    if (n !== null && n <= 1) {
      aloneSince ??= Date.now();
      if (Date.now() - aloneSince > ALONE_TIMEOUT_MS) { log('Everyone else left'); assembler.flush(); return finish(page); }
    } else aloneSince = null;
  }
}

/* ---------- where the CPU goes (Linux): logged at the end of each meeting, to find what to cut ---------- */

/** Every process now: parent, CPU seconds so far, Chrome's process type, command name. */
function readProcs() {
  const procs = new Map();
  for (const pid of readdirSync('/proc').filter((d) => /^\d+$/.test(d))) {
    try {
      const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
      const f = stat.slice(stat.lastIndexOf(')') + 2).split(' ');
      const cmd = readFileSync(`/proc/${pid}/cmdline`, 'utf8');
      procs.set(Number(pid), { ppid: Number(f[1]), sec: (Number(f[11]) + Number(f[12])) / 100, type: /--type=([\w-]+)/.exec(cmd)?.[1] ?? '', comm: stat.slice(stat.indexOf('(') + 1, stat.lastIndexOf(')')) });
    } catch {}
  }
  const under = (root) => {
    const out = [];
    const walk = (pid) => { for (const [c, p] of procs) if (p.ppid === pid) (out.push(c), walk(c)); };
    if (procs.has(root)) (out.push(root), walk(root));
    return out;
  };
  return { procs, under };
}

/* A live meeting goes first. The server also runs other apps (load 14 to 30 on 12 cores, Dec 2026), and at the same
   priority Chrome's sound fell behind: 25 to 44 cuts a minute of speech and 70 freezes a meeting. Chrome, the screen,
   the sound system and the capture run at a higher priority while the bot is in the meeting; the work after it (making
   the smaller videos) stays at low priority. Run again now and then, because Chrome starts new processes. */
const LIVE_NICE = -10;
const raised = new Set();
function prioritize() {
  if (process.platform !== 'linux') return;
  try {
    const { procs, under } = readProcs();
    const pids = [xvfbProc?.pid, ...(chromeProc?.pid ? under(chromeProc.pid) : []), ...(captureProc?.pid ? under(captureProc.pid) : []), ...[...procs].filter(([, p]) => /^pulseaudio$/.test(p.comm)).map(([pid]) => pid)];
    let n = 0;
    for (const pid of pids) {
      if (!pid || raised.has(pid)) continue;
      try { setPriority(pid, LIVE_NICE); raised.add(pid); n++; } catch {}
    }
    if (n && raised.size === n) log(`Meeting runs ahead of other work on the server (${n} processes)`);
  } catch {}
}

/** CPU seconds so far for each part: Chrome by process type, the capture ffmpeg, the bot itself. */
function cpuParts() {
  if (process.platform !== 'linux') return null;
  const { procs, under } = readProcs();
  const parts = { bot: procs.get(process.pid)?.sec ?? 0 };
  if (captureProc?.pid) parts.capture = under(captureProc.pid).reduce((n, pid) => n + procs.get(pid).sec, 0);
  if (chromeProc?.pid) {
    for (const pid of under(chromeProc.pid)) {
      const p = procs.get(pid);
      const key = p.type === 'renderer' ? 'chrome page' : p.type === 'gpu-process' ? 'chrome drawing' : p.type === 'utility' ? 'chrome network and sound' : p.type ? `chrome ${p.type}` : 'chrome main';
      parts[key] = (parts[key] ?? 0) + p.sec;
    }
  }
  return parts;
}
let cpuAtStart = null;
function logCpu() {
  const end = cpuParts();
  if (!end || !cpuAtStart || !recStart) return;
  const secs = (Date.now() - recStart) / 1000;
  if (secs < 30) return;
  const rows = Object.entries(end).map(([k, v]) => [k, Math.max(0, v - (cpuAtStart[k] ?? 0)) / secs]).filter(([, c]) => c >= 0.01).sort((a, b) => b[1] - a[1]);
  const total = rows.reduce((n, [, c]) => n + c, 0);
  log(`CPU while recording: ${total.toFixed(2)} cores in all (${rows.map(([k, c]) => `${k} ${c.toFixed(2)}`).join(', ')})`);
}

let finishing = false; // finish has started: if it fails part way, don't run it twice
async function finish(page, finalStatus) {
  finishing = true;
  try { logCpu(); } catch {}
  if (recStart && !captureUsed) {
    await stopRecorder(page);
    await Promise.race([stopTrackRecorders(page), sleep(15000)]);
    await Promise.race([Promise.all([recDone, videoDone]), sleep(15000)]);
    await Promise.all([...trackParts.values()].map((p) => new Promise((done) => p.out.end(done))));
  }
  const packetInfo = captureUsed ? await Promise.race([flushPackets(page), sleep(10000)]) : null;
  await Promise.all([stopPulseRecording(), stopCapture()]);
  if (packetOut) await new Promise((done) => { packetOut.on('error', done); packetOut.end(done); });
  await platform.leave(page).catch(() => {});
  log('Left the meeting');
  await browser.close().catch(() => {});
  if (finalStatus === 'stopped' && !recStart) return setStatus('stopped');
  await setStatus('processing');
  await dropSink();
  dropScreen();

  // The sound (<id>.webm, what's played and transcribed) and, for video, the compressed MP4s.
  let compressing = Promise.resolve([]);
  if (captureUsed) {
    rmSync(videoFile, { force: true });
    if (existsSync(captureFile) && statSync(captureFile).size > 1000) {
      await extractAudio(captureFile, recFile).catch((e) => log(`Could not take the sound out of the recording: ${e.message.slice(0, 120)}`));
      const cuts = await cutsPerMinute(recFile).catch(() => null);
      if (cuts != null) log(`Live sound: ${cuts} cuts per minute of speech`);
      await usePacketSound(packetInfo);
      if (wantVideo) {
        const { frame, dup_frames: dup } = captureFrames;
        if (frame) log(`Video: ${SCREEN_FPS} frames a second; ${dup} of ${frame} frames (${Math.round((dup / frame) * 1000) / 10}%) repeat the one before because the server fell behind`);
        compressing = compressAll();
      } else rmSync(captureFile, { force: true });
    } else log('The recording came out empty');
  } else await pickPageSound();

  // Seekable files with the right length. Without ffmpeg (a dev machine) the meeting's own length stands in.
  const remuxedSec = await fixRecording(recFile).catch((e) => (log(`Could not tidy the recording: ${e.message}`), null));
  if (!captureUsed && wantVideo && existsSync(videoFile)) await fixRecording(videoFile).catch(() => {});
  const seconds = remuxedSec ?? (await durationSec(recFile)) ?? (existsSync(recFile) ? (Date.now() - recStart) / 1000 : null);
  const mb = (f) => (existsSync(f) ? Math.round((statSync(f).size / 1048576) * 10) / 10 : 0);
  const sizeMb = mb(recFile);

  // Transcript: from the recording when a speech service is set (much better than captions outside
  // English); names come from the captions. Otherwise the live captions are the transcript.
  // Kept next to the audio so "Transcribe again" later still knows who spoke when.
  // It runs while the video is being compressed.
  try { writeFileSync(join(recDir, `${id}.captions.json`), JSON.stringify(captions)); } catch {}
  let transcript = captions.map((c) => ({ speaker: c.speaker, text: c.text, at: c.t_ms }));
  const stt = job.stt;
  if (seconds && stt?.provider && stt.apiKey && TRANSCRIBERS[stt.provider]) {
    try {
      const lines = await transcribeRecording(recFile, stt, captions, { names: job.names ?? [], log });
      if (lines.length) {
        transcript = lines.map((l) => ({ speaker: l.speaker, text: l.text, at: l.t_ms }));
        log(`Transcribed with ${TRANSCRIBERS[stt.provider].short}`);
      } else log('The speech service heard no words; kept the live captions');
    } catch (e) {
      log(`Transcription failed (${e.message.slice(0, 160)}); kept the live captions`);
    }
  } else if (!transcript.length) log('No captions came through and no speech service is set, so there is no transcript');

  const qualities = await compressing;
  const videoMbOf = (sizes) => Math.round(sizes.reduce((s, h) => s + mb(qualityFile(h)), 0) * 10) / 10;
  const videoMb = !wantVideo ? 0 : captureUsed ? videoMbOf(qualities) : mb(videoFile);
  await flush();
  await post({ status: 'recorded', recording: seconds ? { seconds: Math.round(seconds), sizeMb, ...(videoMb ? { videoMb } : {}), ...(qualities.length ? { qualities } : {}) } : null, transcript });

  // The meeting can be watched now; the smaller sizes (for slow connections) follow.
  if (qualities.length && existsSync(captureFile)) {
    const t0 = Date.now();
    const more = [];
    for (const h of QUALITIES.filter((x) => !qualities.includes(x))) {
      try {
        await compressVideo(captureFile, qualityFile(h), h);
        more.push(h);
      } catch (e) {
        log(`Could not make the ${h}p video: ${e.message.slice(0, 120)}`);
      }
    }
    rmSync(captureFile, { force: true });
    if (more.length) {
      const all = QUALITIES.filter((h) => qualities.includes(h) || more.includes(h));
      log(`Smaller video sizes ready: ${more.map((h) => `${h}p`).join(', ')} (${Math.round((Date.now() - t0) / 1000)} s)`);
      await flush();
      await post({ status: 'video-sizes', qualities: all, videoMb: videoMbOf(all) });
    }
  }
}

// The sound put together from the call's packets, in place of the live one when it has everything the live one has.
async function usePacketSound(info) {
  const out = join(recDir, `${id}.rebuilt.webm`);
  const how = info ? `${info.tapped} of ${info.tracks} streams, ${info.way}${Object.keys(info.kinds ?? {}).length ? `, ${Object.keys(info.kinds).join(' ')}` : ''}${info.error ? `, ${info.error}` : ''}` : 'the page gave no answer';
  const delay = (info?.pictureMs ?? info?.delayMs ?? 300) + DRAW_MS;
  try {
    if (!packetBytes) return log(`Kept the live sound: no sound packets came through (${how})`);
    const r = await rebuildSound(packetFile, captureFile, out, startedAt.first || startedAt.capture, delay);
    const facts = r.streams ? `${r.streams} stream${r.streams === 1 ? '' : 's'}, ${r.packets} packets, ${r.missing} never arrived, ${r.newSec} s of speech against ${r.liveSec} s live, moved ${delay} ms to match the picture` : how;
    if (!r.ok) return log(`Kept the live sound: ${r.why} (${facts}; ${how})`);
    const cuts = await cutsPerMinute(out).catch(() => null);
    if (wantVideo) await replaceSound(captureFile, out);
    renameSync(out, recFile);
    log(`Sound put together from the call's own packets: ${cuts ?? 'unknown'} cuts per minute of speech (${facts}; ${how})`);
  } catch (e) {
    log(`Kept the live sound: could not put the packets together (${e.message.slice(0, 160)}; ${how})`);
  } finally {
    rmSync(out, { force: true });
    if (process.env.KEEP_PACKETS !== '1') rmSync(packetFile, { force: true });
  }
}

// The full-size video, ready to stream at once (MP4, index at the front, a seek point every 2 s): the recording's
// own picture, copied, with the sound made playable everywhere. The smaller sizes are made after the recording
// is already in the app (finish). Returns the sizes that worked.
async function compressAll() {
  const h = QUALITIES[0];
  const t0 = Date.now();
  try {
    await compressVideo(captureFile, qualityFile(h), h, { keepVideo: true });
    log(`Video ready in ${h}p (${Math.round((Date.now() - t0) / 1000)} s)`);
    return [h];
  } catch (e) {
    log(`Could not make the ${h}p video (${e.message.slice(0, 120)}); trying again at full quality`);
  }
  try {
    await compressVideo(captureFile, qualityFile(h), h);
    return [h];
  } catch (e) {
    log(`Could not make the video: ${e.message.slice(0, 120)}; the sound is kept`);
    return [];
  }
}

// Fallback only (recorded inside the page): pick the cleanest sound and put it into the video.
async function pickPageSound() {
  const streamsFile = join(recDir, `${id}.streams.webm`);
  const db = (v) => (v == null ? 'unknown' : v === -Infinity ? 'silent' : `${Math.round(v)} dB`);
  try {
    if (await mixTracks([...trackParts.values()], streamsFile)) {
      const [streamsPeak, livePeak] = await Promise.all([peakDb(streamsFile), peakDb(recFile)]);
      log(`Loudest moment: speaker streams ${db(streamsPeak)}, live recording ${db(livePeak)}`);
      if (streamsPeak != null && (streamsPeak > -50 || !(livePeak > -50))) {
        renameSync(streamsFile, recFile);
        log(`Sound mixed from ${trackParts.size} speaker stream${trackParts.size === 1 ? '' : 's'}`);
      }
    }
  } catch (e) {
    log(`Could not mix the speaker streams (${e.message.slice(0, 120)}); kept the live recording`);
  }
  rmSync(streamsFile, { force: true });
  for (const p of trackParts.values()) rmSync(p.file, { force: true });
  try {
    if (existsSync(pulseFile) && statSync(pulseFile).size > 1000) {
      const [pulsePeak, pulseCuts, recCuts] = await Promise.all([peakDb(pulseFile), cutsPerMinute(pulseFile), cutsPerMinute(recFile)]);
      const n = (v) => (v == null ? 'unknown' : String(v));
      log(`Sound cuts per minute of speech: sound system ${n(pulseCuts)}, page recording ${n(recCuts)}`);
      if (pulsePeak != null && pulsePeak > -50 && (pulseCuts == null || recCuts == null || pulseCuts <= recCuts)) {
        renameSync(pulseFile, recFile);
        log('Kept the sound recorded from the sound system');
      }
    }
  } catch (e) {
    log(`Could not compare the sound system's copy (${e.message.slice(0, 120)})`);
  }
  rmSync(pulseFile, { force: true });
  if (wantVideo) await swapVideoAudio(videoFile, recFile).catch((e) => log(`The video kept its live sound: ${e.message.slice(0, 120)}`));
}

main()
  .catch(async (err) => {
    const page = browser?.contexts?.()[0]?.pages?.()[0];
    if (page) {
      const text = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
      if (text) log(`Page said: ${text.replace(/\s+/g, ' ').slice(0, 600)}`);
    }
    // Something broke after recording started: keep what was recorded rather than throw it away.
    if (recStart && page && !finishing) {
      log(`Something went wrong, saving what was recorded: ${err.message.split('\n')[0].slice(0, 120)}`);
      console.error(err);
      try { await finish(page); return; } catch (e) { console.error(e); }
    }
    await setStatus('failed', err.message.split('\n')[0]);
    console.error(err);
    await browser?.close().catch(() => {});
  })
  .finally(async () => {
    clearInterval(flushTimer);
    await flush();
    await sending;
    chromeProc?.kill();
    try { if (profileDir) rmSync(profileDir, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch {}
    pulseRec?.kill('SIGKILL');
    dropScreen();
    rmSync(captureFile, { force: true });
    rmSync(pulseFile, { force: true });
    if (process.env.KEEP_PACKETS !== '1') rmSync(packetFile, { force: true });
    await dropSink();
    process.exit(0);
  });
