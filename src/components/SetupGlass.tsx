import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Briefcase, CalendarDays, Check, Code2, Copy, Ellipsis, Globe, Link2, Lock, Megaphone, PartyPopper, Plus, Share2, ShoppingBag, Sparkles, TriangleAlert, X } from 'lucide-react';
import type { Account, AppId, CompanySize, EmailSetup, Industry, MailProvider, MeetingSettings, User, Workspace } from '../types';
import { INDUSTRIES } from '../types';
import { DEFAULT_MEETINGS, WORKSPACE_COLORS, defaultAI, trialPlan } from '../data/workspaces';
import { HOLIDAY_COUNTRIES, holidayCountry } from '../data/holidays';
import { MEETING_LANGUAGES } from '../data/languages';
import { TIER_NAME, options, PRICES, rp } from '../data/pricing';
import { term, brand as product } from '../terms';
import { uid } from '../utils';
import { APPS } from './AppRail';
import { WORKSPACE_EMOJIS } from './WorkspaceForms';
import { readLogo, WorkspaceLogo } from './WorkspaceLogo';
import { LanguagePicker } from './LanguagePicker';
import { Select } from './ui/Select';
import { SmoothHeight, TabPane } from './ui/Smooth';
import { EmailSetupGuide, providerLabel } from './EmailSetupGuide';
import { PROVIDERS, providerName } from './Onboarding';
import { HOW_TO, type HowTo } from './ConnectCalendar';
import { AuthFrame } from './SignInGlass';
import { Avatar } from './Avatar';
import { isFreemail } from '../clientView';
import { deviceTz } from '../jobTimes';
import { setupMark } from '../setupMark';
import { server } from '../sync';
import { caps } from '../caps';
import { fmtDay } from '../i18n/format';
import { mark, t, tn } from '../i18n';

/*
 * The company setup in Clear glass (boards 08.14 to 08.22; design/BUILD-V2.md, phase 7). Six steps: Company, Apps,
 * Email, Calendar, Team and Plan. The company is made when step 1 ends, so every later step works for real (the mail
 * checks, calendar links, invite links) and closing the setup never loses it. Each later step saves when it ends.
 * The app at / keeps its own wizard (Onboarding.tsx). Styles: src/v2-auth.css.
 */

/* ---------- the welcome card (08.14) ---------- */

export function GlassWelcome({ me, demo, opening, onSetUp, onDemo, onSignOut }: { me: User; demo?: { label: string } | null; opening: string | null; onSetUp: () => void; onDemo: () => void; onSignOut: () => void }) {
  return (
    <AuthFrame top={<SignedInAs email={me.email} onSignOut={onSignOut} />}>
      <div className="gx-card">
        <h1>{t('Welcome, {name}.', { name: me.name.split(' ')[0] })}</h1>
        <p className="gx-sub">{t('Set up your company in about two minutes. You can stop after any step and finish from Home.')}</p>
        <ul className="gx-ticks">
          {[t('Your company, its web address and what it does.'), t('The apps you want, your email and your calendar.'), t('Your team, with invite links you send yourself.')].map((x) => (
            <li key={x}>
              <Check size={16} />
              {x}
            </li>
          ))}
        </ul>
        <div className="gx-push">
          <button type="button" className="primary-btn gx-btn" onClick={onSetUp}>
            {t('Set up my company')}
          </button>
          {demo && (
            <button type="button" className="ghost-btn outline gx-btn" onClick={onDemo} disabled={opening === 'busy'}>
              {opening === 'busy' ? t('Opening the demo company…') : demo.label}
            </button>
          )}
          {opening && opening !== 'busy' && (
            <small className="gx-err" role="alert">
              {opening}
            </small>
          )}
        </div>
        <p className="gx-rule gx-hint">
          {t('Joining a team instead? Ask them to invite {email}, then sign out and open their link.', { email: me.email })}{' '}
          <button type="button" className="link-btn" onClick={onSignOut}>
            {t('Sign out')}
          </button>
        </p>
      </div>
    </AuthFrame>
  );
}

const SignedInAs = ({ email, onSignOut, onClose }: { email: string; onSignOut?: () => void; onClose?: () => void }) => (
  <>
    <span className="gx-top-q">{t('Signed in as {email}', { email })}</span>
    {onClose ? (
      <button type="button" className="ghost-btn sm" onClick={onClose}>
        {t('Close')}
      </button>
    ) : (
      onSignOut && (
        <button type="button" className="ghost-btn sm" onClick={onSignOut}>
          {t('Sign out')}
        </button>
      )
    )}
  </>
);

/* ---------- the setup (08.15 to 08.22) ---------- */

const SIZES: [CompanySize, string][] = [
  ['1', mark('Just me')],
  ['2-5', mark('2 to 5')],
  ['6-10', mark('6 to 10')],
  ['11-30', mark('11 to 30')],
  ['31-80', mark('31 to 80')],
  ['80+', mark('More than 80')],
];
const INDUSTRY_ICON: Record<Industry, typeof Megaphone> = { agency: Megaphone, ecommerce: ShoppingBag, consulting: Briefcase, software: Code2, events: PartyPopper, other: Ellipsis };
const COLORS = ['#10b981', '#f59e0b', '#0ea5e9', '#d946ef', '#ef4444', '#14b8a6', '#8b5cf6'];
const CAL_COLORS = ['#4285f4', '#0078d4', '#10b981', '#f59e0b', '#ec4899', '#8b5cf6'];

/** The four answers to "what should happen to it?", in the board's short words (the long ones sit under the list). */
const SETUPS: { id: EmailSetup; title: () => string; tag?: () => string; body: (provider: MailProvider) => string }[] = [
  { id: 'keep', title: () => t('Keep it, send a copy here'), tag: () => t('Easiest'), body: () => t('Mail stays where it is. A copy of everything comes to {product} to read, and you reply from Gmail or Outlook. Nothing moves.', { product: product.name }) },
  {
    id: 'hosted',
    title: () => t('Move it here'),
    body: (provider) => t('We host your new mail, so you can cancel Google or Microsoft. Cheapest per person. Your old mail stays in {where} until you cancel it.', { where: provider === 'imap' ? t('your current mailbox') : providerName(provider) }),
  },
  { id: 'mix', title: () => t('Some of each'), body: () => t('Keep pricey licences for a few people and give everyone else a {product} mailbox.', { product: product.name }) },
  { id: 'none', title: () => t('We don’t need email here'), body: () => t('Switch Mail off. Use Chat, Tasks, Calendar and the rest.') },
];

