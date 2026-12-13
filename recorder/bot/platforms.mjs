// Platform-specific steps. Meet and Zoom change their UI often, so every step
// tries several selectors / labels and the bot logs what it did. When a join
// breaks, this file is where to look.

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Click the first visible button whose accessible name matches one of the patterns.
export async function clickButton(scope, patterns, { timeout = 0 } = {}) {
  const until = Date.now() + timeout;
  do {
    for (const name of patterns) {
      const loc = scope.getByRole('button', { name }).first();
      if (await loc.isVisible().catch(() => false)) {
        await loc.click({ timeout: 3000 }).catch(() => {});
        return true;
      }
    }
    if (timeout) await sleep(500);
  } while (Date.now() < until);
  return false;
}

// Meet's "More options" menu. Its toolbar slides away after a while with no mouse movement (on 10 Dec 2026 every
// step that needed the menu failed), so the mouse is moved over the bottom of the screen first to bring it back.
async function openMoreOptions(page) {
  for (let i = 0; i < 2; i++) {
    const vp = page.viewportSize() ?? (await page.evaluate(() => ({ width: innerWidth, height: innerHeight })).catch(() => ({ width: 1280, height: 720 })));
    await page.mouse.move(vp.width * (0.3 + Math.random() * 0.4), vp.height * 0.5, { steps: 4 }).catch(() => {});
    await page.mouse.move(vp.width / 2 + (Math.random() - 0.5) * 80, vp.height - 40, { steps: 6 }).catch(() => {});
    if (await clickButton(page, [/^More options$/i], { timeout: 3000 })) return true;
  }
  return false;
}

/** What Meet has open in front (its pop-ups), to say what blocked a step. */
async function frontDialogs(page) {
  const t = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"],[role="alertdialog"]')]
    .filter((d) => d.getBoundingClientRect().width > 0)
    .map((d) => d.innerText.replace(/\s+/g, ' ').trim()).filter(Boolean).join(' | ')).catch(() => '');
  return t.slice(0, 200);
}

// Google Meet rejects guests that type and click like a script (instant fill, no mouse
// movement). These move the mouse and type with human-ish timing.
const jitter = (a, b) => sleep(a + Math.random() * (b - a));
export async function humanClick(page, locator, timeout = 30000) {
  const box = await locator.boundingBox();
  if (!box) return locator.click({ timeout });
  const x = box.x + box.width * (0.3 + Math.random() * 0.4);
  const y = box.y + box.height * (0.35 + Math.random() * 0.3);
  await page.mouse.move(x - 80 - Math.random() * 120, y + 40 + Math.random() * 80, { steps: 8 });
  await jitter(120, 350);
  await page.mouse.move(x, y, { steps: 15 + Math.floor(Math.random() * 10) });
  await jitter(80, 250);
  await page.mouse.down();
  await jitter(40, 130);
  await page.mouse.up();
}
export async function humanType(page, text) {
  for (const ch of text) {
    await page.keyboard.type(ch);
    await jitter(70, 180);
  }
}

// Meet's device / permission / consent / guest-gate pop-ups. Several can stack, so keep clicking until none are left.
const MEET_DIALOGS = [
  /^Continue as guest/i,
  /^Continue without microphone and camera$/i,
  /^Use without microphone and camera$/i,
  /^Continue without mic and camera$/i,
  /^Continue without microphone$/i,
  /^Use without microphone$/i,
  /^Continue without mic$/i,
  /^Continue without camera$/i,
  /^Use without camera$/i,
  /^Got it$/i,
  /^Dismiss$/i,
  /^Reject all$/i,
  /^Accept all$/i,
  /^Not now$/i,
  /^Close$/i,
  /^OK$/i,
];
// "Continue as guest" starts Meet's check of the browser ("System info will be sent to confirm you're
// not a bot"), which takes several seconds on a busy server. Clicking it again restarts the check: on
// 4 Dec 2026 the bot clicked every 2 to 3 s for 80 s and never got through. So it's clicked once and
// given 20 s before another try.
const GUEST_WAIT_MS = 20000;
const guestClickedAt = new WeakMap();
export async function dismissMeetDialogs(page, log) {
  for (let i = 0; i < 5; i++) {
    let clicked = false;
    for (const name of MEET_DIALOGS) {
      const isGuest = String(name).includes('Continue as guest');
      if (isGuest && Date.now() - (guestClickedAt.get(page) || 0) < GUEST_WAIT_MS) continue;
      const b = page.getByRole('button', { name }).first();
      if (await b.isVisible().catch(() => false)) {
        if (isGuest) guestClickedAt.set(page, Date.now());
        const label = (await b.innerText().catch(() => '')) || String(name);
        await jitter(300, 700);
        // A button Meet shows but won't let us click (covered while someone presents) is skipped, not waited on.
        if (!(await humanClick(page, b, 5000).then(() => true, () => false))) continue;
        log?.(`Closed pop-up: ${label.trim()}`);
        clicked = true;
        await sleep(800);
        break;
      }
    }
    if (!clicked) return;
  }
}

