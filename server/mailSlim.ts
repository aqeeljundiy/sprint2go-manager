// Mail at start-up without its heavy part. Most of a mailbox's weight is the HTML of newsletters and long emails
// (80% of /api/state for a real company), which nobody needs until they open one. The app's start-up download gets
// each thread with large HTML left out and the message marked `htmlLater`; Reader fetches a thread's HTML when it's
// opened (/api/mail/html). Drafts, mail waiting to go out and short HTML stay whole, so writing and Undo never wait.
// A thread the app saves back comes with `htmlLater` still on: restoreHtml puts the stored HTML back first, so a save
// (read, starred, moved) never loses it.

/** HTML up to this size rides along: replies and short notes open with no wait. */
const KEEP_UP_TO = 4096;

type Msg = { id?: string; html?: unknown; htmlLater?: boolean; delivery?: { state?: string } } & Record<string, unknown>;
type Thread = { location?: string; messages?: Msg[] } & Record<string, unknown>;

const heavy = (m: Msg) => typeof m?.html === 'string' && m.html.length > KEEP_UP_TO && m.delivery?.state !== 'held' && m.delivery?.state !== 'sending';

/** A thread as the start-up download sends it: large HTML left out, the message marked so the app asks for it. */
export function slimThread<T>(doc: T): T {
  const t = doc as unknown as Thread;
  if (!t || t.location === 'drafts' || !Array.isArray(t.messages) || !t.messages.some(heavy)) return doc;
  return { ...t, messages: t.messages.map((m) => (heavy(m) ? (({ html: _html, ...rest }) => ({ ...rest, htmlLater: true }))(m) : m)) } as unknown as T;
}

/** A thread the app sent back: every message still marked `htmlLater` gets its stored HTML again, mark removed. */
export function restoreHtml<T>(incoming: T, stored: unknown): T {
  const t = incoming as unknown as Thread;
  if (!t || !Array.isArray(t.messages) || !t.messages.some((m) => m?.htmlLater)) return incoming;
  const before = new Map(((stored as Thread | null)?.messages ?? []).map((m) => [m.id, m]));
  return {
    ...t,
    messages: t.messages.map((m) => {
      if (!m?.htmlLater) return m;
      const { htmlLater: _later, ...rest } = m;
      const html = before.get(m.id)?.html;
      return rest.html == null && typeof html === 'string' ? { ...rest, html } : rest;
    }),
  } as unknown as T;
}

/** One thread's left-out HTML, by message id (what Reader asks for when the thread opens). */
export function htmlOfThread(doc: unknown): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of (doc as Thread | null)?.messages ?? []) if (m?.id && typeof m.html === 'string') out[m.id] = m.html;
  return out;
}
