import { useEffect, useState } from 'react';
import { ArrowLeft, Bell, Check, ChevronRight, Eye, EyeOff, Mail, MessagesSquare, SquareCheck, UserPlus, Video, X } from 'lucide-react';
import type { User } from '../types';
import { Avatar } from './Avatar';
import { brand as product } from '../terms';
import { CodeField, codeReady } from './TwoStep';
import { BrandMark, LangSwitch } from './SignIn';
import { t } from '../i18n';

/*
 * Sign-in, sign-up and the screens around them in Clear glass (boards 08.2 to 08.10; design/BUILD-V2.md, phase 7).
 * Only /v2 and /admin/v2 use these (SignIn.tsx picks them); the app at / keeps its own. Same server calls, same rules:
 * these are new clothes, not new behaviour. Styles: src/v2-auth.css.
 */

/** The page around every card: the mark top left (something on the right when it helps), a line and the language below. */
export function AuthFrame({ top, children, wide }: { top?: React.ReactNode; children: React.ReactNode; wide?: boolean }) {
  return (
    <div className={`gx-auth${wide ? ' wide' : ''}`}>
      <header className="gx-top">
        <BrandMark height={24} />
        {top && <div className="gx-top-end">{top}</div>}
      </header>
      <main className="gx-main">{children}</main>
      <footer className="gx-foot">
        <span>{t('One app for your whole team.')}</span>
        <LangSwitch />
      </footer>
    </div>
  );
}

/** A small tile over the title on the screens that wait for something (a code, an email). */
export const IconTile = ({ children }: { children: React.ReactNode }) => (
  <span className="gx-tile" aria-hidden="true">
    {children}
  </span>
);

/** A password with an eye that shows it. */
function PwInput({ value, onChange, autoComplete, placeholder, bad, autoFocus, id, hint }: { value: string; onChange: (v: string) => void; autoComplete: string; placeholder?: string; bad?: boolean; autoFocus?: boolean; id: string; hint?: string }) {
  const [show, setShow] = useState(false);
  return (
    <div className={`gx-pw${bad ? ' bad' : ''}`}>
      <input id={id} autoFocus={autoFocus} type={show ? 'text' : 'password'} value={value} onChange={(e) => onChange(e.target.value)} autoComplete={autoComplete} placeholder={placeholder} aria-invalid={bad || undefined} aria-describedby={hint} />
      <button type="button" className="gx-eye" aria-label={show ? t('Hide the password') : t('Show the password')} aria-pressed={show} onClick={() => setShow((s) => !s)}>
        {show ? <EyeOff size={16} /> : <Eye size={16} />}
      </button>
    </div>
  );
}

