// Recordings after the meeting: make the file seekable with the right length, and (optionally)
// transcribe its audio with a speech-to-text service. Meet's live captions are weak outside
// English (e.g. Indonesian, or Indonesian mixed with English); Whisper-class models do much better.
// Speaker names still come from the captions: each transcribed line takes the name of whoever
// the captions showed talking at that moment.
import { spawn } from 'node:child_process';
import { mkdtemp, readdir, readFile, rename, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const FFMPEG = process.env.FFMPEG_PATH || 'ffmpeg';
const FFPROBE = process.env.FFPROBE_PATH || 'ffprobe';

export const LANGUAGES = {
  auto: { label: 'Detect automatically' },
  en: { label: 'English', meet: /^English/i },
  id: { label: 'Indonesian (also fine with English mixed in)', meet: /^(Indonesian|Bahasa Indonesia)/i },
  ms: { label: 'Malay', meet: /^(Malay|Bahasa Melayu)/i },
  nl: { label: 'Dutch', meet: /^Dutch/i },
  de: { label: 'German', meet: /^German/i },
  fr: { label: 'French', meet: /^French/i },
  es: { label: 'Spanish', meet: /^Spanish/i },
  pt: { label: 'Portuguese', meet: /^Portuguese/i },
  ar: { label: 'Arabic', meet: /^Arabic/i },
  hi: { label: 'Hindi', meet: /^Hindi/i },
  ja: { label: 'Japanese', meet: /^Japanese/i },
};

export const TRANSCRIBERS = {
  // Best published accuracy for Indonesian (and Indonesian mixed with English); speakers + word timings.
  elevenlabs: {
    label: 'ElevenLabs Scribe (most accurate for Indonesian, about $0.40 per hour)',
    short: 'ElevenLabs Scribe',
    envKey: 'ELEVENLABS_API_KEY',
    keyHint: 'sk_…  from elevenlabs.io → Developers → API Keys (needs Speech to Text access)',
    model: process.env.ELEVENLABS_STT_MODEL || 'scribe_v2',
  },
  groq: {
    label: 'Groq Whisper large-v3 (best value, about $0.11 per hour)',
    short: 'Groq Whisper',
    envKey: 'GROQ_API_KEY',
    keyHint: 'gsk_…  from console.groq.com → API Keys',
    base: 'https://api.groq.com/openai/v1',
    model: 'whisper-large-v3',
  },
  openai: {
    label: 'OpenAI Whisper (about $0.36 per hour)',
    short: 'OpenAI Whisper',
    envKey: 'OPENAI_API_KEY',
    keyHint: 'sk-…  from platform.openai.com → API keys (same key as ChatGPT)',
    base: 'https://api.openai.com/v1',
    model: 'whisper-1',
  },
  // No Whisper on SumoPod (its audio endpoints are closed), but Gemini listens to audio through
  // the normal chat API and is strong at Indonesian. Uses the same SumoPod key as the AI card.
  sumopod: {
    label: 'SumoPod: Gemini listens to the audio (uses your SumoPod key)',
    short: 'SumoPod Gemini',
    envKey: 'SUMOPOD_API_KEY',
    keyHint: 'Uses the SumoPod key from the AI card (paste here only to change it)',
    base: 'https://ai.sumopod.com/v1',
    models: ['gemini/gemini-3.5-flash', 'gemini/gemini-3.1-pro-preview'],
    modelLabels: { 'gemini/gemini-3.5-flash': 'Gemini 3.5 Flash (recommended: fast, accurate)', 'gemini/gemini-3.1-pro-preview': 'Gemini 3.1 Pro (slower, highest accuracy, costs more)' },
  },
  deepgram: {
    label: 'Deepgram (about $0.26 to $0.35 per hour)',
    short: 'Deepgram',
    envKey: 'DEEPGRAM_API_KEY',
    keyHint: 'Token from console.deepgram.com → API Keys',
  },
};
// Keys live in ai_keys next to the AI keys; OpenAI shares the ChatGPT key.
export const sttKeyName = (provider) => (provider === 'openai' || provider === 'sumopod' ? provider : `stt_${provider}`);

function run(cmd, args) {
  return new Promise((resolve, reject) => {
    const p = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '', err = '';
    p.stdout.on('data', (d) => (out += d));
    p.stderr.on('data', (d) => (err = (err + d).slice(-4000)));
    p.on('error', reject);
    p.on('close', (code) => (code === 0 ? resolve(out) : reject(new Error(`${cmd} failed: ${err.trim().split('\n').pop()}`))));
  });
}

let ffmpegOk;
export async function hasFfmpeg() {
  ffmpegOk ??= await run(FFMPEG, ['-version']).then(() => true, () => false);
  return ffmpegOk;
}

export async function durationSec(file) {
  const out = await run(FFPROBE, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=nw=1:nk=1', file]).catch(() => '');
  const n = Number(out.trim());
  return Number.isFinite(n) && n > 0 ? n : null;
}

export const hms = (sec) => {
  const s = Math.round(sec), h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60);
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(s % 60).padStart(2, '0')}`;
};

// Browser recordings (MediaRecorder) have no length or seek index in the file, so players show
// a wrong length (often about a minute that keeps growing) and can't jump ahead. A copy-only
// remux writes both. Returns the real length in seconds.
export async function fixRecording(file) {
  if (!(await stat(file).catch(() => null))?.size) return null;
  if (!(await hasFfmpeg())) throw new Error('ffmpeg is not installed');
  const tmp = `${file}.fixing.webm`;
  try {
    await run(FFMPEG, ['-hide_banner', '-v', 'error', '-y', '-fflags', '+genpts', '-i', file, '-map', '0', '-c', 'copy', tmp]);
    if (!(await stat(tmp).catch(() => null))?.size) throw new Error('remux produced an empty file');
    await rename(tmp, file);
  } finally {
    await rm(tmp, { force: true });
  }
  return durationSec(file);
}

// The bot records every speaker stream of the call as its own file (see startTrackRecorders). This mixes
// them into one: each part starts at its own offset, holes in a part become silence, nothing is turned
// down when several people talk. parts: [{ file, offsetMs }]. Returns true when `out` was written.
export async function mixTracks(parts, out) {
  const ok = [];
  for (const p of parts) if ((await stat(p.file).catch(() => null))?.size > 1000) ok.push(p);
  if (!ok.length || !(await hasFfmpeg())) return false;
  const tmp = `${out}.mixing.webm`;
  try {
    const inputs = ok.flatMap((p) => ['-i', p.file]);
    const chains = ok.map((p, i) => `[${i}:a]aresample=48000:async=1:first_pts=0,adelay=${Math.max(0, Math.round(p.offsetMs || 0))}:all=1[a${i}]`);
    const mix = ok.length > 1
      ? `${ok.map((_, i) => `[a${i}]`).join('')}amix=inputs=${ok.length}:normalize=0:dropout_transition=0,alimiter=limit=0.9:level=disabled[out]`
      : '[a0]anull[out]';
    await run(FFMPEG, ['-hide_banner', '-v', 'error', '-y', ...inputs, '-filter_complex', [...chains, mix].join(';'),
      '-map', '[out]', '-ac', '1', '-c:a', 'libopus', '-b:a', '64k', tmp]);
    if (!((await stat(tmp).catch(() => null))?.size > 1000)) throw new Error('the mix came out empty');
    await rename(tmp, out);
    return true;
  } finally {
    await rm(tmp, { force: true });
  }
}

export const FFMPEG_BIN = FFMPEG;

// How often the sound cuts out: stretches of exact digital silence (3 to 200 ms) with speech on both sides, which
// normal pauses never are. Per minute of speech, over the first 10 minutes. null when it can't tell (no ffmpeg, no
// speech). Used to keep whichever recording of a meeting cuts out least.
export function cutsPerMinute(file) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, ['-v', 'error', '-t', '600', '-i', file, '-vn', '-ac', '1', '-ar', '16000', '-f', 's16le', '-'], { stdio: ['ignore', 'pipe', 'ignore'] });
    const W = 320; // 20 ms
    let carry = Buffer.alloc(0);
    let frameSum = 0, frameN = 0, frames = 0, loudFrames = 0;
    const loud = []; // per 20 ms frame: loud or not
    let run = 0, runStartFrame = -1, cuts = 0;
    const pending = []; // cuts waiting to see the frame after them: [frameBefore, frameAfter]
    p.stdout.on('data', (chunk) => {
      const buf = carry.length ? Buffer.concat([carry, chunk]) : chunk;
      const n = Math.floor(buf.length / 2);
      for (let i = 0; i < n; i++) {
        const v = buf.readInt16LE(i * 2);
        frameSum += v * v;
        if (++frameN === W) {
          const isLoud = Math.sqrt(frameSum / W) > 600;
          loud.push(isLoud);
          if (isLoud) loudFrames++;
          frames++;
          frameSum = 0;
          frameN = 0;
        }
        if (v === 0) {
          if (run === 0) runStartFrame = frames;
          run++;
        } else {
          if (run >= 48 && run <= 3200) pending.push([runStartFrame - 1, frames + 1]);
          run = 0;
        }
      }
      carry = buf.subarray(n * 2);
    });
    p.on('error', () => resolve(null));
    p.on('close', () => {
      for (const [b, e] of pending) if (b >= 0 && e < loud.length && loud[b] && loud[e]) cuts++;
      const speechMin = (loudFrames * 0.02) / 60;
      resolve(speechMin > 0.25 ? Math.round((cuts / speechMin) * 10) / 10 : null);
    });
  });
}

// The sound of a recording on its own, as Opus in WebM (copied, not re-encoded).
export async function extractAudio(file, out) {
  const tmp = `${out}.extracting.webm`;
  try {
    await run(FFMPEG, ['-hide_banner', '-v', 'error', '-y', '-i', file, '-vn', '-map', '0:a:0', '-c:a', 'copy', tmp]);
    if (!(await stat(tmp).catch(() => null))?.size) throw new Error('no sound in the recording');
    await rename(tmp, out);
  } finally {
    await rm(tmp, { force: true });
  }
}

// One streamable size of a recording: H.264 + AAC in MP4, index at the front so it starts at once,
// a seek point every 4 s. Runs at low priority so meetings being recorded aren't slowed.
// keepVideo: the recording is already this size, so its picture is copied as it is (seconds, not minutes).
export async function compressVideo(file, out, height, { keepVideo = false } = {}) {
  const tmp = `${out}.part.mp4`;
  const nice = process.platform === 'linux' ? ['nice', ['-n', '10', FFMPEG]] : [FFMPEG, []];
  try {
    await run(nice[0], [...nice[1], '-hide_banner', '-v', 'error', '-y', '-i', file,
      ...(keepVideo ? ['-c:v', 'copy'] : ['-vf', `scale=-2:${height}`, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', height >= 480 ? '28' : '29', '-g', '40', '-pix_fmt', 'yuv420p', '-threads', '2']),
      '-c:a', 'aac', '-b:a', height >= 480 ? '96k' : '64k', '-movflags', '+faststart', tmp]);
    if (!(await stat(tmp).catch(() => null))?.size) throw new Error('empty file');
    await rename(tmp, out);
  } finally {
    await rm(tmp, { force: true });
  }
}

// How smooth a video is: frames a second, and how often (and how long) the picture froze for over half
// a second because frames were missing. null if it can't be read.
export async function videoSmoothness(file) {
  const out = await run(FFPROBE, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'packet=pts_time', '-of', 'csv=p=0', file]).catch(() => '');
  const ts = String(out).split('\n').map((l) => parseFloat(l)).filter((n) => Number.isFinite(n)).sort((a, b) => a - b);
  if (ts.length < 10) return null;
  const span = ts[ts.length - 1] - ts[0];
  let freezes = 0, longest = 0;
  for (let i = 1; i < ts.length; i++) {
    const gap = ts[i] - ts[i - 1];
    if (gap > 0.5) freezes++;
    longest = Math.max(longest, gap);
  }
  return { fps: Math.round((ts.length / span) * 10) / 10, freezes, longest: Math.round(longest * 10) / 10 };
}

// Loudest moment of a recording in dB (0 = full scale, -91 or lower = digital silence). null if unknown.
export function peakDb(file) {
  return new Promise((resolve) => {
    const p = spawn(FFMPEG, ['-hide_banner', '-nostats', '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-'], { stdio: ['ignore', 'ignore', 'pipe'] });
    let err = '';
    p.stderr.on('data', (d) => (err = (err + d).slice(-6000)));
    p.on('error', () => resolve(null));
    p.on('close', () => { const m = err.match(/max_volume:\s*(-?[\d.]+|-inf) dB/); resolve(m ? (m[1] === '-inf' ? -Infinity : Number(m[1])) : null); });
  });
}

// Give a video recording the clean mixed audio in place of the sound it was recorded with.
// audioDelaySec: how much later the audio started recording than the video (negative: earlier).
export async function swapVideoAudio(video, audio, audioDelaySec = 0) {
  if (!(await stat(video).catch(() => null))?.size || !(await stat(audio).catch(() => null))?.size) return;
  const tmp = `${video}.swapping.webm`;
  const delay = Number.isFinite(audioDelaySec) && Math.abs(audioDelaySec) >= 0.05 && Math.abs(audioDelaySec) < 30 ? ['-itsoffset', audioDelaySec.toFixed(3)] : [];
  try {
    await run(FFMPEG, ['-hide_banner', '-v', 'error', '-y', '-fflags', '+genpts', '-i', video, ...delay, '-i', audio, '-map', '0:v:0', '-map', '1:a:0', '-c', 'copy', tmp]);
    if (!(await stat(tmp).catch(() => null))?.size) throw new Error('empty file');
    await rename(tmp, video);
  } finally {
    await rm(tmp, { force: true });
  }
}

// Audio only, mono 16 kHz, normalized so quiet speakers and loud speakers are equally clear, cut into chunks.
// 48k Opus by default; 64k MP3 for chat-style APIs, where it's the format every gateway accepts.
async function audioChunks(file, chunkSec, format = 'ogg') {
  const dir = await mkdtemp(join(tmpdir(), 'mb-audio-'));
  const codec = format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '64k'] : ['-c:a', 'libopus', '-b:a', '48k'];
  await run(FFMPEG, ['-hide_banner', '-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '16000',
    '-af', 'highpass=f=80,dynaudnorm=f=150:g=15:p=0.9:m=10', ...codec,
    '-f', 'segment', '-segment_time', String(chunkSec), '-reset_timestamps', '1', join(dir, `part%03d.${format}`)]);
  const files = (await readdir(dir)).filter((f) => f.endsWith(`.${format}`)).sort().map((f) => join(dir, f));
  return { dir, files };
}

// Whisper's well-known inventions on silence or music (it learned them from video subtitles).
const HALLUCINATION = /^(terima kasih( telah| sudah)? (menonton|menyaksikan)|thanks? (you )?for watching|subtitles? by|sampai jumpa( lagi)?( di video (berikutnya|selanjutnya))?|jangan lupa (like|subscribe)|please subscribe|\[?(musik|music|tepuk tangan|applause)\]?)[.!\s]*$/i;

async function whisper(t, apiKey, path, { language, prompt }) {
  const form = new FormData();
  form.append('file', new Blob([await readFile(path)], { type: 'audio/ogg' }), 'audio.ogg');
  form.append('model', t.model);
  form.append('response_format', 'verbose_json');
  form.append('temperature', '0');
  if (language !== 'auto') form.append('language', language);
  if (prompt) form.append('prompt', prompt);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(`${t.base}/audio/transcriptions`, { method: 'POST', headers: { Authorization: `Bearer ${apiKey}` }, body: form });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return Object.assign((data.segments || []).map((s) => ({ start: s.start, end: s.end, text: s.text?.trim(), noSpeech: s.no_speech_prob, logprob: s.avg_logprob })), { heard: WHISPER_NAMES[String(data.language || '').toLowerCase()] ?? data.language ?? null });
    if ((res.status === 429 || res.status >= 500) && attempt < 4) { await new Promise((r) => setTimeout(r, 5000 * attempt)); continue; }
    throw new Error(`${t.short}: ${data.error?.message || `HTTP ${res.status}`}`);
  }
}

// ISO 639-1 → 639-3 for ElevenLabs, and Whisper's language names → 639-1.
const ISO3 = { en: 'eng', id: 'ind', ms: 'msa', nl: 'nld', de: 'deu', fr: 'fra', es: 'spa', pt: 'por', ar: 'ara', hi: 'hin', ja: 'jpn' };
const FROM_ISO3 = Object.fromEntries(Object.entries(ISO3).map(([a, b]) => [b, a]));
const WHISPER_NAMES = { english: 'en', indonesian: 'id', malay: 'ms', dutch: 'nl', german: 'de', french: 'fr', spanish: 'es', portuguese: 'pt', arabic: 'ar', hindi: 'hi', japanese: 'ja' };
const langName = (code) => LANGUAGES[code]?.label.split(' (')[0] ?? code;

async function elevenlabs(t, apiKey, path, { language }) {
  const form = new FormData();
  form.append('file', new Blob([await readFile(path)], { type: 'audio/ogg' }), 'audio.ogg');
  form.append('model_id', t.model);
  form.append('diarize', 'true');
  form.append('tag_audio_events', 'false');
  form.append('timestamps_granularity', 'word');
  if (language !== 'auto') form.append('language_code', ISO3[language] || language);
  for (let attempt = 1; ; attempt++) {
    const res = await fetch('https://api.elevenlabs.io/v1/speech-to-text', { method: 'POST', headers: { 'xi-api-key': apiKey }, body: form });
    const data = await res.json().catch(() => ({}));
    if (res.ok) return Object.assign(wordsToSegments(data.words || []), { heard: FROM_ISO3[data.language_code] ?? data.language_code ?? null });
    if ((res.status === 429 || res.status >= 500) && attempt < 4) { await new Promise((r) => setTimeout(r, 5000 * attempt)); continue; }
    const msg = data.detail?.message || (typeof data.detail === 'string' ? data.detail : null) || `HTTP ${res.status}`;
    throw new Error(`${t.short}: ${msg}`);
  }
}

// Word timings → sentence-ish segments: split on a new speaker, a pause, or a long run.
function wordsToSegments(words) {
  const segs = [];
  let cur = null;
  for (const w of words) {
    if (w.type === 'audio_event') continue;
    if (w.type === 'spacing') { if (cur) cur.text += w.text; continue; }
    const spk = w.speaker_id != null ? Number(String(w.speaker_id).replace(/\D/g, '')) : null;
    const brk = !cur || spk !== cur.dgSpeaker || w.start - cur.end > 1.2 || (w.start - cur.end > 0.5 && /[.?!]$/.test(cur.text.trim())) || cur.end - cur.start > 40;
    if (brk) { if (cur) segs.push(cur); cur = { start: w.start, end: w.end, text: w.text, dgSpeaker: spk }; }
    else { cur.text += w.text; cur.end = w.end; }
  }
  if (cur) segs.push(cur);
  return segs.map((s) => ({ ...s, text: s.text.trim() }));
}

async function deepgram(apiKey, path, { language, prompt }) {
  // nova-3 for English / auto; Indonesian and some others are on nova-2.
  const nova3 = ['auto', 'multi', 'en', 'nl', 'de', 'fr', 'es', 'pt', 'ja', 'hi'].includes(language);
  const params = new URLSearchParams({ model: nova3 ? 'nova-3' : 'nova-2', smart_format: 'true', punctuate: 'true', diarize: 'true', utterances: 'true' });
  if (language === 'auto') params.set('detect_language', 'true'); else params.set('language', language);
  if (prompt && nova3) for (const w of prompt.split(', ').slice(0, 50)) params.append('keyterm', w);
  const res = await fetch(`https://api.deepgram.com/v1/listen?${params}`, {
    method: 'POST', headers: { Authorization: `Token ${apiKey}`, 'Content-Type': 'audio/ogg' }, body: await readFile(path),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(`Deepgram: ${data.err_msg || data.error || `HTTP ${res.status}`}`);
  return (data.results?.utterances || []).map((u) => ({ start: u.start, end: u.end, text: u.transcript?.trim(), dgSpeaker: u.speaker }));
}