async function bodyText(page) {
  const texts = await Promise.all(page.frames().map((f) => f.evaluate(() => document.body?.innerText || '').catch(() => '')));
  return texts.join('\n');
}

// ---------- Google Meet ----------
export const meet = {
  name: 'Google Meet',
  captionSelectors: [
    '[role="region"][aria-label*="aption" i]',
    '[jsname="dsyhDe"]',
    '.a4cQT',
  ],

  // Force English UI: the server's location (e.g. Germany) would otherwise localize every button.
  joinUrl(url) {
    const u = new URL(url);
    u.searchParams.set('hl', 'en');
    return u.toString();
  },

  async prejoin(page, botName, log) {
    await page.waitForLoadState('domcontentloaded');
    // The bot has no camera (and on servers only a virtual mic), so Meet pops up device
    // questions that cover the page and steal keyboard focus. Keep clearing them while waiting!
    await sleep(2000);
    await dismissMeetDialogs(page, log);

    const nameInput = page.locator('input[aria-label*="name" i], input[placeholder*="name" i], input[type="text"], input:not([type])').first();
    const joinBtn = page.getByRole('button', { name: /^(Ask to join|Join now|Join anyway|Switch here)( without .+)?$/i }).first();
    // Either the name box or join button shows up, or Meet tells us we can't join / must sign in.
    // Long enough for a slow page load plus two tries of the guest check (see GUEST_WAIT_MS).
    const until = Date.now() + 75000;
    while (!(await nameInput.isVisible().catch(() => false))) {
      await dismissMeetDialogs(page, log);
      const url = page.url();
      if (/accounts\.google\.com/i.test(url)) {
        throw new Error('Google Meet asked to sign in (this meeting does not allow anonymous guests)');
      }
      const st = await meet.state(page);
      if (st === 'denied') {
        // Also what Meet shows a guest it doesn't trust, so the bot knocks again (bot.mjs).
        throw Object.assign(new Error("Google Meet says \"You can't join this video call\" (wrong link, the meeting ended, or guests are blocked)"), { refused: true });
      }
      if (st === 'in_call') return;
      // Already signed in / instant join: skip straight past the name step.
      if (await joinBtn.isVisible().catch(() => false)) break;
      if (Date.now() > until) {
        const snippet = (await bodyText(page)).replace(/\s+/g, ' ').trim().slice(0, 180);
        throw new Error(`Google Meet join screen never appeared${snippet ? ` (${snippet})` : ''}`);
      }
      await sleep(1000);
    }
    // Type the name; if a pop-up interrupted it, clear the pop-up and try again.
    for (let attempt = 0; attempt < 3 && (await nameInput.isVisible().catch(() => false)); attempt++) {
      await dismissMeetDialogs(page, log);
      await jitter(600, 1400);
      await humanClick(page, nameInput);
      await jitter(300, 800);
      await page.keyboard.press(process.platform === 'darwin' ? 'Meta+A' : 'Control+A');
      await page.keyboard.press('Backspace');
      await humanType(page, botName);
      await jitter(400, 900);
      if ((await nameInput.inputValue().catch(() => '')) === botName) { log(`Entered name "${botName}"`); break; }
      log('Name did not stick (a pop-up got in the way), retrying');
    }
    await dismissMeetDialogs(page, log);
    // Mic and camera off before joining (on servers the bot has a virtual mic, which would otherwise be live).
    for (const name of [/^Turn off microphone/i, /^Turn off camera/i]) {
      const b = page.getByRole('button', { name }).first();
      if (await b.isVisible().catch(() => false)) { await humanClick(page, b); await jitter(300, 700); log(`${String(name).includes('micro') ? 'Microphone' : 'Camera'} off`); }
    }
    await jitter(1000, 2200);
    // Wording varies with the devices: "Ask to join without camera", "Join now without microphone"...
    const join = page.getByRole('button', { name: /^(Ask to join|Join now|Join anyway|Switch here)( without .+)?$/i }).first();
    await join.waitFor({ timeout: 15000 }).catch(() => { throw new Error('Could not find the "Ask to join" button'); });
    await humanClick(page, join);
    log('Asked to join');
  },

  async state(page) {
    const t = await bodyText(page);
    // In the call = in-call controls exist. Query the DOM directly: while Meet shows a dialog
    // ("Others may see your video differently… Got it") it hides everything else from the
    // accessibility tree, so role-based lookups miss the toolbar. The waiting room has
    // "Leave call" too, and since late 2026 a captions control as well, so the waiting text is
    // checked first: otherwise the bot "records" the waiting room.
    if (/Asking to be let in|Please wait until a meeting host|someone in the meeting lets you in|You.ll join the call when/i.test(t)) return 'waiting';
    const inCall = await page.evaluate(() => {
      const has = (sel) => Boolean(document.querySelector(sel));
      return has('[aria-label^="Leave call" i]')
        && (has('[aria-label*="Chat with everyone" i]') || has('[aria-label^="Send a reaction" i]') || has('[aria-label*="captions" i]'));
    }).catch(() => false);
    if (inCall) return 'in_call';
    // Google drops a request nobody answers after about 10 minutes: the bot asks again (bot.mjs).
    if (/No one responded to your request/i.test(t)) return 'expired';
    if (/denied your request|can't join this call|You can.t join this video call|meeting code has expired|Check your meeting code|must sign in to a Google Account/i.test(t)) return 'denied';
    if (/You left the meeting|been removed from the meeting|call has ended|The meeting has ended|Return to home screen/i.test(t)) return 'ended';
    if (/Asking to be let in|Please wait until a meeting host|someone in the meeting lets you in|You.ll join the call when/i.test(t)) return 'waiting';
    return 'unknown';
  },

  // Mute again if the mic is on (some layouts unmute on join). Called every few seconds.
  async ensureMuted(page, log) {
    // DOM lookup (not role-based), so a covering dialog can't hide the mic button from us.
    const muted = await page.evaluate(() => {
      const b = document.querySelector('button[aria-label^="Turn off microphone" i], [role=button][aria-label^="Turn off microphone" i]');
      if (!b) return false;
      b.click();
      return true;
    }).catch(() => false);
    if (muted) log?.('Muted the microphone');
  },

  dismissDialogs: (page, log) => dismissMeetDialogs(page, log),

  // Spotlight layout: Meet then sends only the main speaker / screen share in high quality
  // instead of every tile, so there is far less video to decode (less CPU, sharper result).
  async spotlight(page, log) {
    try {
      if (!(await openMoreOptions(page))) throw new Error('no menu');
      // "Change layout" was renamed "Adjust view" (it failed on 7 Dec 2026 and Chrome drew all six videos).
      const item = page.getByRole('menuitem', { name: /Change layout|Adjust view/i }).first();
      await item.waitFor({ timeout: 3000 });
      await item.click();
      const spot = page.getByRole('radio', { name: /Spotlight/i }).first();
      await spot.waitFor({ timeout: 3000 });
      await spot.check({ force: true }).catch(() => spot.click());
      log?.('Layout set to Spotlight');
      await page.keyboard.press('Escape');
      await clickButton(page, [/^Close$/i]);
      return true;
    } catch {
      await page.keyboard.press('Escape').catch(() => {});
      log?.('Could not switch to Spotlight layout (kept the default)');
      return false;
    }
  },

  // The recording shows the people only: Meet's own top bar and controls are made see-through and its captions are
  // taken out of the picture (still in the page, so they're read for speaker names). Run again every few seconds,
  // because Meet redraws them. The buttons still work for the bot (Playwright clicks see-through ones).
  async cleanView(page, botName = '') {
    await page.evaluate((botName) => {
      const W = innerWidth;
      const H = innerHeight;
      const hide = (el) => {
        if (!el || el.dataset.s2gHidden) return;
        el.dataset.s2gHidden = '1';
        el.style.setProperty('opacity', '0', 'important');
      };
      // The full-width bar along the top or bottom edge that holds this element.
      const barOf = (from, edge) => {
        for (let el = from; el && el !== document.body; el = el.parentElement) {
          const r = el.getBoundingClientRect();
          if (r.width >= W * 0.85 && r.height <= H * 0.3 && (edge === 'bottom' ? r.bottom >= H - 8 : r.top <= 8)) return el;
        }
        return null;
      };
      const leave = document.querySelector('button[aria-label*="Leave call" i]');
      if (leave) hide(barOf(leave, 'bottom'));
      const code = (location.pathname.match(/[a-z]{3}-[a-z]{4}-[a-z]{3}/) || [])[0];
      const top = [...document.querySelectorAll('button[aria-label*="Meeting details" i], button[aria-label*="meeting info" i]')][0]
        ?? (code ? [...document.querySelectorAll('div,span')].find((e) => e.childElementCount === 0 && e.textContent.trim() === code) : null);
      if (top) hide(barOf(top, 'top'));
      // Anything else small pinned to the bottom corners (the Gemini and chat buttons in some layouts).
      for (const b of document.querySelectorAll('button')) {
        const r = b.getBoundingClientRect();
        if (r.width && r.bottom >= H - 8 && r.height < 90 && (r.left < 120 || r.right > W - 220)) hide(b.parentElement);
      }
      // The bot's own tile (it has no camera, so it's only a name on a colour): see-through wherever Meet puts it.
      const selfMarks = [...document.querySelectorAll('[data-self-name]')];
      if (botName) for (const e of document.querySelectorAll('[data-participant-id] *')) if (e.childElementCount === 0 && e.textContent.trim() === botName) selfMarks.push(e);
      for (const mark of selfMarks) hide(mark.closest('[data-participant-id]') || mark.closest('[data-requested-participant-id]'));
      const cap = document.querySelector('[role="region"][aria-label*="aption" i]') || document.querySelector('[jsname="dsyhDe"]');
      if (cap && !cap.dataset.s2gHidden) {
        cap.dataset.s2gHidden = '1';
        for (const [k, v] of [['position', 'fixed'], ['left', '0'], ['top', '0'], ['width', '900px'], ['opacity', '0'], ['pointer-events', 'none'], ['z-index', '-1']]) cap.style.setProperty(k, v, 'important');
      }
    }, botName).catch(() => {});
  },

  // Meet's own way to take yourself out of the grid, so the others get the room: the bot tile's menu, "Minimize" or
  // "Hide yourself". cleanView hides whatever is left of it either way.
  async hideSelf(page, botName, log) {
    try {
      const tile = page.locator('[data-participant-id]').filter({ has: page.locator('[data-self-name]') }).first();
      await tile.hover({ timeout: 3000 });
      const more = tile.getByRole('button', { name: /More options/i }).first();
      await more.click({ timeout: 3000 });
      const item = page.getByRole('menuitem', { name: /Hide yourself|Minimi[sz]e|Remove from main view/i }).first();
      await item.click({ timeout: 3000 });
      log?.('Took the bot’s own tile out of the grid');
    } catch {
      await page.keyboard.press('Escape').catch(() => {});
      log?.('Could not take the bot’s own tile out of the grid (it stays hidden in the picture)');
    }
  },

  // How much video Meet sends the bot. Decoding everyone's video is most of the bot's work (about 1.5 to 2 cores with
  // six cameras on 7 Dec 2026), so: none at all when only sound is kept, one low-resolution video when video is kept.
  // Meet: More options, Settings, Video, "Receive resolution".
  async receive(page, mode, log) {
    const wanted = mode === 'audio' ? [/^Audio only/i] : [/360p\)?,? one video at a time/i, /one video at a time/i, /Standard definition/i, /360p/i];
    try {
      if (!(await openMoreOptions(page))) throw new Error('no menu');
      const item = page.getByRole('menuitem', { name: /Settings$/i }).first();
      await item.waitFor({ timeout: 3000 });
      await item.click();
      const tab = page.getByRole('tab', { name: /^Video/i }).first();
      await tab.waitFor({ timeout: 4000 });
      await tab.click();
      const box = page.getByRole('combobox', { name: /Receive resolution|Maximum receive/i }).first();
      await box.waitFor({ timeout: 4000 });
      await box.click();
      let picked = '';
      for (const name of wanted) {
        const opt = page.getByRole('option', { name }).first();
        if (await opt.count()) {
          picked = (await opt.innerText().catch(() => '')).trim();
          await opt.click({ timeout: 3000 });
          break;
        }
      }
      await page.keyboard.press('Escape').catch(() => {});
      await clickButton(page, [/^Close dialog$/i, /^Close$/i]);
      log(picked ? `Takes in less video: ${picked.replace(/\s+/g, ' ')}` : 'Could not find a lower receive setting (kept Meet’s default)');
      return true;
    } catch {
      await page.keyboard.press('Escape').catch(() => {});
      log('Could not lower the video Meet sends the bot (kept the default)');
      return false;
    }
  },

  // Returns the steps that didn't work, for retrySetup.
  async afterJoin(page, log, { captionLanguage, botName = '', video = true } = {}) {
    const failed = [];
    await this.ensureMuted(page, log);
    await dismissMeetDialogs(page, log);
    if (!(await this.receive(page, video ? 'low' : 'audio', log))) failed.push('receive');
    // Only sound: nothing on screen is recorded, so the layout and the tiles don't matter.
    if (video && !(await this.spotlight(page, log))) failed.push('spotlight');
    // Captions on: the toolbar button, else the "c" keyboard shortcut.
    const on = await clickButton(page, [/Turn on captions/i], { timeout: 8000 });
    if (!on) await page.keyboard.press('c');
    log(on ? 'Captions turned on' : 'Captions toggled with keyboard shortcut');
    if (captionLanguage && !(await this.captionLanguage(page, captionLanguage, log))) failed.push('captionLanguage');
    if (video) {
      await this.hideSelf(page, botName, log);
      await this.cleanView(page, botName);
    }
    if (failed.length) {
      const front = await frontDialogs(page);
      if (front) log(`Meet had this open: ${front}`);
    }
    return failed;
  },

  // Tries the steps that failed after joining again, quietly; says when one works. Returns those still failing.
  async retrySetup(page, failed, { captionLanguage, video = true } = {}, log) {
    const quiet = () => {};
    const still = [];
    for (const step of failed) {
      await dismissMeetDialogs(page);
      const ok = step === 'receive' ? await this.receive(page, video ? 'low' : 'audio', (m) => m.startsWith('Takes in less') && log(`${m} (on a later try)`))
        : step === 'spotlight' ? await this.spotlight(page, quiet)
        : step === 'captionLanguage' && captionLanguage ? await this.captionLanguage(page, captionLanguage, quiet)
        : true;
      if (ok && step === 'spotlight') log('Layout set to Spotlight (on a later try)');
      if (ok && step === 'captionLanguage') log(`Captions set to ${captionLanguage.name} (on a later try)`);
      if (!ok) still.push(step);
    }
    return still;
  },

  // Meet captions in English unless told otherwise: More options → Settings → Captions → Meeting language.
  async captionLanguage(page, { name, pattern }, log) {
    try {
      if (!(await openMoreOptions(page))) throw new Error('no menu');
      const item = page.getByRole('menuitem', { name: /Settings$/i }).first();
      await item.waitFor({ timeout: 3000 });
      await item.click();
      const tab = page.getByRole('tab', { name: /Captions/i }).first();
      await tab.waitFor({ timeout: 4000 });
      await tab.click();
      const box = page.getByRole('combobox', { name: /Meeting language|Language of the meeting|Language/i }).first();
      await box.waitFor({ timeout: 4000 });
      if (pattern.test((await box.innerText().catch(() => '')).trim())) { log(`Captions already in ${name}`); }
      else {
        await box.click();
        const opt = page.getByRole('option', { name: pattern }).first();
        await opt.waitFor({ timeout: 4000 });
        await opt.click();
        log(`Captions set to ${name}`);
      }
      await page.keyboard.press('Escape');
      await clickButton(page, [/^Close dialog$/i, /^Close$/i]);
      return true;
    } catch {
      await page.keyboard.press('Escape').catch(() => {});
      log(`Could not set the caption language to ${name} (captions stay in Meet's default)`);
      return false;
    }
  },

  async announce(page, message, log) {
    try {
      await clickButton(page, [/Chat with everyone/i, /^Chat$/i], { timeout: 5000 });
      const box = page.locator('textarea[aria-label*="message" i], textarea').first();
      await box.waitFor({ timeout: 5000 });
      await box.fill(message);
      await box.press('Enter');
      await clickButton(page, [/Chat with everyone/i, /Close/i]);
      log('Posted recording notice in chat');
    } catch {
      log('Could not post the recording notice in chat');
    }
  },

  // People in the call, including the bot. Several signals, because Meet's markup shifts:
  // distinct participant tiles, the number on the people button, and the "only one here" notice.
  async participants(page) {
    return page.evaluate(() => {
      const text = document.body?.innerText || '';
      if (/You.re the only one here|No one else is here/i.test(text)) return 1;
      const ids = new Set([...document.querySelectorAll('[data-participant-id]')].map((e) => e.getAttribute('data-participant-id')).filter(Boolean));
      let counter = 0;
      for (const el of document.querySelectorAll('[aria-label*="everyone" i], [aria-label*="participant" i], [aria-label^="People" i]')) {
        const n = Number(((el.getAttribute('aria-label') || '') + ' ' + (el.textContent || '')).match(/\b(\d{1,3})\b/)?.[1]);
        if (n > counter) counter = n;
      }
      // Tiles only prove others are present: in Spotlight layout Meet draws a single tile even in a
      // full meeting, so a low tile count must never be read as "alone". Unknown = stay.
      if (counter > 0) return counter;
      if (ids.size > 1) return ids.size;
      return null;
    }).catch(() => null);
  },

  async leave(page) {
    await clickButton(page, [/Leave call/i]);
  },
};