type CalPick = 'google' | 'outlook' | 'icloud' | 'link' | 'holidays';
const CAL_PICKS: { id: CalPick; name: () => string; howTo?: HowTo }[] = [
  { id: 'google', name: () => 'Google Calendar', howTo: 'google' },
  { id: 'outlook', name: () => 'Outlook', howTo: 'outlook' },
  { id: 'icloud', name: () => 'iCloud', howTo: 'apple' },
  { id: 'link', name: () => t('A calendar link') },
  { id: 'holidays', name: () => t('Public holidays') },
];

interface Invited {
  user: User;
  role: 'admin' | 'member';
  where: 'sprint2go' | 'existing';
  link: string | null;
  copied?: boolean;
  /** Invited before the setup was reopened: their link is in Settings, People. */
  earlier?: boolean;
}

export interface GlassSetupProps {
  me: User;
  existingEmails: string[];
  /** Everyone this account can see, to list the people already invited when the setup opens again. */
  people?: User[];
  /** The company, once step 1 made it (or when the setup opens again on a later step). */
  workspace?: Workspace;
  start?: number;
  /** Walk through every step with nothing saved (Settings, Developer). */
  preview?: boolean;
  /** Step 1 ends: make the company. The id, or why it couldn't be made. */
  onCreate: (w: Workspace) => Promise<{ id?: string; error?: string }>;
  onPatch: (id: string, patch: Partial<Workspace>) => void;
  /** Adds the person and makes their invite link (null: they already sign in, nothing to send). */
  onInvite: (u: User) => Promise<string | null>;
  onPlans: () => void;
  /** Closed before the end: the company stays, and Home lists what is left. */
  onClose: () => void;
  onDone: () => void;
}

