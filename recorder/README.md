# sprint2go meeting recorder

A bot that joins Google Meet or Zoom as a guest, records the meeting's audio, and reports back to sprint2go: status, live captions, and at the end the transcript. sprint2go writes the notes with the company's own "Meeting notes" AI.

Based on the open-source meeting app's bot (page.mjs, platforms.mjs and transcribe.mjs are copied from it).

- **Audio** by default. When a company keeps video (Beta), the bot also records cameras and screen shares; the audio is still saved as its own file, and that file is what gets transcribed.
- **Languages**: sprint2go sends the company's meeting languages, main one first. One language is always used as is. With several, the speech service listens for itself, and an answer outside the list is redone in the main language. Mixed languages go to Gemini (SumoPod) when the company has that key. Meet's live captions are switched to the main language.
- **Transcribe again**: the audio and the live captions are kept, so a meeting can be transcribed again in another language later.

## Run it

- Locally: `npm install`, put `RECORDER_SECRET=...` in `recorder/.env`, then `npm start` (port 4360). It uses your installed Google Chrome. Install ffmpeg for seekable files and transcription from the audio; without ffmpeg the live captions are the transcript.
- On a server: build the Dockerfile here. It brings Chrome, a virtual screen, a virtual sound card and ffmpeg. Keep `/app/data` on a volume (the recordings live there).

sprint2go needs the same secret, and where to find the recorder:

```
RECORDER_URL=http://localhost:4360
RECORDER_SECRET=the same long random string
PUBLIC_URL=https://your-sprint2go-address   # where the recorder can reach sprint2go
```

## Settings

| Variable | Default | What it does |
| --- | --- | --- |
| `PORT` | 4360 | Port to listen on |
| `REC_DIR` | `./data/recordings` | Where the audio is kept |
| `MAX_BOTS` | 4 | Meetings at the same time |
| `ADMIT_TIMEOUT_MIN` | 30 | Give up if nobody lets the bot in |
| `ASK_AGAIN_MIN` | 9.5 | Ask Google Meet again when nobody has answered (Meet drops a request after about 10 minutes) |
| `KEEP_PLACE_MIN` | 10 | After this long waiting, a bot gives its place to a meeting that needs one |
| `ALONE_TIMEOUT_MIN` | 1 | Leave this long after everyone else has gone |
| `MAX_MEETING_MIN` | 180 | Longest meeting it records |
| `BOT_TZ` | `Europe/Berlin` | The bot browser's timezone (servers only). Meet refuses a guest whose clock is in UTC |
| `BOT_PROXY_URL` | none | A second way out for the bot's browser. The bot always knocks directly first; when the meeting turns it away before the host is asked, the next try goes through this proxy. Never the first route: through a VPN exit Meet refused 2 of 3 knocks (1 Dec 2026) |
| `JOIN_TRIES` | 3 | How many times the bot knocks when Meet or Zoom turns it away before the host is asked (a fresh browser each time). A host's own "no" is never retried |
| `BOT_TAB_AUDIO` | on | The live recording is the tab's own sound. `0` makes it a Web Audio mix of the call streams instead (silent when Meet's streams are silent) |

Asking to join: Google Meet scores a guest's browser and answers a low score with "You can't join this video call" (the host never sees a request). On a server the bot therefore starts Chrome with a fake camera (kept off), a silent fake microphone and a real timezone. Without them every knock was refused; with them every knock reached the waiting room (same server, same meeting, runs interleaved).

Video is recorded at 854x480 and a steady 12 frames a second: when the server stalls, the frame before is shown again rather than the video skipping, and the log says how many frames that was. The 480p file is ready seconds after the meeting (the picture is only copied), 360p follows. Meet keeps its own layout (everyone side by side, a screen share large), takes in everyone's video at 360p, and the bot's menus and Meet's pop-ups are see-through so they stay out of the picture. The bot counts who is left from the people tiles and leaves a minute after the last one goes.

The kept sound is put together after the meeting from the call's own sound packets (`packets.mjs`), so a busy server leaves no holes in it. The live recording stays as the check and the backup: the log says which one was kept and why. `KEEP_PACKETS=1` keeps the packets file to look into a bad one. Tests: `node --test recorder/packets.test.mjs`.

On a server the container needs realtime priority for clean sound: ulimits `rtprio=99` and `nice=40` (Dokploy: the application's swarm ulimits). Chrome then runs its audio thread at realtime priority by itself.

Transcription uses the company's speech key from sprint2go (Groq, Deepgram, SumoPod Gemini or OpenAI). With none, the transcript comes from the meeting's live captions.
