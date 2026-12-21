// The HTML of emails left out of the start-up download (server/mailSlim.ts: large HTML comes marked `htmlLater`).
// One request per thread when it's opened, kept for the session; nothing here goes into the store, so a save never
// carries it (the server puts the stored HTML back on its own).
import { useEffect, useState } from 'react';
import type { Message } from '../../types';

const asked = new Map<string, Promise<Record<string, string>>>();
const got = new Map<string, Record<string, string>>();

function threadHtml(threadId: string): Promise<Record<string, string>> {
  let p = asked.get(threadId);
  if (!p) {
    p = fetch(`/api/mail/html?thread=${encodeURIComponent(threadId)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status)))))
      .then((d: { html?: Record<string, string> }) => {
        const html = d.html ?? {};
        got.set(threadId, html);
        return html;
      });
    p.catch(() => asked.delete(threadId)); // tried again next time it opens
    asked.set(threadId, p);
  }
  return p;
}

/** A message's HTML, fetched if it was left out; undefined when it has none or it couldn't be fetched. */
export async function htmlOf(threadId: string, m: Message): Promise<string | undefined> {
  if (m.html != null || !m.htmlLater) return m.html;
  return threadHtml(threadId).then(
    (h) => h[m.id],
    () => undefined,
  );
}

/** For the reader: the HTML and whether it's still on its way (`failed`: show the plain words instead). */
export function useMessageHtml(threadId: string | undefined, m: Message): { html?: string; waiting: boolean } {
  const later = !!threadId && m.html == null && !!m.htmlLater;
  const ready = later ? got.get(threadId!)?.[m.id] : undefined;
  const [state, setState] = useState<{ key: string; html?: string; done: boolean }>({ key: '', done: false });
  const key = later ? `${threadId}:${m.id}` : '';
  useEffect(() => {
    if (!later || ready !== undefined) return;
    let live = true;
    void threadHtml(threadId!).then(
      (h) => live && setState({ key, html: h[m.id], done: true }),
      () => live && setState({ key, done: true }),
    );
    return () => {
      live = false;
    };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!later) return { html: m.html, waiting: false };
  if (ready !== undefined) return { html: ready, waiting: false };
  const mine = state.key === key ? state : { done: false };
  return { html: 'html' in mine ? mine.html : undefined, waiting: !mine.done };
}
