// Settings, AI: the company's own ChatGPT subscription, signed in with ChatGPT's device code (no API key). It runs the
// company's AI before its keys; an AI subscription the Sprint2go owner assigns in /admin still comes first.
import { useEffect, useRef, useState } from 'react';
import { Check, Copy, ExternalLink, Loader2 } from 'lucide-react';
import { server } from '../../sync';
import { SmoothHeight } from '../ui/Smooth';
import { t } from '../../i18n';
import { fmtDay } from '../../i18n/format';

interface Account {
  email: string | null;
  plan: string | null;
  state: 'ok' | 'limit' | 'resting' | 'signed-out';
  addedAt: string;
  lastUsedAt: string | null;
  lastError: string | null;
  usage: { windows: { id: string; label: string; used: number; resets: string | null }[] } | null;
  calls: number;
}
interface View {
  tool: boolean;
  account: Account | null;
}
interface Login {
  id: string;
  state: 'running' | 'done' | 'failed' | 'cancelled';
  url: string | null;
  code: string | null;
  error: string | null;
}

const api = async <T,>(wsId: string, path: string, method: 'GET' | 'POST' = 'GET', data?: unknown): Promise<T> => {
  const r = await fetch(`/api/ai/chatgpt${path}?ws=${encodeURIComponent(wsId)}`, { method, headers: { 'content-type': 'application/json' }, body: method === 'POST' ? JSON.stringify(data ?? {}) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error ? t(d.error) : t('Could not reach the server.'));
  return d as T;
};
// DEMO ONLY: no server, so the sign-in is played out with a made-up code.
const DEMO_CODE = 'ABCD-12345';

/** "Plus", "Pro", "Team": ChatGPT sends its plan in lower case. */
const planName = (p: string | null) => (p ? p.charAt(0).toUpperCase() + p.slice(1) : null);
const windowName = (label: string) => (label === 'Week' ? t('This week') : t('Last 5 hours'));

export function AIChatGPT({ wsId, canManage, toast }: { wsId: string; canManage: boolean; toast: (text: string) => void }) {
  const [view, setView] = useState<View | null>(server.on ? null : { tool: true, account: null });
  const [login, setLogin] = useState<Login | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const on = useRef(true);

  useEffect(() => {
    on.current = true;
    if (server.on) void api<View>(wsId, '').then((v) => on.current && setView(v), () => {});
    return () => {
      on.current = false;
    };
  }, [wsId]);

  // ChatGPT finishes by itself once the code is typed in on its page: ask every 2 seconds.
  useEffect(() => {
    if (!login || login.state !== 'running') return;
    if (!server.on) {
      const timer = setTimeout(() => (setLogin({ ...login, state: 'done' }), setView({ tool: true, account: { email: 'you@example.com', plan: 'plus', state: 'ok', addedAt: new Date().toISOString(), lastUsedAt: null, lastError: null, usage: null, calls: 0 } })), 6000);
      return () => clearTimeout(timer);
    }
    const timer = setInterval(
      () =>
        void api<Login & Partial<View>>(wsId, `/login/${login.id}`).then((l) => {
          if (!on.current) return;
          setLogin(l);
          if (l.state === 'done' && 'account' in l) setView({ tool: l.tool ?? true, account: l.account ?? null });
        }, () => {}),
      2000,
    );
    return () => clearInterval(timer);
  }, [login, wsId]);
  useEffect(() => {
    if (login?.state === 'done') (toast(t('ChatGPT connected')), setLogin(null));
  }, [login?.state]); // eslint-disable-line react-hooks/exhaustive-deps
  // Leaving the page stops a sign-in that's still waiting.
  const live = useRef<Login | null>(null);
  live.current = login;
  useEffect(() => () => void (server.on && live.current?.state === 'running' && api(wsId, `/login/${live.current.id}/cancel`, 'POST').catch(() => {})), [wsId]);

  const start = () => {
    setErr(null);
    setLogin(null);
    setBusy(true);
    if (!server.on) return (setLogin({ id: 'login-demo', state: 'running', url: 'https://auth.openai.com/codex/device', code: DEMO_CODE, error: null }), setBusy(false));
    void api<Login>(wsId, '/login', 'POST')
      .then((l) => (l.state === 'failed' ? setErr(l.error ? t('The sign-in didn’t start: {why}', { why: l.error }) : t('The sign-in didn’t start. Try again.')) : setLogin(l)), (e: Error) => setErr(e.message))
      .finally(() => setBusy(false));
  };
  const cancel = () => {
    if (login && server.on) void api(wsId, `/login/${login.id}/cancel`, 'POST').catch(() => {});
    setLogin(null);
  };
  const disconnect = () => {
    if (!server.on) return (setView({ tool: true, account: null }), toast(t('ChatGPT disconnected')));
    setBusy(true);
    void api<View>(wsId, '/remove', 'POST')
      .then((v) => (setView(v), toast(t('ChatGPT disconnected'))), (e: Error) => setErr(e.message))
      .finally(() => setBusy(false));
  };
  const copy = (text: string) => {
    void navigator.clipboard?.writeText(text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const a = view?.account;
  const failed = login && (login.state === 'failed' || login.state === 'cancelled');
  return (
    <div className="set-block gpt-block">
      <h3>{t('Your ChatGPT subscription')}</h3>
      <SmoothHeight>
        {!view ? (
          <p className="muted small">{t('Loading…')}</p>
        ) : login && !failed ? (
          <div className="gpt-signin">
            <ol className="gpt-steps">
              <li>
                <span>{t('Open ChatGPT’s device page and sign in with your ChatGPT account.')}</span>
                {login.url && (
                  <a className="ghost-btn sm" href={login.url} target="_blank" rel="noreferrer">
                    <ExternalLink size={14} /> {t('Open the device page')}
                  </a>
                )}
              </li>
              <li>
                <span>{t('Type in this code:')}</span>
                {login.code ? (
                  <span className="gpt-code">
                    <code>{login.code}</code>
                    <button type="button" className="icon-btn sm" title={t('Copy')} aria-label={t('Copy')} onClick={() => copy(login.code!)}>
                      {copied ? <Check size={14} /> : <Copy size={14} />}
                    </button>
                  </span>
                ) : (
                  <span className="muted small">{t('The code shows here in a moment.')}</span>
                )}
              </li>
            </ol>
            <div className="gpt-wait">
              <span className="muted small">
                <span className="gpt-dot" aria-hidden /> {t('Waiting for you to finish on ChatGPT’s page…')}
              </span>
              <button type="button" className="ghost-btn sm" onClick={cancel}>
                {t('Cancel')}
              </button>
            </div>
          </div>
        ) : a ? (
          <div className="gpt-acct">
            <div className="set-row gpt-row">
              <span className="gpt-who">
                <strong>{a.email ?? 'ChatGPT'}</strong>
                <small className="muted">
                  {[planName(a.plan) && t('{plan} plan', { plan: planName(a.plan)! }), t('connected {date}', { date: fmtDay(a.addedAt) })].filter(Boolean).join(' · ')}
                </small>
              </span>
              <span className={`gpt-state ${a.state}`}>{a.state === 'ok' ? t('In use') : a.state === 'signed-out' ? t('Signed out') : t('At its limit')}</span>
            </div>
            {a.state === 'signed-out' && <p className="warn-note">{t('ChatGPT signed this out. Sign in again to keep using it; until then your keys and plan below run the AI.')}</p>}
            {a.state !== 'ok' && a.state !== 'signed-out' && <p className="muted small">{t('Your keys and plan below run the AI until ChatGPT’s limit resets.')}</p>}
            {a.usage?.windows.length ? (
              <div className="gpt-usage">
                {a.usage.windows.map((w) => (
                  <span key={w.id} className="gpt-win">
                    <span className="gpt-win-top">
                      <span>{windowName(w.label)}</span>
                      <span>{t('{n}% used', { n: w.used })}</span>
                    </span>
                    <span className="gpt-meter" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={w.used} aria-label={windowName(w.label)}>
                      <span style={{ width: `${w.used}%` }} />
                    </span>
                  </span>
                ))}
              </div>
            ) : null}
            <div className="gpt-actions">
              {a.state === 'signed-out' && (
                <button type="button" className="primary-btn sm" disabled={!canManage || busy} onClick={start}>
                  {t('Sign in again')}
                </button>
              )}
              <button type="button" className="ghost-btn sm" disabled={!canManage || busy} onClick={disconnect}>
                {t('Disconnect')}
              </button>
            </div>
          </div>
        ) : (
          <div className="gpt-empty">
            <p className="muted small">{t('Use your ChatGPT Plus, Pro or Team subscription for the company’s AI instead of paying per use with a key. It runs first; your keys and plan below take over when it’s at its limit.')}</p>
            {view.tool ? (
              <button type="button" className="primary-btn sm" disabled={!canManage || busy} onClick={start}>
                {busy ? <Loader2 size={14} className="spin" /> : null} {t('Sign in with ChatGPT')}
              </button>
            ) : (
              <p className="muted small">{t('ChatGPT sign-in isn’t available on this server yet.')}</p>
            )}
          </div>
        )}
      </SmoothHeight>
      {(err || failed) && <p className="warn-note">{err ?? (login?.error ? t('The sign-in didn’t finish: {why}', { why: login.error }) : t('The sign-in didn’t finish. Start again.'))}</p>}
    </div>
  );
}
