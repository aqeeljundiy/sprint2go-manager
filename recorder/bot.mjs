// One bot = one process = one meeting. The recorder server forks this with the job in a file
// (deleted as soon as it's read) and tells it to stop over IPC. Everything the bot learns goes
// back to sprint2go by HTTP: status, log lines, live captions, and at the end the transcript.
// Audio only: the meeting's mixed sound, recorded as Opus in WebM.
import { chromium } from 'playwright';
import { cpSync, createWriteStream, existsSync, mkdtempSync, readFileSync, renameSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { platforms } from './bot/platforms.mjs';
import { stopRecorder, startCompositeRecorder, startTrackRecorders, stopTrackRecorders, grabTabAudio, audioLevel, hookAudioTracks, captionSnapshot, CaptionAssembler } from './bot/page.mjs';
import { fixRecording, durationSec, mixTracks, peakDb, cutsPerMinute, swapVideoAudio, videoSmoothness, transcribeRecording, FFMPEG_BIN, LANGUAGES, TRANSCRIBERS } from './transcribe.mjs';

const jobFile = process.argv[2];
const job = JSON.parse(readFileSync(jobFile, 'utf8'));
rmSync(jobFile, { force: true });
const { id, callback, secret, recDir } = job;
const platform = platforms[/zoom\./i.test(job.url) ? 'zoom' : 'meet'];

const ADMIT_TIMEOUT_MS = Number(process.env.ADMIT_TIMEOUT_MIN || 10) * 60_000;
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
process.on('message', (m) => { if (m?.stop) stopAsked = true; });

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

/* ---------- the screen: one virtual screen per video bot ---------- */
// Drawing the call onto a canvas and encoding it inside Chrome made 6 to 7 frames a second with
// hundreds of freezes on a loaded server, and Chrome's encoder put seek points up to 80 s apart, so
// the player was slow to skip. Instead each video bot gets its own small screen, and ffmpeg records it
// in its own process at a steady rate, with a seek point every 4 s. The page recorder stays the fallback.
const SCREEN_W = 960;
const SCREEN_H = 540;
const SCREEN_FPS = 8;
const screenFile = join(recDir, `${id}.screen.webm`);
let display = null;
let xvfbProc = null;
let screenRec = null;
// When each copy started (ms), so the chosen sound lines up with the screen recording.
const startedAt = { screen: 0, page: 0, pulse: 0 };
async function makeScreen() {
  if (process.platform !== 'linux' || HEADLESS || display) return;
  for (let n = 100 + Math.floor(Math.random() * 50), tries = 0; tries < 20; n++, tries++) {
    if (existsSync(`/tmp/.X11-unix/X${n}`) || existsSync(`/tmp/.X${n}-lock`)) continue;
    const p = spawn('Xvfb', [`:${n}`, '-screen', '0', `${SCREEN_W}x${SCREEN_H}x24`, '-nolisten', 'tcp'], { stdio: 'ignore' });
    p.on('error', () => {});
    for (let i = 0; i < 50 && !existsSync(`/tmp/.X11-unix/X${n}`) && p.exitCode === null; i++) await sleep(100);
    if (existsSync(`/tmp/.X11-unix/X${n}`) && p.exitCode === null) { xvfbProc = p; display = `:${n}`; return; }
    p.kill('SIGKILL');
  }
  log('Could not make a screen of its own; recording the video inside the page');
}
function dropScreen() {
  screenRec?.kill('SIGKILL');
  screenRec = null;
  xvfbProc?.kill('SIGKILL');
  xvfbProc = null;
}
// Starts ffmpeg on the bot's screen; resolves true once it is clearly running.
async function startScreenRecording() {
  if (!display) return false;
  startedAt.screen = Date.now();
  const p = spawn(FFMPEG_BIN, ['-hide_banner', '-v', 'error', '-y', '-f', 'x11grab', '-draw_mouse', '0', '-framerate', String(SCREEN_FPS),
    '-video_size', `${SCREEN_W}x${SCREEN_H}`, '-i', display,
    '-c:v', 'libvpx', '-deadline', 'realtime', '-cpu-used', '8', '-b:v', '500k', '-g', String(SCREEN_FPS * 4), '-keyint_min', String(SCREEN_FPS * 4), '-threads', '2',
    screenFile], { stdio: ['pipe', 'ignore', 'pipe'] });
  let err = '';
  p.stderr.on('data', (d) => { if (err.length < 400) err += d; });
  p.on('error', () => {});
  await sleep(1500);
  if (p.exitCode !== null) { log(`Could not record the screen (${err.trim().slice(0, 160) || 'ffmpeg stopped'}); recording the video inside the page`); return false; }
  screenRec = p;
  return true;
}
async function stopScreenRecording() {
  const p = screenRec;
  screenRec = null;
  if (!p) return;
  await new Promise((resolve) => {
    p.on('close', resolve);
    try { p.stdin.write('q'); p.stdin.end(); } catch {}
    setTimeout(() => p.kill('SIGINT'), 4000);
    setTimeout(resolve, 10000);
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
    process.platform === 'linux' ? '--kiosk' : '--window-size=1280,807',
    '--window-position=0,0',
    ...(process.platform === 'linux' ? ['--disable-gpu', '--disable-software-rasterizer'] : []),
    '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-default-apps',
    '--disable-blink-features=AutomationControlled',
    '--disable-features=Translate,MediaRouter,OptimizationHints,CalculateNativeWinOcclusion,InterestFeedContentSuggestions',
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
  const chromeEnv = { ...process.env, LANG: 'en_US.UTF-8', LANGUAGE: 'en_US:en', ...(sinkModule ? { PULSE_SINK: SINK } : {}), ...(display ? { DISPLAY: display } : {}) };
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
    await page.addInitScript(hookAudioTracks);
  };

  // One try: a fresh Chrome, the join screen, the knock, then waiting to be let in. Returns the page once
  // the bot is in the call, or null when it was asked to stop first. A refusal throws with `refused` set.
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

    const admitDeadline = Date.now() + ADMIT_TIMEOUT_MS;
    let waitingSaid = false;
    for (;;) {
      if (stopAsked) { await finish(page, 'stopped'); return null; }
      const state = await platform.state(page);
      if (state === 'in_call') return page;
      if (state === 'bot_blocked') throw refused('Zoom turned the bot away as an automated guest (the host was never asked)');
      // Once the host has seen the request, a "no" is the host's answer: don't knock again.
      if (state === 'denied') throw waitingSaid ? new Error('The host didn’t let the bot in') : refused(platform === platforms.meet ? 'Google Meet refused the bot’s request to join (the host was never asked)' : 'The meeting refused to let the bot in');
      if (state === 'ended') throw new Error('The meeting ended before the bot was let in');
      if (state === 'waiting' && !waitingSaid) { waitingSaid = true; await setStatus('waiting_room'); }
      if (Date.now() > admitDeadline) throw new Error('Nobody let the bot in');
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
  startPulseRecording();

  // The live recording is the tab's own sound: it always has what the meeting played, but on a busy
  // server it drops bits and clicks. BOT_TAB_AUDIO=0 records a Web Audio mix of the call streams instead.
  if (process.env.BOT_TAB_AUDIO !== '0') await grabTabAudio(page);
  if (wantVideo && (await startScreenRecording())) {
    pageVideo = false;
    videoOut.end(resolveVideo);
  }
  startedAt.page = Date.now();
  const r = await startCompositeRecorder(page, { video: pageVideo });
  // Next to it, each speaker stream of the call is recorded on its own and mixed after the meeting. That
  // recording has no gaps or clicks, but Google Meet's streams can be silent (30 Nov 2026: a whole meeting
  // came out as digital silence while the tab had the voices), so afterwards the one with sound is kept.
  const streams = await startTrackRecorders(page).catch(() => 0);
  log(`Recording ${wantVideo ? `video (${pageVideo ? 'inside the page' : `the bot's screen, ${SCREEN_FPS} frames a second`}) and audio` : 'audio'}; sound from ${streams ? `${streams} speaker stream${streams === 1 ? '' : 's'}, each recorded on its own, and ${r.tabAudio ? 'the tab' : 'a live mix'} next to them` : r.tabAudio ? 'the tab' : `${r.audioTracks} call stream${r.audioTracks === 1 ? '' : 's'} (live mix)`}`);
  setTimeout(async () => {
    const lvl = await audioLevel(page, 8000).catch(() => null);
    if (lvl != null) log(lvl > 0.002 ? 'Sound is coming through' : 'Silent so far (nobody talking yet, or no sound reaching the bot)');
  }, 20000);
  recStart = startedAt.pulse || startedAt.page;
  await setStatus('recording');
  await post({ startedAt: new Date(recStart).toISOString() });

  // Meet's live captions in the company's main meeting language (they default to English).
  const lang = job.stt?.languages?.[0] || job.stt?.language || 'auto';
  await platform.afterJoin(page, log, { captionLanguage: LANGUAGES[lang]?.meet && lang !== 'en' ? { name: LANGUAGES[lang].label.split(' (')[0], pattern: LANGUAGES[lang].meet } : null });
  if (job.announce !== false) await platform.announce(page, `Hi, I'm ${job.botName}. I'm recording this meeting${wantVideo ? '' : "'s audio"} and taking notes.`, log);

  const assembler = new CaptionAssembler((speaker, text, at) => {
    const line = { speaker, text, at: Math.max(0, at - recStart) };
    captions.push({ speaker, text, t_ms: line.at });
    pending.utterances.push(line);
  });

  let aloneSince = null;
  let tick = 0;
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
    await platform.ensureMuted?.(page, log);
    await platform.dismissDialogs?.(page);
    const s = await platform.state(page);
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

async function finish(page, finalStatus) {
  if (recStart) {
    await stopRecorder(page);
    await Promise.race([stopTrackRecorders(page), sleep(15000)]);
    await Promise.race([Promise.all([recDone, videoDone]), sleep(15000)]);
    await Promise.all([...trackParts.values()].map((p) => new Promise((done) => p.out.end(done))));
  }
  await Promise.all([stopPulseRecording(), stopScreenRecording()]);
  // The screen recording becomes the video (it has no sound yet: the chosen sound is put in below).
  let screenUsed = false;
  let soundFrom = 'page';
  if (existsSync(screenFile) && statSync(screenFile).size > 1000) { renameSync(screenFile, videoFile); screenUsed = true; }
  rmSync(screenFile, { force: true });
  await platform.leave(page).catch(() => {});
  log('Left the meeting');
  await browser.close().catch(() => {});
  if (finalStatus === 'stopped' && !recStart) return setStatus('stopped');
  await setStatus('processing');

  // The speaker streams become the recording when they have sound; otherwise the live recording stays.
  const streamsFile = join(recDir, `${id}.streams.webm`);
  const db = (v) => (v == null ? 'unknown' : v === -Infinity ? 'silent' : `${Math.round(v)} dB`);
  try {
    if (await mixTracks([...trackParts.values()], streamsFile)) {
      const [streamsPeak, livePeak] = await Promise.all([peakDb(streamsFile), peakDb(recFile)]);
      log(`Loudest moment: speaker streams ${db(streamsPeak)}, live recording ${db(livePeak)}`);
      // Use the streams unless they are silent while the live recording is not.
      if (streamsPeak != null && (streamsPeak > -50 || !(livePeak > -50))) {
        renameSync(streamsFile, recFile);
        log(`Sound mixed from ${trackParts.size} speaker stream${trackParts.size === 1 ? '' : 's'}`);
        if (wantVideo && !screenUsed) await swapVideoAudio(videoFile, recFile).catch((e) => log(`The video kept its live sound: ${e.message.slice(0, 120)}`));
      } else log('The speaker streams had no sound, so the live recording is kept');
    } else if (recStart) log('No speaker stream was recorded; kept the live recording');
  } catch (e) {
    log(`Could not mix the speaker streams (${e.message.slice(0, 120)}); kept the live recording`);
  }
  rmSync(streamsFile, { force: true });
  for (const p of trackParts.values()) rmSync(p.file, { force: true });

  // The copy recorded from the sound system: kept when it has sound and cuts out clearly less.
  try {
    if (existsSync(pulseFile) && statSync(pulseFile).size > 1000) {
      const [pulsePeak, pulseCuts, recCuts] = await Promise.all([peakDb(pulseFile), cutsPerMinute(pulseFile), cutsPerMinute(recFile)]);
      const n = (v) => (v == null ? 'unknown' : String(v));
      log(`Sound cuts per minute of speech: sound system ${n(pulseCuts)}, page recording ${n(recCuts)}`);
      // Kept unless it measurably cuts out more. When a meeting is too short to count (under 15 s of
      // speech), it still wins: the page copy cut out about 170 times a minute on 3 Dec 2026.
      if (pulsePeak != null && pulsePeak > -50 && (pulseCuts == null || recCuts == null || pulseCuts <= recCuts)) {
        renameSync(pulseFile, recFile);
        soundFrom = 'pulse';
        log('Kept the sound recorded from the sound system');
        if (wantVideo && !screenUsed) await swapVideoAudio(videoFile, recFile).catch((e) => log(`The video kept its live sound: ${e.message.slice(0, 120)}`));
      }
    } else if (recStart && sinkModule) log('The sound system recorded nothing; kept the page recording');
  } catch (e) {
    log(`Could not compare the sound system's copy (${e.message.slice(0, 120)})`);
  }
  rmSync(pulseFile, { force: true });
  await dropSink();
  dropScreen();
  if (screenUsed) await swapVideoAudio(videoFile, recFile, (startedAt[soundFrom] - startedAt.screen) / 1000).catch((e) => log(`Could not put the sound into the video: ${e.message.slice(0, 120)}`));
  // How smooth the video came out, so a choppy recording shows up in the log instead of in the player.
  if (wantVideo && existsSync(videoFile)) {
    const s = await videoSmoothness(videoFile).catch(() => null);
    if (s) log(`Video: ${s.fps} frames a second, ${s.freezes} freeze${s.freezes === 1 ? '' : 's'} over half a second (longest ${s.longest} s)`);
  }

  // Seekable files with the right length (remux audio and video in parallel so processing finishes faster).
  // Without ffmpeg (a dev machine) the file is still fine to play; the meeting's own length stands in.
  const [remuxedSec] = await Promise.all([
    fixRecording(recFile).catch((e) => (log(`Could not tidy the recording: ${e.message}`), null)),
    wantVideo && existsSync(videoFile) ? fixRecording(videoFile).catch(() => {}) : Promise.resolve(),
  ]);
  const seconds = remuxedSec ?? (await durationSec(recFile)) ?? (existsSync(recFile) ? (Date.now() - recStart) / 1000 : null);
  const mb = (f) => (existsSync(f) ? Math.round((statSync(f).size / 1048576) * 10) / 10 : 0);
  const sizeMb = mb(recFile);
  const videoMb = wantVideo && existsSync(videoFile) ? mb(videoFile) : 0;

  // Transcript: from the recording when a speech service is set (much better than captions outside
  // English); names come from the captions. Otherwise the live captions are the transcript.
  // Kept next to the audio so "Transcribe again" later still knows who spoke when.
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

  await flush();
  await post({ status: 'recorded', recording: seconds ? { seconds: Math.round(seconds), sizeMb, ...(videoMb ? { videoMb } : {}) } : null, transcript });
}

main()
  .catch(async (err) => {
    const page = browser?.contexts?.()[0]?.pages?.()[0];
    if (page) {
      const text = await page.evaluate(() => document.body?.innerText || '').catch(() => '');
      if (text) log(`Page said: ${text.replace(/\s+/g, ' ').slice(0, 600)}`);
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
    rmSync(screenFile, { force: true });
    rmSync(pulseFile, { force: true });
    await dropSink();
    process.exit(0);
  });