// ---------- Zoom (web client, no SDK) ----------
export const zoom = {
  name: 'Zoom',
  captionSelectors: [
    '#live-transcription-subtitle',
    '.live-transcription-subtitle__box',
    '[class*="live-transcription-subtitle"]',
    '[class*="caption-container" i]',
    '[aria-label*="caption" i][role="log"]',
  ],

  // zoom.us/j/123?pwd=x  ->  app.zoom.us/wc/123/join?pwd=x  (skips "open the app" page)
  joinUrl(url) {
    const u = new URL(url);
    const id = u.pathname.match(/\/(?:j|s|wc(?:\/join)?|my)\/([^/?#]+)/)?.[1];
    if (!id) return url;
    const out = new URL(`https://app.zoom.us/wc/${id}/join`);
    const pwd = u.searchParams.get('pwd');
    if (pwd) out.searchParams.set('pwd', pwd);
    out.searchParams.set('lang', 'en-US');
    return out.toString();
  },

  async prejoin(page, botName, log) {
    await page.waitForLoadState('domcontentloaded');
    await clickButton(page, [/Reject All/i, /Accept Cookies/i], { timeout: 4000 });
    // Older layout still shows a "Join from your browser" link.
    const browserLink = page.getByRole('link', { name: /Join from (your|Your) browser/i });
    if (await browserLink.isVisible().catch(() => false)) await browserLink.click();

    const frame = await zoomFrame(page);
    const nameInput = frame.locator('#input-for-name, input[placeholder*="name" i], input[aria-label*="name" i]').first();
    // Long enough for a slow page load plus two tries of the guest check (see GUEST_WAIT_MS).
    const until = Date.now() + 75000;
    while (!(await nameInput.isVisible().catch(() => false))) {
      const t = await bodyText(page);
      const bad = t.match(/This meeting link is invalid[^\n]*|Invalid meeting ID[^\n]*|meeting ID is not valid[^\n]*|Passcode wrong[^\n]*/i);
      if (bad) throw new Error(`Zoom says: ${bad[0].trim()}`);
      if (Date.now() > until) throw new Error('Zoom join screen never appeared');
      await sleep(1000);
    }
    await nameInput.fill(botName);
    log(`Entered name "${botName}"`);

    // Zoom's preview puts mic/camera toggles here when it has permission.
    await clickButton(frame, [/^Mute$/i, /Stop Video/i]);

    if (!(await clickButton(frame, [/^Join$/i], { timeout: 10000 }))) throw new Error('Could not find the Zoom "Join" button');
    log('Clicked Join');
    // Terms / recording-consent dialogs Zoom shows to guests.
    await clickButton(frame, [/^I Agree$/i, /^Agree$/i, /^Got it$/i, /^Continue$/i], { timeout: 5000 });
  },

  async state(page) {
    const t = await bodyText(page);
    // Zoom's own bot check (1 Dec 2026): the join screen stays up with this line, and the host is never
    // asked. Without this the bot sat there for the whole admit time and blamed the host.
    if (/Automated bots aren.t allowed to join/i.test(t)) return 'bot_blocked';
    if (/meeting has been ended|This meeting has ended|been removed|host has ended/i.test(t)) return 'ended';
    if (/Passcode wrong|Invalid meeting ID|meeting link is invalid|meeting ID is not valid|not allowed to join|Unable to join/i.test(t)) return 'denied';
    if (/waiting room|host will let you in soon|Please wait, the meeting host|meeting has not started|Waiting for the host/i.test(t)) return 'waiting';
    const frame = await zoomFrame(page);
    if (await frame.getByRole('button', { name: /^Leave$/i }).first().isVisible().catch(() => false)) return 'in_call';
    return 'unknown';
  },

  async afterJoin(page, log) {
    const frame = await zoomFrame(page);
    // Meeting audio has to be joined or nothing is heard (and nothing is recorded).
    if (await clickButton(frame, [/Join Audio by Computer/i, /Join with Computer Audio/i, /^Join Audio$/i], { timeout: 10000 })) log('Joined computer audio');
    await clickButton(frame, [/^Mute$/i]);
    // Captions: the CC button (host must allow captions in the meeting).
    let on = await clickButton(frame, [/^Show Captions$/i, /^Captions$/i, /^CC$/i, /closed caption/i], { timeout: 6000 });
    if (on) await clickButton(frame, [/Show Captions/i, /^Show subtitle$/i], { timeout: 3000 });
    if (!on) {
      // CC often hides under "More".
      if (await clickButton(frame, [/^More$/i, /More meeting control/i])) {
        on = await clickButton(frame, [/Captions/i, /Show Captions/i], { timeout: 3000 });
      }
    }
    log(on ? 'Captions turned on' : 'Captions button not found (host may have captions disabled)');
  },

  async announce(page, message, log) {
    try {
      const frame = await zoomFrame(page);
      if (!(await clickButton(frame, [/^Chat$/i, /open the chat panel/i], { timeout: 4000 }))) throw new Error();
      const box = frame.locator('[contenteditable="true"], textarea').last();
      await box.waitFor({ timeout: 5000 });
      await box.click();
      await page.keyboard.type(message);
      await page.keyboard.press('Enter');
      await clickButton(frame, [/^Chat$/i, /close/i]);
      log('Posted recording notice in chat');
    } catch {
      log('Could not post the recording notice in chat');
    }
  },

  async participants(page) {
    const frame = await zoomFrame(page);
    const label = await frame.locator('[aria-label*="participant" i]').first().innerText().catch(() => '');
    const n = label.match(/(\d+)/);
    return n ? Number(n[1]) : null;
  },

  async leave(page) {
    const frame = await zoomFrame(page);
    await clickButton(frame, [/^Leave$/i]);
    await clickButton(frame, [/^Leave Meeting$/i], { timeout: 3000 });
  },
};

// The older Zoom web client lives in an iframe; the newer one is top-level.
async function zoomFrame(page) {
  const iframe = page.frames().find((f) => /\/wc\/|webclient/i.test(f.url()) && f !== page.mainFrame());
  return iframe || page;
}

export const platforms = { meet, zoom };