// Gemini (through SumoPod's OpenAI-style chat API) hears the audio and writes the transcript as JSON.
const toSec = (v) => {
  if (typeof v === 'number') return v;
  const p = String(v ?? '').trim().split(':').map(Number);
  if (p.some((n) => !Number.isFinite(n))) return null;
  return p.reduce((a, n) => a * 60 + n, 0);
};
// SumoPod retires models (1 Dec 2026: gemini-2.5-flash was gone and an hour-long meeting lost its
// transcript). When the gateway says it doesn't know the model, ask it what the key can use and take
// the nearest Gemini: same tier (flash or pro) first, newest version first. Remembered per key and model.
const replaced = new Map();
const geminiVersion = (id) => Number(id.match(/gemini-(\d+(?:\.\d+)?)/)?.[1] ?? 0);
export function pickGemini(wanted, ids) {
  const usable = ids.filter((id) => /gemini-\d/.test(id) && !/tts|image|embed|live|audio-dialog|lite/i.test(id));
  if (!usable.length) return null;
  const tier = (id) => (/flash/.test(id) ? 'flash' : /pro/.test(id) ? 'pro' : '');
  const rank = (id) => (tier(id) === (tier(wanted || '') || 'flash') ? 1000 : 0) + geminiVersion(id) * 10 - (/preview|exp/.test(id) ? 1 : 0);
  return [...usable].sort((a, b) => rank(b) - rank(a))[0];
}
async function replacementModel(t, apiKey, model) {
  const key = `${apiKey.slice(-8)}:${model}`;
  if (!replaced.has(key)) {
    replaced.set(key, fetch(`${t.base}/models`, { headers: { Authorization: `Bearer ${apiKey}` } })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => pickGemini(model, (j?.data || []).map((m) => String(m.id || '')).filter((id) => id && id !== model)))
      .catch(() => null));
  }
  return replaced.get(key);
}
const modelGone = (status, message) => (status === 400 || status === 404) && /invalid model|model.{0,40}(not found|does not exist|no longer|deprecated|unknown)|unknown model|no such model/i.test(message || '');