export function GlassSetup({ me, existingEmails, people: everyone = [], workspace: ws, start = 0, preview, onCreate, onPatch, onInvite, onPlans, onClose, onDone }: GlassSetupProps) {
  const [step, setStep] = useState(start);
  const [wsId, setWsId] = useState(ws?.id ?? '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // One free trial per person and per company domain: the server says whether this company gets one, and why not.
  const [noTrial, setNoTrial] = useState<string | null>(ws?.plan?.trialRefused ?? null);
  useEffect(() => {
    if (preview || !server.on || ws) return;
    void fetch('/api/trial')
      .then((r) => (r.ok ? (r.json() as Promise<{ available: boolean; why?: string }>) : null))
      .then((d) => d && !d.available && setNoTrial(d.why ?? 'You’ve already had a free trial.'))
      .catch(() => {});
  }, [preview, ws]);

  /* step 1: the company */
  const [brand, setBrand] = useState<Pick<Workspace, 'name' | 'logo' | 'emoji' | 'color'>>({ name: ws?.name ?? '', logo: ws?.logo, emoji: ws?.emoji, color: ws?.color ?? WORKSPACE_COLORS[0] });
  // A work address (not gmail and the like) already tells us the company's domain.
  const [domain, setDomain] = useState(() => ws?.primaryDomain ?? (preview ? '' : ((d) => (d && !isFreemail(d) ? d : ''))(me.email.split('@')[1] ?? '')));
  const [emailInput, setMyEmail] = useState(() => ws?.accounts.find((a) => a.users.includes(me.id) && a.kind === 'personal')?.email ?? '');
  const [size, setSize] = useState<CompanySize | undefined>(ws?.size);
  const [industry, setIndustry] = useState<Industry>(ws?.industry ?? 'agency');
  const [agency, setAgency] = useState(!!ws?.whiteLabel?.enabled);
  /* step 2: apps */
  const [apps, setApps] = useState<AppId[]>(ws?.apps?.length ? ws.apps : APPS.map((a) => a.id));
  const [keep, setKeep] = useState<MeetingSettings['keep']>(ws?.meetings?.keep ?? 'audio');
  // Meeting languages: a first guess from the browser (Indonesian usually comes mixed with English), easy to change.
  const [languages, setLanguages] = useState<string[]>(() => {
    if (ws?.meetings?.languages?.length) return ws.meetings.languages;
    const nav = (typeof navigator !== 'undefined' ? navigator.language : 'en').slice(0, 2).toLowerCase();
    return nav === 'id' || nav === 'ms' ? [nav, 'en'] : MEETING_LANGUAGES.some((l) => l.code === nav) ? [nav] : ['en'];
  });
  /* step 3: email */
  const [setup, setSetup] = useState<EmailSetup>(ws?.emailSetup ?? 'keep');
  const [provider, setProvider] = useState<MailProvider>(ws?.emailProvider ?? 'google');
  const [route, setRoute] = useState<'own' | 'boosted'>(ws?.mailRoute ?? 'own');
  const [mixPart, setMixPart] = useState<'split' | 'keep'>('split');
  const [routingOk, setRoutingOk] = useState(!!ws?.mailRouting?.verifiedAt);
  /* step 4: calendar */
  const [cal, setCal] = useState<CalPick>('google');
  const [howTo, setHowTo] = useState<HowTo>('google');
  const [share, setShare] = useState<'busy' | 'details' | 'private'>('busy');
  const [calUrl, setCalUrl] = useState('');
  const [calName, setCalName] = useState('');
  const [calAdded, setCalAdded] = useState<string[]>([]);
  const [country, setCountry] = useState(ws?.holidays?.country ?? 'ID');
  const [holidaysOn, setHolidaysOn] = useState(ws?.holidays?.country ?? '');
  /* step 5: team */
  const [team, setTeam] = useState<Invited[]>(() =>
    (ws?.members ?? []).flatMap((m) => {
      const user = m.userId !== me.id && everyone.find((u) => u.id === m.userId);
      return user ? [{ user, role: m.role === 'admin' ? 'admin' : 'member', where: 'sprint2go', link: null, earlier: true } as Invited] : [];
    }),
  );
  const [draft, setDraft] = useState({ name: '', email: '', role: 'member' as Invited['role'], where: 'sprint2go' as Invited['where'] });
  const [allCopied, setAllCopied] = useState(false);

  const d = domain.trim().toLowerCase().replace(/^@/, '').replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const first = me.name.split(' ')[0];
  const suggested = d ? `${first.toLowerCase()}@${d}` : '';
  const myEmail = (emailInput.trim() || suggested).toLowerCase();
  const emailOk = (e: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(e);
  const mailOn = setup !== 'none';
  const company = brand.name.trim() || t('your company');
  const live = server.on && !preview; // a real server (as App's `real`): real calendar links and invites
  const trialEnds = ws?.plan?.trialEnds ?? new Date(Date.now() + 14 * 86_400_000).toISOString();

  const steps = [
    { name: t('Company'), optional: false },
    { name: t('Apps'), optional: false },
    { name: t('Email'), optional: true },
    { name: t('Calendar'), optional: true },
    { name: t('Team'), optional: true },
    { name: t('Plan'), optional: false },
  ];
  const last = steps.length - 1;

  /** The account this person reads mail in, for the email answer given. */
  const myAccount = (prev?: Account): Account => ({
    id: prev?.id ?? uid(),
    email: myEmail,
    name: me.name,
    kind: 'personal',
    connected: false,
    users: [me.id],
    provider: setup === 'hosted' ? 'sprint2go' : provider, // "Some of each": the person setting up keeps the current provider
  });
  const providerFor = (where: Invited['where']): MailProvider => (setup === 'hosted' ? 'sprint2go' : setup === 'keep' ? provider : where === 'existing' ? provider : 'sprint2go');

  const companyOk = brand.name.trim().length > 1 && /\./.test(d) && emailOk(myEmail) && myEmail.endsWith('@' + d);
  const draftEmail = draft.email.trim().toLowerCase();
  const draftTaken = !!draftEmail && (existingEmails.includes(draftEmail) || team.some((x) => x.user.email === draftEmail) || draftEmail === me.email.toLowerCase());
  const draftOk = draft.name.trim().length > 0 && emailOk(draftEmail) && !draftTaken;

  const go = (to: number) => {
    setError(null);
    setStep(to);
    if (wsId && !preview) setupMark.set(me.id, wsId, to);
  };

  /** Ends a step: saves what it asked, then moves on. */
  const next = async () => {
    setError(null);
    if (step === 0) {
      const brandPatch: Partial<Workspace> = {
        name: brand.name.trim(),
        logo: brand.logo,
        emoji: brand.emoji,
        color: brand.color,
        domains: [d],
        primaryDomain: d,
        industry,
        size,
        ...(agency ? { whiteLabel: { enabled: true, name: brand.name.trim(), logo: brand.logo, color: brand.color, slug: brand.name.trim().toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') } } : {}),
      };
      if (wsId) {
        if (!preview) onPatch(wsId, brandPatch);
        return go(1);
      }
      const w: Workspace = {
        id: uid(),
        name: brand.name.trim(),
        accounts: [myAccount()],
        members: [{ userId: me.id, role: 'owner' }],
        apps,
        emailSetup: setup,
        emailProvider: provider,
        mailRoute: route,
        timeZone: deviceTz(), // where its creator is; Settings, General changes it
        plan: trialPlan(brand.name.trim(), myEmail),
        ai: defaultAI(false),
        meetings: { ...DEFAULT_MEETINGS, keep, clientMeetings: keep, internalMeetings: keep, languages },
        ...brandPatch,
      } as Workspace;
      if (preview) {
        setWsId(w.id);
        return go(1);
      }
      setBusy(true);
      const r = await onCreate(w);
      setBusy(false);
      if (!r.id) return setError(r.error ?? t('Couldn’t create the workspace. Try again.'));
      setWsId(r.id);
      setupMark.set(me.id, r.id, 1);
      return setStep(1);
    }
    if (step === 1 && !preview) onPatch(wsId, { apps: mailOn ? apps : apps.filter((a) => a !== 'mail'), meetings: { ...DEFAULT_MEETINGS, ...ws?.meetings, keep, clientMeetings: keep, internalMeetings: keep, languages } });
    if (step === 2 && !preview) {
      const mine = ws?.accounts.find((a) => a.users.includes(me.id) && a.kind === 'personal');
      const others = (ws?.accounts ?? []).filter((a) => a !== mine);
      onPatch(wsId, {
        emailSetup: setup,
        emailProvider: setup === 'hosted' || setup === 'none' ? undefined : provider,
        apps: mailOn ? (apps.includes('mail') ? apps : [...apps, 'mail']) : apps.filter((a) => a !== 'mail'),
        accounts: mailOn ? [myAccount(mine), ...others] : others,
        ...(mailOn ? { mailRoute: route } : {}),
        ...(setup === 'mix' ? { mailRouting: { ...ws?.mailRouting, dailyCheck: true, ...(routingOk ? { verifiedAt: new Date().toISOString() } : {}) } } : {}),
      });
    }
    if (step === last) {
      if (!preview) setupMark.clear(me.id);
      return onDone();
    }
    go(step + 1);
  };

  const addCalendar = async () => {
    setError(null);
    const url = calUrl.trim();
    const name = calName.trim() || CAL_PICKS.find((c) => c.id === cal)?.name() || t('Calendar link');
    if (!live) return setCalAdded((l) => [...l, name]), setCalUrl(''), setCalName('');
    setBusy(true);
    const r = await fetch('/api/calendars/link', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      // The company being set up: the notetaker files this calendar's meetings there.
      body: JSON.stringify({ url, name, share, color: CAL_COLORS[calAdded.length % CAL_COLORS.length], meetingsIn: wsId }),
    }).catch(() => null);
    const res = (await r?.json().catch(() => null)) as { calendar?: { name: string }; error?: string } | null;
    setBusy(false);
    if (r?.ok && res?.calendar) return setCalAdded((l) => [...l, res.calendar!.name]), setCalUrl(''), setCalName('');
    setError(res?.error ? t(res.error) : t('Couldn’t reach the server. Check your connection and try again.'));
  };
  const showHolidays = () => {
    if (!preview) onPatch(wsId, { holidays: { country } });
    setHolidaysOn(country);
  };

  const invite = async () => {
    if (!draftOk) return;
    setError(null);
    const user: User = { id: uid(), name: draft.name.trim(), email: draftEmail, title: '', color: COLORS[team.length % COLORS.length] };
    const row: Invited = { user, role: draft.role, where: draft.where, link: null };
    if (!preview && ws) {
      setBusy(true);
      onPatch(wsId, {
        members: [...ws.members, { userId: user.id, role: draft.role }],
        ...(mailOn ? { accounts: [...ws.accounts, { id: uid(), email: user.email, name: user.name, kind: 'personal', connected: false, users: [user.id], provider: providerFor(draft.where) }] } : {}),
      });
      row.link = await onInvite(user).catch(() => null);
      setBusy(false);
    } else if (preview) row.link = `${location.origin}/?invite=preview`;
    else return setError(t('Something went wrong. Try again.'));
    setTeam((l) => [...l, row]);
    setDraft({ name: '', email: '', role: 'member', where: 'sprint2go' });
  };
  const setRole = (id: string, role: Invited['role']) => {
    setTeam((l) => l.map((x) => (x.user.id === id ? { ...x, role } : x)));
    if (!preview && ws) onPatch(wsId, { members: ws.members.map((m) => (m.userId === id ? { ...m, role } : m)) });
  };
  const remove = (id: string) => {
    setTeam((l) => l.filter((x) => x.user.id !== id));
    if (!preview && ws) onPatch(wsId, { members: ws.members.filter((m) => m.userId !== id), accounts: ws.accounts.filter((a) => !(a.users.length === 1 && a.users[0] === id)) });
  };
  const copy = (id: string) => {
    const row = team.find((x) => x.user.id === id);
    if (!row?.link) return;
    void navigator.clipboard?.writeText(row.link);
    setTeam((l) => l.map((x) => (x.user.id === id ? { ...x, copied: true } : x)));
  };
  const allLinks = team.filter((x) => x.link);
  const shareAll = async () => {
    const text = [t('Join {company} on {product}:', { company, product: product.name }), ...allLinks.map((x) => `${x.user.name}: ${x.link}`)].join('\n');
    if (navigator.share && matchMedia('(max-width: 767px)').matches) await navigator.share({ text }).catch(() => {});
    else await navigator.clipboard?.writeText(text);
    setAllCopied(true);
    setTeam((l) => l.map((x) => (x.link ? { ...x, copied: true } : x)));
  };

  const people = 1 + team.length;
  const cost = useMemo(() => {
    const price = options('own', people)[0];
    return { price: rp(price?.price ?? 0), plan: TIER_NAME[price?.tier ?? 'small'] };
  }, [people]);

  const title = [
    t('Set up your company'),
    t('Which apps do you want?'),
    t('Where does {company}’s email live?', { company }),
    t('Connect your calendar'),
    t('Invite your team'),
    noTrial ? t('{company} starts on Free', { company }) : t('Your 14 days of Studio'),
  ][step];
  const sub = [
    t('This becomes your workspace: your brand, your people, your {projects}.', { projects: term.many }),
    t('Turn off what you will not use. Anyone can turn an app back on later in Settings, Your apps.'),
    t('{product} works with any of these. You can move people later.', { product: product.name }),
    t('Bring in the calendars you already use. Your teammates see what you choose below.'),
    t('Invites are not emailed yet. Copy each link and send it on WhatsApp or by email.'),
    noTrial ? t('Every app, for up to 5 people. Pick a plan whenever you need more.') : t('No card. Pick a plan any time before {date}, or stay on Free.', { date: fmtDay(trialEnds) }),
  ][step];

  const radio = <T extends string>(value: T, on: T, set: (v: T) => void, label: string, tag?: string) => (
    <button key={value} type="button" role="radio" aria-checked={value === on} className={`gx-radio ${value === on ? 'on' : ''}`} onClick={() => set(value)}>
      <span className="gx-dot" aria-hidden="true" />
      <span className="gx-radio-text">{label}</span>
      {tag && <em className="gx-tag">{tag}</em>}
    </button>
  );

  return (
    <AuthFrame top={<SignedInAs email={me.email} onClose={onClose} />}>
      <div className="gx-setup">
        <aside className="gx-steps">
          <h2>{wsId ? t('Set up {company}', { company }) : t('A new company')}</h2>
          <p className="gx-hint">{t('About two minutes. Steps marked optional can wait.')}</p>
          <ol>
            {steps.map((s, i) => (
              <li key={s.name} className={i === step ? 'on' : i < step ? 'done' : ''} aria-current={i === step ? 'step' : undefined}>
                <button type="button" disabled={i >= step || busy} onClick={() => go(i)}>
                  <b>{i < step ? <Check size={12} /> : i + 1}</b>
                  <span>{s.name}</span>
                  {s.optional && <small>{t('Optional')}</small>}
                </button>
              </li>
            ))}
          </ol>
          {preview && <p className="gx-note">{t('Preview, nothing is saved.')}</p>}
          <p className="gx-trial">
            <Sparkles size={16} />
            {noTrial ? t('Starts on Free, for up to 5 people.') : t('14 days of Studio with AI included. No card.')}
          </p>
        </aside>

        <section className="gx-step">
          <div className="gx-phonebar">
            <button type="button" className="icon-btn gx-back" aria-label={step > 0 ? t('Back') : t('Close')} onClick={() => (step > 0 ? go(step - 1) : onClose())}>
              <ArrowLeft size={20} />
            </button>
            <span>{t('Step {n} of {total}', { n: step + 1, total: steps.length })}</span>
            {steps[step].optional && (
              <button type="button" className="link-btn" onClick={() => go(step + 1)}>
                {t('Later')}
              </button>
            )}
          </div>
          <div className="gx-progress" aria-hidden="true">
            <span style={{ width: `${((step + 1) / steps.length) * 100}%` }} />
          </div>
          <SmoothHeight>
            <TabPane key={step}>
              <p className="gx-kicker">{t('Step {n} of {total}', { n: step + 1, total: steps.length })}</p>
              {preview && <p className="gx-note gx-note-narrow">{t('Preview, nothing is saved.')}</p>}
              <h1>{title}</h1>
              <p className="gx-sub">{sub}</p>

              {step === 0 && (
                <div className="gx-cols">
                  <div className="gx-col">
                    <Fld id="ob-name" label={t('Company name')}>
                      <input id="ob-name" autoFocus value={brand.name} onChange={(e) => setBrand({ ...brand, name: e.target.value })} placeholder={t('e.g. Nusa Creative')} />
                    </Fld>
                    <Fld id="ob-domain" label={t('Company web address')} hint={d && /\./.test(d) ? t('Email addresses come from it, and people at {domain} can ask to join.', { domain: d }) : t('Like nusacreative.com.')}>
                      <input id="ob-domain" value={domain} onChange={(e) => setDomain(e.target.value)} placeholder="nusacreative.com" autoCapitalize="off" />
                    </Fld>
                    <Fld
                      id="ob-email"
                      label={t('Your work email')}
                      error={emailInput && d && !myEmail.endsWith('@' + d) ? t('Use an address at @{domain}.', { domain: d }) : null}
                      hint={d && myEmail.endsWith('@' + d) && !emailInput ? t('From your sign-up. It matches {domain}.', { domain: d }) : undefined}
                    >
                      <input id="ob-email" type="email" value={emailInput} onChange={(e) => setMyEmail(e.target.value)} placeholder={suggested || t('you@company.com')} />
                    </Fld>
                    <div className="field gx-field">
                      <label id="ob-size">{t('How many people work there?')}</label>
                      <div className="gx-chips" role="radiogroup" aria-labelledby="ob-size">
                        {SIZES.map(([v, l]) => (
                          <button key={v} type="button" role="radio" aria-checked={size === v} className={size === v ? 'on' : ''} onClick={() => setSize(v)}>
                            {t(l)}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                  <div className="gx-col">
                    <div className="field gx-field">
                      <label id="ob-ind">{t('What does {company} do?', { company })}</label>
                      <div className="gx-industries" role="radiogroup" aria-labelledby="ob-ind">
                        {INDUSTRIES.map((i) => {
                          const Icon = INDUSTRY_ICON[i.id];
                          return (
                            <button key={i.id} type="button" role="radio" aria-checked={industry === i.id} className={industry === i.id ? 'on' : ''} onClick={() => setIndustry(i.id)} title={t(i.hint)}>
                              <Icon size={16} />
                              <span>{t(i.name)}</span>
                              {industry === i.id && <Check size={14} className="gx-industry-tick" />}
                            </button>
                          );
                        })}
                      </div>
                      <small className="gx-hint">{t('Picks the starter tables and brief templates. Everything can be changed later.')}</small>
                    </div>
                    <GlassBrand value={brand} onChange={(p) => setBrand({ ...brand, ...p })} />
                    <button type="button" role="checkbox" aria-checked={agency} className={`gx-check ${agency ? 'on' : ''}`} onClick={() => setAgency(!agency)}>
                      <span className="gx-box-tick" aria-hidden="true">
                        {agency && <Check size={12} />}
                      </span>
                      <span>
                        <strong>{t('Our clients should see our brand, not sprint2go’s')}</strong>
                        <small>{t('Clients sign in at your own address (like portal.youragency.com) and see your name and logo, never ours. Change it any time in Settings, Client portal & brand.')}</small>
                      </span>
                    </button>
                  </div>
                </div>
              )}

              {step === 1 && (
                <>
                  <div className="gx-apps">
                    {APPS.map(({ id, name, icon: Icon }) => {
                      const on = apps.includes(id);
                      const locked = id === 'home';
                      return (
                        <div key={id} className="gx-app">
                          <Icon size={16} />
                          <span>{name}</span>
                          {locked ? (
                            <small className="gx-locked">
                              <Lock size={12} /> {t('Always on')}
                            </small>
                          ) : (
                            <button type="button" role="switch" aria-checked={on} aria-label={name} className={`switch ${on ? 'on' : ''}`} onClick={() => setApps((a) => (on ? a.filter((x) => x !== id) : [...a, id]))}>
                              <span />
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className={`fold ${apps.includes('meet') ? 'open' : ''}`} aria-hidden={!apps.includes('meet')}>
                    <div className="fold-in">
                      <div className="gx-cols gx-meet">
                        <div className="gx-col">
                          <p className="gx-label">{t('What should the notetaker keep?')}</p>
                          <div role="radiogroup" className="gx-radios">
                            {radio('audio', keep, setKeep, t('Audio and notes'), t('Recommended'))}
                            {radio('video', keep, setKeep, t('Video too'), t('Beta'))}
                            {radio('notes', keep, setKeep, t('Notes and transcript only'))}
                          </div>
                        </div>
                        <div className="gx-col">
                          <p className="gx-label">{t('Which languages are your meetings in?')}</p>
                          <LanguagePicker value={languages} onChange={setLanguages} />
                          <small className="gx-hint">{t('Transcripts only come out in these. Pick two if people mix them, like Indonesian and English; the first is the main one.')}</small>
                          <small className="gx-hint">{keep === 'video' ? t('Video takes about 1 GB an hour of storage.') : keep === 'audio' ? t('Audio and notes take about 30 MB an hour of storage.') : t('Notes alone take almost no space.')}</small>
                        </div>
                      </div>
                    </div>
                  </div>
                </>
              )}

              {step === 2 && (
                <div className="gx-cols gx-split">
                  <div className="gx-col">
                    {mailOn && (
                      <>
                        <p className="gx-label">{t('Where is your email today?')}</p>
                        <div role="radiogroup" className="gx-radios">
                          {PROVIDERS.map((p) => radio(p.id, provider, setProvider, p.name))}
                        </div>
                      </>
                    )}
                    <p className="gx-label">{t('What should happen to it?')}</p>
                    <div role="radiogroup" className="gx-radios">
                      {SETUPS.map((s) => radio(s.id, setup, setSetup, s.title(), s.tag?.()))}
                    </div>
                    <small className="gx-hint">{SETUPS.find((s) => s.id === setup)?.body(provider)}</small>
                  </div>
                  <div className="gx-col gx-guide">
                    {!mailOn ? (
                      <>
                        <h3>{t('Mail stays off')}</h3>
                        <p className="gx-hint">{t('Chat, Tasks, Calendar and the rest work without it. Turn Mail on any time in Settings, Your apps.')}</p>
                      </>
                    ) : setup === 'mix' ? (
                      <>
                        <div className="segmented sm esg-who">
                          <button type="button" className={mixPart === 'split' ? 'on' : ''} onClick={() => setMixPart('split')}>
                            {t('People on {product} mail', { product: product.name })}
                          </button>
                          <button type="button" className={mixPart === 'keep' ? 'on' : ''} onClick={() => setMixPart('keep')}>
                            {t('People who keep {provider}', { provider: providerName(provider) })}
                          </button>
                        </div>
                        <h3>{mixPart === 'split' ? t('Give people a {domain} mailbox here', { domain: d || t('company') }) : t('Their mail, copied here')}</h3>
                        <EmailSetupGuide mode={mixPart === 'split' ? 'split' : 'forward'} provider={provider} domain={d} first={first.toLowerCase()} company={brand.name} address={myEmail} onVerified={() => setRoutingOk(true)} />
                      </>
                    ) : (
                      <>
                        <h3>{setup === 'hosted' ? t('How the move works') : t('Forward a copy from {provider}', { provider: providerName(provider) })}</h3>
                        <EmailSetupGuide mode={setup === 'hosted' ? 'move' : 'forward'} provider={provider} domain={d} first={first.toLowerCase()} company={brand.name} address={myEmail} />
                      </>
                    )}
                    {mailOn && (!server.on || caps.boosted) && (
                      <>
                        <h3>{t('How your mail goes out')}</h3>
                        <div role="radiogroup" className="gx-radios">
                          {radio('own', route, setRoute, t('{product} mail server', { product: product.name }), t('Included'))}
                          {radio('boosted', route, setRoute, t('Boosted sending'), t('Credits'))}
                        </div>
                        <small className="gx-hint">{route === 'own' ? t('Free. A brand-new domain may land in spam for the first weeks while its reputation builds.') : t('Through Amazon on our account: proven delivery to Gmail and Outlook from day one. Paid per email, from Rp 15.000 per 1,000.')}</small>
                      </>
                    )}
                  </div>
                </div>
              )}

              {step === 3 && (
                <div className="gx-cols gx-split">
                  <div className="gx-col">
                    <p className="gx-label">{t('Where is your calendar?')}</p>
                    <div role="radiogroup" className="gx-radios">
                      {CAL_PICKS.map((c) => (
                        <button
                          key={c.id}
                          type="button"
                          role="radio"
                          aria-checked={cal === c.id}
                          className={`gx-radio ${cal === c.id ? 'on' : ''}`}
                          onClick={() => (setCal(c.id), c.howTo && setHowTo(c.howTo), setError(null))}
                        >
                          {c.id === 'link' ? <Link2 size={16} /> : c.id === 'holidays' ? <Globe size={16} /> : <CalendarDays size={16} />}
                          <span className="gx-radio-text">{c.name()}</span>
                          {c.howTo && <em className="gx-tag">{t('Link for now')}</em>}
                          {c.id === 'holidays' && holidaysOn && <em className="gx-tag">{t(holidayCountry(holidaysOn)?.name ?? holidaysOn)}</em>}
                        </button>
                      ))}
                    </div>
                    {cal !== 'holidays' && (
                      <>
                        <p className="gx-label">{t('What teammates see')}</p>
                        <div role="radiogroup" className="gx-radios">
                          {radio('busy', share, setShare, t('Busy only'), t('Recommended'))}
                          {radio('details', share, setShare, t('Full details'))}
                          {radio('private', share, setShare, t('Nothing'))}
                        </div>
                      </>
                    )}
                  </div>
                  <div className="gx-col gx-guide">
                    {cal === 'holidays' ? (
                      <>
                        <h3>{t('Public holidays for everyone')}</h3>
                        <p className="gx-hint">{t('They show in everyone’s calendar at {company}. Each person can add more countries for themselves.', { company })}</p>
                        <div className="field gx-field">
                          <label>{t('Country')}</label>
                          <Select<string> value={country} onChange={setCountry} label={t('Country')} options={HOLIDAY_COUNTRIES.map((c) => ({ value: c.code, label: t(c.name) }))} />
                        </div>
                        <div className="gx-row-end">
                          {holidaysOn === country ? (
                            <span className="gx-ok">
                              <Check size={14} /> {t('Shown for everyone')}
                            </span>
                          ) : (
                            <button type="button" className="ghost-btn outline sm" onClick={showHolidays}>
                              {t('Show for everyone')}
                            </button>
                          )}
                        </div>
                      </>
                    ) : (
                      <>
                        <h3>{cal === 'link' ? t('A calendar link') : t('{name}, with its link for now', { name: CAL_PICKS.find((c) => c.id === cal)!.name() })}</h3>
                        {cal !== 'link' && <p className="gx-hint">{t('Two-way sync is not ready yet. The private link works today and updates every 30 minutes.')}</p>}
                        <div className="segmented sm">
                          {(Object.keys(HOW_TO) as HowTo[]).map((h) => (
                            <button key={h} type="button" className={howTo === h ? 'on' : ''} onClick={() => setHowTo(h)}>
                              {HOW_TO[h].name}
                            </button>
                          ))}
                        </div>
                        <ol className="gx-howto">
                          {HOW_TO[howTo].steps().map((s, i) => (
                            <li key={i}>
                              <b>{i + 1}</b>
                              <span>{s}</span>
                            </li>
                          ))}
                        </ol>
                        <Fld id="ob-cal-url" label={t('Calendar link')} error={error}>
                          <input id="ob-cal-url" value={calUrl} onChange={(e) => setCalUrl(e.target.value)} placeholder="https://calendar.google.com/calendar/ical/…" autoCapitalize="off" />
                        </Fld>
                        <Fld id="ob-cal-name" label={t('Name')}>
                          <input id="ob-cal-name" value={calName} onChange={(e) => setCalName(e.target.value)} placeholder={t('{name}, Google', { name: first })} />
                        </Fld>
                        <div className="gx-row-end">
                          <small className="gx-hint">{t('The link stays private to you. Teammates never see it.')}</small>
                          <button type="button" className="ghost-btn outline sm" disabled={!/^(https?|webcals?):\/\/[^\s/]+\.[^\s]+/i.test(calUrl.trim()) || busy} onClick={() => void addCalendar()}>
                            {busy ? t('Reading the calendar…') : t('Add calendar')}
                          </button>
                        </div>
                        {calAdded.map((n, i) => (
                          <span key={i} className="gx-ok">
                            <Check size={14} /> {t('{name} added. It updates every 30 minutes.', { name: n })}
                          </span>
                        ))}
                      </>
                    )}
                  </div>
                </div>
              )}

              {step === 4 && (
                <div className="gx-team">
                  <div className={`gx-team-row gx-team-head${setup === 'mix' ? ' mix' : ''}`} aria-hidden="true">
                    <span>{t('Name')}</span>
                    <span>{t('Email')}</span>
                    <span>{t('Role')}</span>
                    {setup === 'mix' && <span>{t('Mailbox')}</span>}
                    <span>{t('Invite link')}</span>
                  </div>
                  <div className={`gx-team-row${setup === 'mix' ? ' mix' : ''}`}>
                    <span className="gx-team-who">
                      <Avatar person={me} size={24} />
                      <strong>{me.name}</strong>
                    </span>
                    <span className="gx-team-mail">{myEmail || me.email}</span>
                    <span className="gx-team-own">{t('Owner')}</span>
                    {setup === 'mix' && <span />}
                    <span className="gx-hint">{t('That is you')}</span>
                  </div>
                  {team.map((x) => (
                    <div key={x.user.id} className={`gx-team-row${setup === 'mix' ? ' mix' : ''}`}>
                      <span className="gx-team-who">
                        <Avatar person={x.user} size={24} />
                        <strong>{x.user.name}</strong>
                      </span>
                      <span className="gx-team-mail">{x.user.email}</span>
                      <Select<Invited['role']> value={x.role} onChange={(v) => setRole(x.user.id, v)} label={t('Role')} options={[{ value: 'member', label: t('Member') }, { value: 'admin', label: t('Admin') }]} />
                      {setup === 'mix' && <span className="gx-hint">{x.where === 'sprint2go' ? t('On {product}', { product: product.name }) : t('Stays on {provider}', { provider: providerName(provider) })}</span>}
                      <span className="gx-team-link">
                        {x.copied ? (
                          <em className="gx-tag ok">{t('Copied')}</em>
                        ) : x.link ? (
                          <button type="button" className="ghost-btn outline sm" onClick={() => copy(x.user.id)}>
                            <Copy size={14} /> {t('Copy link')}
                          </button>
                        ) : (
                          <span className="gx-hint">{x.earlier ? t('Invited') : t('Already signs in')}</span>
                        )}
                        <button type="button" className="icon-btn sm" aria-label={t('Remove {name}', { name: x.user.name })} onClick={() => remove(x.user.id)}>
                          <X size={14} />
                        </button>
                      </span>
                    </div>
                  ))}
                  <form
                    className={`gx-team-row gx-team-new${setup === 'mix' ? ' mix' : ''}`}
                    onSubmit={(e) => {
                      e.preventDefault();
                      void invite();
                    }}
                  >
                    <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} placeholder={t('Full name')} aria-label={t('Full name')} />
                    <input type="email" value={draft.email} onChange={(e) => setDraft({ ...draft, email: e.target.value })} placeholder={d ? t('name@{domain}', { domain: d }) : t('name@company.com')} aria-label={t('Email')} aria-invalid={draftTaken || undefined} />
                    <Select<Invited['role']> value={draft.role} onChange={(v) => setDraft({ ...draft, role: v })} label={t('Role')} options={[{ value: 'member', label: t('Member') }, { value: 'admin', label: t('Admin') }]} />
                    {setup === 'mix' && (
                      <Select<Invited['where']>
                        value={draft.where}
                        onChange={(v) => setDraft({ ...draft, where: v })}
                        label={t('Mailbox')}
                        options={[
                          { value: 'sprint2go', label: t('Mailbox on {product}', { product: product.name }) },
                          { value: 'existing', label: t('Stays on {provider}', { provider: providerName(provider) }) },
                        ]}
                      />
                    )}
                    <button className="ghost-btn outline sm" disabled={!draftOk || busy}>
                      <Plus size={14} /> {t('Add')}
                    </button>
                  </form>
                  {draftTaken && <small className="gx-err">{t('Already has an account.')}</small>}
                  {setup === 'mix' && draft.where === 'sprint2go' && draftEmail && (
                    <small className="gx-hint">
                      {routingOk
                        ? t('Remove their {provider} licence if they have one, or it keeps their mail.', { provider: providerName(provider) })
                        : live
                          ? t('Mail for it arrives once {provider} passes unknown addresses on. Nobody at {provider} may have this address.', { provider: providerLabel(provider) })
                          : t('Mail to this address won’t arrive until the routing check in the email step passes. You can still invite them now.')}
                    </small>
                  )}
                  <div className="gx-team-foot">
                    {allLinks.length > 1 && (
                      <button type="button" className="ghost-btn outline sm" onClick={() => void shareAll()}>
                        <Share2 size={14} /> {allCopied ? t('Copied all links') : t('Copy all links as one message')}
                      </button>
                    )}
                    <small className="gx-hint">
                      {people <= 5
                        ? noTrial
                          ? tn(people, '{n} person: free. Up to 5 people never pay.', '{n} people: free. Up to 5 people never pay.')
                          : tn(people, 'Just you so far. Studio covers 10 people during the trial, and Free covers 5 after it.', '{n} people, you included. Studio covers 10 during the trial, and Free covers 5 after it.')
                        : noTrial
                          ? t('{n} people: more than Free covers, so pick a plan after you start: about {price} a month on {plan}, with your own AI keys. You choose before anything is charged.', { n: people, ...cost })
                          : t('{n} people: after the 14-day trial, about {price} a month on {plan}, with your own AI keys. You choose before anything is charged.', { n: people, ...cost })}
                    </small>
                  </div>
                </div>
              )}

              {step === 5 &&
                (noTrial ? (
                  <div className="gx-cols">
                    <div className="gx-col">
                      <div className="gx-warn" role="note">
                        <TriangleAlert size={16} />
                        <span>
                          <strong>{t('No trial this time.')}</strong>
                          <small>{t(noTrial)}</small>
                        </span>
                      </div>
                      <PlanList items={[t('Every app, for up to 5 people.'), t('AI with your own keys.'), t('5 GB and 2 meeting-bot hours.'), t('Upgrade any time from Plan and billing.')]} />
                    </div>
                  </div>
                ) : (
                  <div className="gx-cols gx-split">
                    <div className="gx-col">
                      <p className="gx-label">{t('How your trial works')}</p>
                      <ol className="gx-timeline">
                        <li className="on">
                          <strong>{t('Today, {date}', { date: fmtDay(new Date().toISOString()) })}</strong>
                          <span>{t('Studio with AI included starts: every app, up to 10 people, the shared AI allowance and a mailbox each.')}</span>
                        </li>
                        <li>
                          <strong>{t('Until then')}</strong>
                          <span>{t('Home shows the end date under Finish setting up, so picking a plan in time is one click.')}</span>
                        </li>
                        <li>
                          <strong>{fmtDay(trialEnds)}</strong>
                          <span>{t('{company} moves to Free unless you pick a plan. Nothing is deleted, and nobody loses their work.', { company })}</span>
                        </li>
                      </ol>
                    </div>
                    <div className="gx-col gx-guide">
                      <h3>{t('Studio, AI included')}</h3>
                      <p className="gx-hint">{t('{price} a month for 10 people, then {extra} each.', { price: rp(PRICES.ai.studio.base), extra: rp(PRICES.ai.studio.extra) })}</p>
                      <PlanList items={[t('Shared AI allowance, no keys.'), t('250 GB, 10 meeting-bot hours each.'), t('A hosted mailbox for everyone.')]} />
                      <h3>{t('Free, after the trial')}</h3>
                      <p className="gx-hint">{t('Rp 0, for up to 5 people.')}</p>
                      <PlanList items={[t('AI with your own keys.'), t('5 GB and 2 meeting-bot hours.'), t('90 days of visible history.')]} />
                    </div>
                  </div>
                ))}
            </TabPane>
          </SmoothHeight>

          {error && step !== 3 && (
            <small className="gx-err gx-step-err" role="alert">
              {error}
            </small>
          )}
          <footer className="gx-step-foot">
            {step > 0 && (
              <button type="button" className="ghost-btn gx-step-back" onClick={() => go(step - 1)}>
                <ArrowLeft size={16} /> {t('Back')}
              </button>
            )}
            <span className="spacer" />
            {steps[step].optional && (
              <button type="button" className="ghost-btn gx-skip" onClick={() => go(step + 1)}>
                {t('Do this later')}
              </button>
            )}
            {step === last && (
              <button type="button" className="ghost-btn gx-plans" onClick={onPlans}>
                {noTrial ? t('See plans') : t('Pick a plan now')}
              </button>
            )}
            <button type="button" className="primary-btn gx-next" disabled={(step === 0 && !companyOk) || (step === 1 && !apps.length) || busy} onClick={() => void next()}>
              {busy && step === 0 ? t('Creating {company}…', { company }) : step === last ? t('Open {company}', { company }) : t('Continue')}
            </button>
          </footer>
        </section>
      </div>
    </AuthFrame>
  );
}

/** Logo and colour, small (board 08.15): the same choices as Settings (an image, an emoji, initials, any colour). */
function GlassBrand({ value, onChange }: { value: Pick<Workspace, 'name' | 'logo' | 'emoji' | 'color'>; onChange: (p: Partial<Workspace>) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [emoji, setEmoji] = useState(!!value.emoji && !value.logo);
  const custom = !WORKSPACE_COLORS.includes(value.color);
  return (
    <div className="field gx-field gx-brand">
      <label>{t('Logo and colour')}</label>
      <div className="gx-brand-row">
        <button type="button" className="gx-brand-logo" onClick={() => input.current?.click()} aria-label={t('Upload a logo')}>
          <WorkspaceLogo ws={{ ...value, name: value.name || '?' }} size={36} />
        </button>
        <button type="button" className="ghost-btn outline sm" onClick={() => input.current?.click()}>
          {t('Upload a logo')}
        </button>
        {value.logo ? (
          <button type="button" className="ghost-btn sm" onClick={() => onChange({ logo: undefined })}>
            {t('Remove')}
          </button>
        ) : value.emoji ? (
          <button type="button" className="ghost-btn sm" onClick={() => (onChange({ emoji: undefined }), setEmoji(false))}>
            {t('Use initials')}
          </button>
        ) : (
          <button type="button" className="ghost-btn sm" aria-expanded={emoji} onClick={() => setEmoji(!emoji)}>
            {t('Use an emoji')}
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          hidden
          onChange={async (e) => {
            const f = e.target.files?.[0];
            if (f) onChange({ logo: await readLogo(f), emoji: undefined });
            e.target.value = '';
          }}
        />
      </div>
      <div className={`fold ${emoji && !value.logo ? 'open' : ''}`} aria-hidden={!(emoji && !value.logo)}>
        <div className="fold-in">
          <div className="gx-emojis">
            {WORKSPACE_EMOJIS.map((em) => (
              <button key={em} type="button" className={value.emoji === em ? 'on' : ''} onClick={() => onChange({ emoji: em, logo: undefined })} aria-label={em}>
                {em}
              </button>
            ))}
            <input
              value={value.logo ? '' : (value.emoji ?? '')}
              onChange={(e) => {
                const v = e.target.value.trim();
                onChange({ emoji: v ? [...v].slice(0, 2).join('') : undefined, logo: undefined });
              }}
              placeholder="😀"
              aria-label={t('Custom emoji')}
              maxLength={4}
            />
          </div>
        </div>
      </div>
      <div className="gx-swatches" role="radiogroup" aria-label={t('Brand colour')}>
        {WORKSPACE_COLORS.map((c) => (
          <button key={c} type="button" role="radio" aria-checked={value.color === c} className={value.color === c ? 'on' : ''} style={{ background: c }} onClick={() => onChange({ color: c })} aria-label={c} />
        ))}
        <label className={`gx-swatch-custom${custom ? ' on' : ''}`} title={t('Custom colour')} style={custom ? { background: value.color } : undefined}>
          {!custom && <Plus size={14} />}
          <input type="color" value={value.color} onChange={(e) => onChange({ color: e.target.value })} aria-label={t('Custom colour')} />
        </label>
      </div>
    </div>
  );
}

const PlanList = ({ items }: { items: string[] }) => (
  <ul className="gx-ticks">
    {items.map((x) => (
      <li key={x}>
        <Check size={16} />
        {x}
      </li>
    ))}
  </ul>
);

function Fld({ id, label, error, hint, children }: { id: string; label: string; error?: string | null; hint?: string; children: React.ReactNode }) {
  return (
    <div className={`field gx-field${error ? ' bad' : ''}`}>
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <small className="gx-err" role="alert">
          {error}
        </small>
      ) : (
        hint && <small className="gx-hint">{hint}</small>
      )}
    </div>
  );
}

