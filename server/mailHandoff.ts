// Hand-off: mail for an address that has no mailbox here, but that another site lists as one of its public
// short-lived inboxes (elkiya.com/emails: addresses freelancers use for a day, as on buslink), goes to that
// site instead of being refused. No account is made, nothing is stored here.
//
// Settings: MAIL_HANDOFF_URL (e.g. https://elkiya.com/api/emails) and MAIL_HANDOFF_KEY (a shared secret), or the same
// as {"url", "key"} in mail-handoff.json in the data folder (read every minute, so no restart is needed). The list of
// addresses comes from `${url}/addresses` and is refreshed every minute; each email is POSTed to `${url}/inbound`.
// Without both settings nothing changes.
import type { ParsedMail } from 'mailparser';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const FILE = join(process.env.S2G_DATA ?? join(process.cwd(), 'data'), 'mail-handoff.json');
let URL_ = '';
let KEY = '';
function loadSettings() {
  let f: { url?: unknown; key?: unknown } = {};
  try {
    f = JSON.parse(readFileSync(FILE, 'utf8'));
  } catch {
    /* no file */
  }
  URL_ = String(process.env.MAIL_HANDOFF_URL || f.url || '').replace(/\/+$/, '');
  KEY = String(process.env.MAIL_HANDOFF_KEY || f.key || '');
}
const on = () => !!URL_ && !!KEY;
/** Files ride along up to this much in total; bigger ones are listed by name only. */
const MAX_FILES = 10 * 1024 * 1024;

let addresses = new Set<string>();

async function refresh() {
  loadSettings();
  if (!on()) return void (addresses = new Set());
  try {
    const r = await fetch(`${URL_}/addresses`, { headers: { authorization: `Bearer ${KEY}` }, signal: AbortSignal.timeout(5_000) });
    if (!r.ok) return;
    const j = (await r.json()) as { addresses?: unknown };
    if (Array.isArray(j.addresses)) addresses = new Set(j.addresses.filter((a): a is string => typeof a === 'string').map((a) => a.trim().toLowerCase()));
  } catch {
    /* keep the last list */
  }
}

/** Starts the minute-by-minute refresh of the settings and the list. */
export function start(log: (line: string) => void) {
  void refresh().then(() => on() && log(`[mail] hand-off to ${URL_}: ${addresses.size} address(es)`));
  setInterval(() => void refresh(), 60_000).unref();
}

/** Whether mail for this address (one with no mailbox here) is taken and passed on. */
export const accepts = (address: string) => on() && addresses.has(address.toLowerCase());

const person = (p?: { name?: string; address?: string }) => ({ name: p?.name ?? '', email: (p?.address ?? '').toLowerCase() });

/** Passes one email on. Throws when the other site doesn't take it, so the sender is asked to try again later. */
export async function deliver(to: string, parsed: ParsedMail) {
  let room = MAX_FILES;
  const attachments = parsed.attachments
    .filter((a) => a.contentDisposition !== 'inline' || !a.cid)
    .map((a) => {
      const keep = a.size <= room;
      if (keep) room -= a.size;
      return { name: a.filename ?? 'attachment', type: a.contentType ?? 'application/octet-stream', size: a.size, ...(keep ? { data: a.content.toString('base64') } : {}) };
    });
  // Pictures inside the email (cid:) become data: URLs so the page shows them without asking anyone.
  let html = parsed.html || '';
  for (const a of parsed.attachments) if (a.cid && html) html = html.split(`cid:${a.cid}`).join(`data:${a.contentType};base64,${a.content.toString('base64')}`);
  const from = Array.isArray(parsed.from?.value) ? parsed.from!.value[0] : undefined;
  const r = await fetch(`${URL_}/inbound`, {
    method: 'POST',
    headers: { authorization: `Bearer ${KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({ to: to.toLowerCase(), from: person(from), subject: parsed.subject ?? '', date: (parsed.date ?? new Date()).toISOString(), text: parsed.text ?? '', html, attachments }),
    signal: AbortSignal.timeout(20_000),
  });
  if (!r.ok) throw new Error(`hand-off refused (${r.status})`);
}