/** A field: label, input, then a hint or the error that belongs to it. */
function Field({ id, label, error, hint, children }: { id: string; label: string; error?: React.ReactNode; hint?: string; children: React.ReactNode }) {
  return (
    <div className={`field gx-field${error ? ' bad' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <small className="gx-err" id={`${id}-msg`} role="alert">
          {error}
        </small>
      ) : (
        hint && (
          <small className="gx-hint" id={`${id}-msg`}>
            {hint}
          </small>
        )
      )}
    </div>
  );
}

/** Google and Microsoft: not built yet, so they show switched off with Coming soon, and nobody hunts for them. */
function SoonButtons() {
  return (
    <div className="gx-soon">
      {(['Google', 'Microsoft'] as const).map((p) => (
        <button key={p} type="button" disabled aria-disabled="true">
          <span className="gx-soon-mark" aria-hidden="true">
            {p[0]}
          </span>
          <span className="gx-soon-long">{t('Continue with {provider}', { provider: p })}</span>
          <span className="gx-soon-short">{p}</span>
          <small>{t('Coming soon')}</small>
        </button>
      ))}
    </div>
  );
}

/* ---------- sign in: choose an account (08.5), the form (08.6), forgot password (08.7) ---------- */

interface SignInProps {
  signedIn: User[];
  onPick: (id: string) => void;
  onSignIn: (email: string, password: string) => string | null | Promise<string | null>;
  realPasswords?: boolean;
  onCreate?: () => void;
  onForget: (id: string) => void;
  sub?: string;
}

export function GlassSignIn({ signedIn, onPick, onSignIn, onForget, realPasswords, onCreate, sub }: SignInProps) {
  // The accounts on this device arrive a moment after the page opens: show them when they do, unless typing has begun.
  const [choice, setAdding] = useState<boolean | null>(null);
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(await onSignIn(email.trim(), password));
    setBusy(false);
  };
  const create = onCreate && !product.white && (
    <p className="gx-switch">
      {t('New to {product}?', { product: product.name })}{' '}
      <button type="button" className="link-btn" onClick={onCreate}>
        {t('Create an account')}
      </button>
    </p>
  );
  const adding = choice ?? (signedIn.length === 0 || email !== '');
  const screen = !adding ? 'pick' : forgot ? 'forgot' : 'form';
  return (
    <AuthFrame>
      <div className="gx-card" key={screen}>
        {screen === 'forgot' ? (
          <GlassForgot email={email} onBack={() => setForgot(false)} />
        ) : screen === 'form' ? (
          <>
            {signedIn.length > 0 && (
              <button type="button" className="icon-btn gx-back" aria-label={t('Back to accounts')} onClick={() => setAdding(false)}>
                <ArrowLeft size={20} />
              </button>
            )}
            <h1>{t('Sign in to {product}', { product: product.name })}</h1>
            <p className="gx-sub">{t('Use the email your company gave you.')}</p>
            {sub && (
              <p className="gx-note" role="note">
                {sub}
              </p>
            )}
            {!sub && <SoonButtons />}
            <form onSubmit={submit} className="gx-form">
              <Field id="si-email" label={t('Email')}>
                <input id="si-email" autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('you@business.com')} autoComplete="username" />
              </Field>
              <Field id="si-pw" label={t('Password')} error={error && t(error)}>
                <PwInput id="si-pw" value={password} onChange={setPassword} autoComplete="current-password" bad={!!error} hint={error ? 'si-pw-msg' : undefined} />
              </Field>
              {!realPasswords && <p className="gx-hint">{t('Demo: any password works here. The local server checks real passwords.')}</p>}
              {realPasswords && (
                <button type="button" className="link-btn gx-forgot" onClick={() => setForgot(true)}>
                  {t('Forgot your password?')}
                </button>
              )}
              <div className="gx-push">
                <button className="primary-btn gx-btn" disabled={!email.includes('@') || busy || (realPasswords && !password)}>
                  {busy ? t('Signing in…') : t('Sign in')}
                </button>
                {!sub && create}
              </div>
            </form>
          </>
        ) : (
          <>
            <h1>{t('Choose an account')}</h1>
            <p className="gx-sub">{t('Signed in on this device.')}</p>
            <div className="gx-accounts">
              {signedIn.map((u) => (
                <div key={u.id} className="gx-account">
                  <button type="button" className="gx-account-pick" onClick={() => onPick(u.id)}>
                    <Avatar person={u} size={32} />
                    <span className="gx-account-text">
                      <strong>{u.name}</strong>
                      <small>{u.title ? `${u.email}, ${u.title}` : u.email}</small>
                    </span>
                    <ChevronRight size={16} className="gx-account-go" aria-hidden="true" />
                  </button>
                  <button type="button" className="icon-btn sm gx-account-x" aria-label={t('Remove {name} from this device', { name: u.name })} title={t('Remove from this device')} onClick={() => onForget(u.id)}>
                    <X size={14} />
                  </button>
                </div>
              ))}
              <button type="button" className="gx-account-pick gx-account-add" onClick={() => setAdding(true)}>
                <span className="gx-account-plus" aria-hidden="true">
                  <UserPlus size={16} />
                </span>
                <span className="gx-account-text">
                  <strong>{t('Use another account')}</strong>
                </span>
              </button>
            </div>
            {create && <div className="gx-rule">{create}</div>}
          </>
        )}
      </div>
    </AuthFrame>
  );
}

function GlassForgot({ email: start, onBack }: { email: string; onBack: () => void }) {
  const [email, setEmail] = useState(start);
  const [step, setStep] = useState<'email' | 'code'>('email');
  const [code, setCode] = useState('');
  const [pw, setPw] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [second, setSecond] = useState<{ code: string; backup: boolean } | null>(null); // two-step sign-in is on
  const post = async (path: string, body: unknown) => {
    const r = await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const d = (await r.json().catch(() => ({}))) as { error?: string; devCode?: string; twoStep?: string };
    if (!r.ok) throw Object.assign(new Error(d.error ? t(d.error) : t('Something went wrong.')), { twoStep: d.twoStep });
    return d;
  };
  const send = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const d = await post('/api/reset', { email: email.trim() });
      setDevCode(d.devCode ?? null);
      setCode('');
      setStep('code');
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };
  const finish = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await post('/api/reset/verify', { email: email.trim(), code, password: pw, twoStep: second?.code || undefined });
      location.reload();
    } catch (err) {
      // The first time it's asked for, the field opens without an error: it's the next step, not a mistake.
      if ((err as { twoStep?: string }).twoStep && !second) setSecond({ code: '', backup: false });
      else setError((err as Error).message);
      setBusy(false);
    }
  };
  const secondReady = !second || codeReady(second.code, second.backup);
  return (
    <>
      <button type="button" className="icon-btn gx-back" aria-label={t('Back to sign in')} onClick={step === 'code' ? () => (setStep('email'), setError(null)) : onBack}>
        <ArrowLeft size={20} />
      </button>
      <h1>{step === 'email' ? t('Reset your password') : t('Check your email')}</h1>
      <p className="gx-sub">{step === 'email' ? t('Type the email you sign in with. If it has an account, we send it a 6-digit code.') : t('If {email} has an account, a code is on its way. It works for 15 minutes.', { email: email.trim() })}</p>
      {step === 'email' ? (
        <form onSubmit={send} className="gx-form">
          <Field id="fp-email" label={t('Email')} error={error}>
            <input id="fp-email" autoFocus type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" />
          </Field>
          <div className="gx-push">
            <button className="primary-btn gx-btn" disabled={!email.includes('@') || busy}>
              {busy ? t('Sending…') : t('Send the code')}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={finish} className="gx-form">
          <CodeField backup={false} value={code} onChange={setCode} autoFocus invalid={!!error && !second} />
          {error && !second && (
            <small className="gx-err" role="alert">
              {error}
            </small>
          )}
          {devCode && (
            <p className="gx-note" role="note">
              {t('No email is set up on this server, so here’s the code: {code}', { code: devCode })}
            </p>
          )}
          <Field id="fp-pw" label={t('New password')} hint={t('At least 8 characters.')}>
            <PwInput id="fp-pw" value={pw} onChange={setPw} autoComplete="new-password" hint="fp-pw-msg" />
          </Field>
          <div className={`fold ${second ? 'open' : ''}`}>
            <div className="fold-in">
              {second && (
                <div className="field gx-field">
                  <p className="gx-hint">{t('Two-step sign-in is on for this account, so the email code alone isn’t enough.')}</p>
                  <CodeField backup={second.backup} value={second.code} onChange={(v) => setSecond({ ...second, code: v })} autoFocus compact />
                  <button type="button" className="link-btn gx-forgot" onClick={() => setSecond({ code: '', backup: !second.backup })}>
                    {second.backup ? t('Use the code from your app') : t('Use a backup code')}
                  </button>
                </div>
              )}
            </div>
          </div>
          {error && second && (
            <small className="gx-err" role="alert">
              {error}
            </small>
          )}
          <div className="gx-push">
            <button className="primary-btn gx-btn" disabled={code.replace(/\D/g, '').length !== 6 || pw.length < 8 || !secondReady || busy}>
              {busy ? t('Saving…') : t('Set the new password')}
            </button>
            <p className="gx-switch">
              <button type="button" className="link-btn" onClick={onBack}>
                {t('Back to sign in')}
              </button>
            </p>
          </div>
        </form>
      )}
    </>
  );
}

/* ---------- sign up: the form (08.2, 08.4) and the code (08.3) ---------- */

/** Which field a server message belongs to, so it shows under that field. */
const fieldOf = (msg: string): 'name' | 'email' | 'pw' | null =>
  /name/i.test(msg) ? 'name' : /email|account/i.test(msg) ? 'email' : /password|characters/i.test(msg) ? 'pw' : null;

const RESEND_AFTER = 60; // seconds before "send a new one" opens

export function GlassSignUp({ onDone, onSignIn }: { onDone: () => void; onSignIn: () => void }) {
  const [step, setStep] = useState<'details' | 'code'>('details');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [code, setCode] = useState('');
  const [devCode, setDevCode] = useState<string | null>(null);
  const [error, setError] = useState<{ raw: string; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(0);
  useEffect(() => {
    if (wait <= 0) return;
    const id = setTimeout(() => setWait((w) => w - 1), 1000);
    return () => clearTimeout(id);
  }, [wait]);
  const post = async (url: string, body: unknown) => {
    setBusy(true);
    setError(null);
    try {
      const r = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
      const d = (await r.json().catch(() => ({}))) as { error?: string; devCode?: string };
      if (!r.ok) setError(d.error ? { raw: d.error, text: t(d.error) } : { raw: '', text: t('Something went wrong. Try again.') });
      return r.ok ? d : null;
    } catch {
      setError({ raw: '', text: t('Can’t reach {product}. Check your connection.', { product: product.name }) });
      return null;
    } finally {
      setBusy(false);
    }
  };
  const sendCode = async () => {
    const d = await post('/api/signup', { name, email, password: pw });
    if (d) (setDevCode(d.devCode ?? null), setCode(''), setWait(RESEND_AFTER), setStep('code'));
  };
  const verify = async (c = code) => {
    if (c.length !== 6 || busy) return;
    if (await post('/api/signup/verify', { email, code: c })) onDone();
  };
  const on = step === 'details' && error ? fieldOf(error.raw) : null;
  const exists = !!error && /already an account/i.test(error.raw);
  const signInLink = (
    <button type="button" className="link-btn" onClick={onSignIn}>
      {t('Sign in')}
    </button>
  );
  return (
    <AuthFrame
      wide={step === 'details'}
      top={
        step === 'details' && (
          <>
            <span className="gx-top-q">{t('Have an account?')}</span>
            <button type="button" className="ghost-btn outline sm" onClick={onSignIn}>
              {t('Sign in')}
            </button>
          </>
        )
      }
    >
      <div className={`gx-pair${step === 'details' ? '' : ' one'}`}>
        <div className="gx-card" key={step}>
          {step === 'details' ? (
            <>
              <h1>{t('Start your 14-day trial')}</h1>
              <p className="gx-sub">{t('Studio with AI included, for the whole team. No card. Afterwards you stay on Free unless you pick a plan.')}</p>
              <SoonButtons />
              <p className="gx-or">
                <span>{t('or with your email')}</span>
              </p>
              <form
                className="gx-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void sendCode();
                }}
              >
                <Field id="su-name" label={t('Your name')} error={on === 'name' ? error?.text : null}>
                  <input id="su-name" autoFocus value={name} onChange={(e) => setName(e.target.value)} placeholder={t('Full name')} autoComplete="name" aria-invalid={on === 'name' || undefined} />
                </Field>
                <Field
                  id="su-email"
                  label={t('Work email')}
                  error={
                    on === 'email' && error ? (
                      <>
                        {error.text} {exists && signInLink}
                      </>
                    ) : null
                  }
                  hint={t('Use your company address so teammates can find you.')}
                >
                  <input id="su-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={t('you@company.com')} autoComplete="username" aria-invalid={on === 'email' || undefined} aria-describedby="su-email-msg" />
                </Field>
                <Field id="su-pw" label={t('Password')} error={on === 'pw' ? error?.text : null} hint={t('At least 8 characters.')}>
                  <PwInput id="su-pw" value={pw} onChange={setPw} autoComplete="new-password" bad={on === 'pw'} hint="su-pw-msg" />
                </Field>
                {error && !on && (
                  <small className="gx-err" role="alert">
                    {error.text}
                  </small>
                )}
                <div className="gx-push">
                  <button className="primary-btn gx-btn" disabled={name.trim().length < 2 || !email.includes('@') || pw.length < 8 || busy}>
                    {busy ? t('Sending a code…') : t('Continue')}
                  </button>
                  <p className="gx-switch">
                    {t('Already have an account?')} {signInLink}
                  </p>
                </div>
              </form>
            </>
          ) : (
            <>
              <button type="button" className="icon-btn gx-back" aria-label={t('Change email')} onClick={() => (setStep('details'), setCode(''), setError(null))}>
                <ArrowLeft size={20} />
              </button>
              <IconTile>
                <Mail size={20} />
              </IconTile>
              <h1>{t('Check your email')}</h1>
              <p className="gx-sub">{t('We sent a 6-digit code to {email}. It works for 15 minutes.', { email })}</p>
              {devCode && (
                <p className="gx-note" role="note">
                  {t('Email isn’t connected yet, so here’s your code:')} <b>{devCode}</b>
                </p>
              )}
              <form
                className="gx-form"
                onSubmit={(e) => {
                  e.preventDefault();
                  void verify();
                }}
              >
                <CodeField backup={false} value={code} onChange={setCode} onComplete={(v) => void verify(v)} autoFocus invalid={!!error} />
                {error && (
                  <small className="gx-err" role="alert">
                    {error.text}
                  </small>
                )}
                <p className="gx-hint gx-resend">
                  {wait > 0 ? (
                    t('No code yet? Look in spam, or send a new one in {time}.', { time: `0:${String(wait).padStart(2, '0')}` })
                  ) : (
                    <>
                      {t('No code yet? Look in spam.')}{' '}
                      <button type="button" className="link-btn" disabled={busy} onClick={() => void sendCode()}>
                        {t('Send a new code')}
                      </button>
                    </>
                  )}
                </p>
                <div className="gx-push">
                  <button className="primary-btn gx-btn" disabled={code.length !== 6 || busy}>
                    {busy ? t('Checking…') : t('Create account')}
                  </button>
                  <p className="gx-switch">
                    {t('Wrong address?')}{' '}
                    <button type="button" className="link-btn" onClick={() => (setStep('details'), setCode(''), setError(null))}>
                      {t('Change email')}
                    </button>
                  </p>
                </div>
              </form>
            </>
          )}
        </div>
        {step === 'details' && <TeamDay />}
      </div>
    </AuthFrame>
  );
}

/** The picture beside the sign-up form: a meeting about to start and what needs you. Nothing in it is clickable. */
function TeamDay() {
  const needs: [React.ReactNode, string, string, string, boolean?][] = [
    [<SquareCheck size={16} key="a" />, t('Approve 3 expense claims, Bandung trip'), t('Rimba Finance asked on Monday.'), t('Approve')],
    [<Bell size={16} key="b" />, t('Prepare growth proposal for Lereng Coffee'), t('Was due 17 Dec. Dina is waiting for it.'), t('Done'), true],
    [<MessagesSquare size={16} key="c" />, t('Reply to Mei about the brand guidelines'), t('She mentioned you in #design 2 hours ago.'), t('Reply')],
  ];
  return (
    <aside className="gx-day" aria-hidden="true">
      <h2>{t('Your team’s day in one place.')}</h2>
      <p className="gx-sub">{t('Mail, chat, tasks, meetings and files. Clients join free.')}</p>
      <div className="gx-day-meet">
        <span className="gx-day-ico">
          <Video size={18} />
        </span>
        <span className="gx-day-text">
          <b>{t('Weekly sync with Lestari Coffee')}</b>
          <small>{t('In 12 minutes, 10:00 to 10:30')}</small>
        </span>
        <span className="gx-day-bot">
          {t('Notetaker')}
          <span className="gx-day-switch" />
        </span>
        <span className="gx-day-join">
          <Video size={14} /> {t('Join')}
        </span>
      </div>
      <div className="gx-day-card">
        <div className="gx-day-head">
          <b>{t('Needs you')}</b>
          <span>{t('See all')}</span>
        </div>
        {needs.map(([icon, title, why, action, late], i) => (
          <div className="gx-day-row" key={i}>
            <span className="gx-day-ico sm">{icon}</span>
            <span className="gx-day-text">
              <b>{title}</b>
              <small className={late ? 'late' : ''}>{why}</small>
            </span>
            <span className="gx-day-act">{action}</span>
          </div>
        ))}
      </div>
      <ul className="gx-day-points">
        {[t('Every app and the shared AI allowance for 14 days.'), t('No card. Nothing is deleted when the trial ends.'), t('Guests never pay for their account.')].map((p) => (
          <li key={p}>
            <Check size={16} />
            {p}
          </li>
        ))}
      </ul>
    </aside>
  );
}

/* ---------- opened from an invite link: pick a password (08.10) ---------- */

export function GlassAcceptInvite({ token, onDone }: { token: string; onDone: () => void }) {
  const [email, setEmail] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pw, setPw] = useState('');
  const [pw2, setPw2] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    fetch('/api/invite/check', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token }) })
      .then(async (r) => (await r.json()) as { email?: string; error?: string })
      .then((d) => (d.email ? setEmail(d.email) : setError(d.error ? t(d.error) : t('This invite link does not work.'))));
  }, [token]);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pw !== pw2) return setError(t('The two passwords are different.'));
    setBusy(true);
    const r = await fetch('/api/invite/accept', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token, password: pw }) });
    setBusy(false);
    if (!r.ok) {
      const why = ((await r.json().catch(() => null)) as { error?: string } | null)?.error;
      return setError(why ? t(why) : t('Could not save your password.'));
    }
    onDone();
  };
  return (
    <AuthFrame>
      <div className="gx-card">
        <h1>{t('Welcome to {product}', { product: product.name })}</h1>
        {email ? (
          <form onSubmit={submit} className="gx-form">
            <p className="gx-sub">{t('Pick a password for {email}.', { email })}</p>
            <Field id="ai-pw" label={t('Password')} hint={t('At least 8 characters.')}>
              <PwInput id="ai-pw" autoFocus value={pw} onChange={setPw} autoComplete="new-password" hint="ai-pw-msg" />
            </Field>
            <Field id="ai-pw2" label={t('Same password again')} error={error}>
              <PwInput id="ai-pw2" value={pw2} onChange={setPw2} autoComplete="new-password" bad={!!error} hint={error ? 'ai-pw2-msg' : undefined} />
            </Field>
            <div className="gx-push">
              <button className="primary-btn gx-btn" disabled={pw.length < 8 || !pw2 || busy}>
                {busy ? t('Saving…') : t('Set password and open {product}', { product: product.name })}
              </button>
            </div>
          </form>
        ) : (
          <p className="gx-sub">{error ?? t('Checking your invite…')}</p>
        )}
      </div>
    </AuthFrame>
  );
}