export async function geminiChunk(t, apiKey, model, path, opts) {
  const { log } = opts;
  model ||= t.models[0];
  try {
    return await geminiChunkOn(t, apiKey, model, path, opts);
  } catch (e) {
    if (!e.modelGone) throw e;
    const other = await replacementModel(t, apiKey, model);
    if (!other) throw e;
    if (!e.said) log?.(`${t.short} no longer offers ${model}; using ${other} instead`);
    return geminiChunkOn(t, apiKey, other, path, opts);
  }
}
const saidGone = new Set();
async function geminiChunkOn(t, apiKey, model, path, { language, languages, prompt, durationSec }) {
  const audio = (await readFile(path)).toString('base64');
  const list = (languages?.length ? languages : [language]).filter((l) => l && l !== 'auto');
  const lang = !list.length ? 'the language(s) spoken'
    : list.length > 1 ? `${list.map(langName).join(' and ')}, often mixed in the same sentence. Write every word in the language it was spoken in; never translate. It is never any other language`
    : `${langName(list[0])} (people may mix in English words or sentences: write those in English exactly as said). It is never any other language`;
  const system = 'You are a precise meeting transcriber. You write down exactly what was said, word for word. You never translate, summarise, correct grammar or invent words.';
  const text = `Transcribe this meeting recording (${Math.round(durationSec || 600)} seconds). Language: ${lang}.
${prompt ? `People in the meeting (use these spellings for names): ${prompt}.
` : ''}Rules:
- One entry per sentence or short turn. Start a new entry whenever the speaker changes.
- "start" = when the entry begins, as m:ss from the start of THIS audio.
- "speaker" = a label per distinct voice: "A", "B", "C"... (same voice, same label). Use a real name only if someone is clearly addressed or introduces themselves by it.
- Keep fillers out (eh, em, hmm) unless they carry meaning. Mark words you can't make out as [unclear].
- Skip silence, music and background noise. If nobody speaks, return an empty list.
Answer with JSON only: {"lines":[{"start":"0:04","speaker":"A","text":"..."}]}`;
  const body = (part) => JSON.stringify({ model, temperature: 0, max_tokens: 16000, response_format: { type: 'json_object' },
    messages: [{ role: 'system', content: system }, { role: 'user', content: [{ type: 'text', text }, part] }] });
  // Gateways differ in how they take audio: OpenAI-style input_audio first, then a data-URL file part.
  const parts = [
    { type: 'input_audio', input_audio: { data: audio, format: 'mp3' } },
    { type: 'file', file: { file_data: `data:audio/mpeg;base64,${audio}`, filename: 'audio.mp3' } },
  ];
  let lastErr;
  for (const part of parts) {
    for (let attempt = 1; attempt <= 3; attempt++) {
      const res = await fetch(`${t.base}/chat/completions`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` }, body: body(part) });
      const data = await res.json().catch(() => ({}));
      if (res.ok) {
        const out = data.choices?.[0]?.message?.content || '';
        const json = out.slice(out.indexOf('{'), out.lastIndexOf('}') + 1);
        let lines;
        try { lines = JSON.parse(json).lines; } catch {
          const arr = out.slice(out.indexOf('['), out.lastIndexOf(']') + 1);
          try { lines = JSON.parse(arr); } catch { lastErr = new Error(`${t.short} did not return a readable transcript`); continue; }
        }
        if (!Array.isArray(lines)) { lastErr = new Error(`${t.short} did not return a transcript list`); continue; }
        const segs = lines.map((l) => ({ start: toSec(l.start), text: String(l.text || '').trim(), label: String(l.speaker || '').trim() }))
          .filter((l) => l.text && l.start != null).sort((a, b) => a.start - b.start);
        return segs.map((s, i) => ({ start: s.start, end: Math.max(s.start + 0.5, Math.min(segs[i + 1]?.start ?? durationSec ?? s.start + 5, s.start + 60)), text: s.text, voice: s.label }));
      }
      lastErr = new Error(`${t.short}: ${data.error?.message || `HTTP ${res.status}`}`.slice(0, 300));
      if (modelGone(res.status, data.error?.message)) {
        // No way of sending audio helps when the model itself is gone. Say it once per model, not per part.
        const key = `${apiKey.slice(-8)}:${model}`;
        lastErr.modelGone = true;
        lastErr.said = saidGone.has(key);
        saidGone.add(key);
        throw lastErr;
      }
      if (res.status === 429 || res.status >= 500) { await new Promise((r) => setTimeout(r, 5000 * attempt)); continue; }
      break;   // 4xx: this way of sending audio isn't accepted; try the next one
    }
  }
  throw lastErr;
}

// Who was talking at [start, end]? Caption lines (speaker + time) close to that window vote.
function speakerAt(captions, startMs, endMs) {
  if (!captions.length) return null;
  const votes = new Map();
  for (const c of captions) {
    if (c.t_ms < startMs - 4000) continue;
    if (c.t_ms > endMs + 1500) break;
    // Captions inside the window count fully; ones just before or after count less.
    const w = c.t_ms < startMs ? 0.5 / (1 + (startMs - c.t_ms) / 500) : c.t_ms > endMs ? 0.3 / (1 + (c.t_ms - endMs) / 300) : 1;
    votes.set(c.speaker, (votes.get(c.speaker) || 0) + w);
  }
  if (votes.size) return [...votes].sort((a, b) => b[1] - a[1])[0][0];
  // Nothing nearby: the last caption speaker before this line, if recent.
  let last = null;
  for (const c of captions) { if (c.t_ms > startMs) break; last = c; }
  return last && startMs - last.t_ms < 60_000 ? last.speaker : null;
}

// Transcribe a recording. captions: [{ speaker, text, t_ms }] from Meet (for names and vocabulary).
// Returns utterances [{ speaker, text, t_ms }].
export async function transcribeRecording(file, stt, captions = [], { names = [], log = () => {} } = {}) {
  if (!(await hasFfmpeg())) throw new Error('ffmpeg is not installed');
  const t = TRANSCRIBERS[stt.provider];
  const caps = captions.filter((c) => c.speaker).sort((a, b) => a.t_ms - b.t_ms);
  // Vocabulary hint: people's names help the model spell them.
  const people = [...new Set([...caps.map((c) => c.speaker), ...names].filter(Boolean))];
  const prompt = people.length ? people.join(', ') : '';
  // ElevenLabs takes up to 10 hours in one file (better speaker tracking); the others get 10-minute pieces.
  const chunkSec = stt.provider === 'elevenlabs' ? 36_000 : 600;
  // The company's meeting languages, main one first. One language: always that one. Several: the service
  // listens for itself, but an answer outside the list (Indonesian heard as Spanish, say) is redone in the main one.
  const langs = (stt.languages?.length ? stt.languages : [stt.language || 'auto']).filter((l) => LANGUAGES[l]);
  const main = langs[0] ?? 'auto';
  const several = langs.length > 1;
  const DG_MULTI = ['en', 'es', 'fr', 'de', 'hi', 'pt', 'ja', 'nl'];
  const dgLang = several ? (langs.every((l) => DG_MULTI.includes(l)) ? 'multi' : main) : main;
  const heardNote = new Set();
  const checked = async (fn) => {
    const first = await fn(several ? 'auto' : main);
    if (!several || !first.heard || langs.includes(first.heard)) {
      if (first.heard) heardNote.add(first.heard);
      return first;
    }
    log(`${t.short} heard ${langName(first.heard)}, which isn't one of this company's languages; transcribing again in ${langName(main)}`);
    heardNote.add(main);
    return fn(main);
  };
  const { dir, files } = await audioChunks(file, chunkSec, stt.provider === 'sumopod' ? 'mp3' : 'ogg');
  try {
    const segs = [];
    // Parallelize independent chunk providers (Deepgram / SumoPod Gemini) up to 3x faster; keep Whisper sequential for rolling prompt context.
    if (stt.provider === 'deepgram' || stt.provider === 'sumopod') {
      const results = new Array(files.length);
      let nextIdx = 0;
      const workers = Array.from({ length: Math.min(3, files.length) }, async () => {
        while (nextIdx < files.length) {
          const i = nextIdx++;
          const part = files[i];
          log(`Transcribing part ${i + 1} of ${files.length} with ${t.short}`);
          const offset = i * chunkSec;
          const got = stt.provider === 'sumopod'
            ? (await geminiChunk(t, stt.apiKey, stt.model, part, { language: main, languages: langs, prompt, durationSec: await durationSec(part), log }))
                .map((s) => ({ ...s, dgSpeaker: s.voice ? `${i}:${s.voice}` : null }))
            : await deepgram(stt.apiKey, part, { language: dgLang, prompt });
          results[i] = got.map((s) => ({ ...s, start: s.start + offset, end: s.end + offset }));
        }
      });
      await Promise.all(workers);
      for (const batch of results) if (batch) segs.push(...batch);
    } else {
      let prevTail = '';
      for (const [i, part] of files.entries()) {
        log(`Transcribing part ${i + 1} of ${files.length} with ${t.short}`);
        const offset = i * chunkSec;
        const chunkPrompt = prevTail ? [prompt, prevTail].filter(Boolean).join('. ').slice(-400) : prompt;
        const got = stt.provider === 'elevenlabs'
          ? await checked((language) => elevenlabs(t, stt.apiKey, part, { language }))
          : await checked((language) => whisper(t, stt.apiKey, part, { language, prompt: chunkPrompt }));
        for (const s of got) segs.push({ ...s, start: s.start + offset, end: s.end + offset });
        if (got.length) prevTail = got.slice(-3).map((s) => s.text).filter(Boolean).join(' ').slice(-220);
      }
    }
    // Drop silence guesses and repeats.
    const clean = segs.filter((s, i) => s.text && !(s.noSpeech > 0.6 && s.logprob < -0.7) && !HALLUCINATION.test(s.text)
      && !(i > 1 && s.text === segs[i - 1].text && s.text === segs[i - 2].text));
    // Services that tell voices apart: give each voice the name the captions most often showed
    // while it spoke, over the whole meeting (steadier than guessing line by line).
    const voiceName = new Map();
    if (clean.some((s) => s.dgSpeaker != null) && caps.length) {
      const votes = new Map();
      for (const s of clean) {
        if (s.dgSpeaker == null) continue;
        const n = speakerAt(caps, Math.round(s.start * 1000), Math.round(s.end * 1000));
        if (!n) continue;
        const v = votes.get(s.dgSpeaker) || new Map();
        v.set(n, (v.get(n) || 0) + (s.end - s.start));
        votes.set(s.dgSpeaker, v);
      }
      for (const [voice, v] of votes) {
        const total = [...v.values()].reduce((a, b) => a + b, 0);
        const [name, sec] = [...v].sort((a, b) => b[1] - a[1])[0];
        if (sec / total >= 0.4) voiceName.set(voice, name);
      }
    }
    // Name each line, then join neighbours from the same person into one utterance.
    const out = [];
    for (const s of clean) {
      const startMs = Math.round(s.start * 1000), endMs = Math.round(s.end * 1000);
      const label = s.dgSpeaker == null ? null : typeof s.dgSpeaker === 'number' ? `Speaker ${s.dgSpeaker + 1}`
        : ((v) => (/^[A-Z0-9]$/i.test(v) ? `Speaker ${v.toUpperCase()}` : v))(String(s.dgSpeaker).split(':').slice(1).join(':'));
      const speaker = (s.dgSpeaker != null ? voiceName.get(s.dgSpeaker) : null) || speakerAt(caps, startMs, endMs) || label || out.at(-1)?.speaker || 'Unknown';
      const prev = out.at(-1);
      if (prev && prev.speaker === speaker && startMs - prev.endMs < 2500 && prev.text.length < 600) {
        prev.text += ` ${s.text}`;
        prev.endMs = endMs;
      } else out.push({ speaker, text: s.text, t_ms: startMs, endMs });
    }
    if (heardNote.size) log(`Language: ${[...heardNote].map(langName).join(' and ')}`);
    return out.map(({ speaker, text, t_ms }) => ({ speaker, text, t_ms }));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

// "Test" in Settings: send 3 seconds of a tone and check the service answers without an error.
export async function testTranscriber(stt) {
  if (!(await hasFfmpeg())) throw new Error('ffmpeg is not installed on this server');
  const t = TRANSCRIBERS[stt.provider];
  const dir = await mkdtemp(join(tmpdir(), 'mb-stt-test-'));
  try {
    const format = stt.provider === 'sumopod' ? 'mp3' : 'ogg';
    const file = join(dir, `test.${format}`);
    await run(FFMPEG, ['-hide_banner', '-v', 'error', '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-ac', '1', '-ar', '16000',
      ...(format === 'mp3' ? ['-c:a', 'libmp3lame', '-b:a', '32k'] : ['-c:a', 'libopus', '-b:a', '24k']), file]);
    const opts = { language: stt.language, prompt: '', durationSec: 3 };
    if (stt.provider === 'sumopod') await geminiChunk(t, stt.apiKey, stt.model, file, opts);
    else if (stt.provider === 'elevenlabs') await elevenlabs(t, stt.apiKey, file, opts);
    else if (stt.provider === 'deepgram') await deepgram(stt.apiKey, file, opts);
    else await whisper(t, stt.apiKey, file, opts);
    return `Connected: ${t.short}${stt.model ? ` (${stt.model})` : ''} accepted audio`;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
