// The Clear glass landing page at /v2 (boards 10.1 to 10.13 in "Sprint2go Design System v2, Clear glass").
// The page at / stays as it is (src/landing/Landing.tsx). Light only, like every landing page here.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowRight,
  Building2,
  Calendar,
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  CircleCheck,
  CirclePause,
  CirclePlay,
  EyeOff,
  FileText,
  FolderOpen,
  Gift,
  Globe,
  HardDrive,
  Hash,
  House,
  Inbox,
  KeyRound,
  Languages,
  Lightbulb,
  ListChecks,
  Lock,
  Mail,
  MailOpen,
  Menu,
  MessagesSquare,
  NotebookPen,
  Palette,
  Plus,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  SquareCheck,
  SquareKanban,
  Table2,
  User,
  UserCheck,
  Users,
  Video,
  X,
  type LucideIcon,
} from 'lucide-react';
import { Wordmark } from '../../components/Logo';
import { ADDONS, PRICES, rp } from '../../data/pricing';
import { caps } from '../../caps';
import type { Track } from '../../types';
import { startLang, type Lang } from '../i18n';
import { COPY, CopyCtx, useCopy } from './copy';

// Every address stays under /v2, so people who start here keep Clear glass.
const SIGNIN = '/v2/signin';
const SIGNUP = '/v2/signup';
const DEMO = '/try';
const DEMO_MEETING = '/try/meet';
const GITHUB = 'https://github.com/aqeeljundiy';
const ELKIYA = 'https://elkiyagroup.com';
const SECTIONS = ['notetaker', 'apps', 'ai', 'clients', 'email', 'pricing', 'faq'] as const;
type Tier = 'free' | 'small' | 'studio' | 'agency';
const TIERS: Tier[] = ['free', 'small', 'studio', 'agency'];
const TIER_NAME: Record<Tier, (l: Lang) => string> = { free: (l) => (l === 'id' ? 'Gratis' : 'Free'), small: () => 'Small', studio: () => 'Studio', agency: () => 'Agency' };

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const signupsOpen = () => caps.signups;

/** The phone layout, under 768 px: the parts that differ are drawn differently, not just squeezed. */
function usePhone() {
  const [phone, setPhone] = useState(() => matchMedia('(max-width: 767px)').matches);
  useEffect(() => {
    const mq = matchMedia('(max-width: 767px)');
    const on = () => setPhone(mq.matches);
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  return phone;
}

/** A segmented switch whose white pill slides to the picked option. */
function Seg<T extends string>({ value, options, onPick, label, wide }: { value: T; options: [T, string][]; onPick: (v: T) => void; label: string; wide?: boolean }) {
  const box = useRef<HTMLDivElement>(null);
  const [pill, setPill] = useState<{ x: number; w: number } | null>(null);
  useLayoutEffect(() => {
    const el = box.current;
    if (!el) return;
    const place = () => {
      const on = el.querySelector<HTMLElement>('button[aria-pressed="true"]');
      if (on) setPill({ x: on.offsetLeft, w: on.offsetWidth });
    };
    place();
    const ro = new ResizeObserver(place);
    ro.observe(el);
    return () => ro.disconnect();
  }, [value, options.map((o) => o[1]).join('|')]);
  return (
    <div ref={box} className={`gl-seg${wide ? ' wide' : ''}`} role="group" aria-label={label}>
      {pill && <span className="gl-seg-pill" style={{ transform: `translateX(${pill.x}px)`, width: pill.w }} aria-hidden="true" />}
      {options.map(([v, text]) => (
        <button key={v} type="button" aria-pressed={v === value} onClick={() => onPick(v)}>
          {text}
        </button>
      ))}
    </div>
  );
}

function LangSwitch() {
  const { lang, setLang, c } = useCopy();
  return <Seg label={c.nav.lang} value={lang} options={[['en', 'EN'], ['id', 'ID']]} onPick={setLang} />;
}

/** Invite-only (caps.signups off): every Start free trial becomes Sign in, like the page at /. */
function useStart(href: string = SIGNUP): [string, string] {
  const { c } = useCopy();
  return signupsOpen() ? [href, c.cta.start] : [SIGNIN, c.nav.signin];
}
function StartButton({ big, href = SIGNUP, block, quiet }: { big?: boolean; href?: string; block?: boolean; quiet?: boolean }) {
  const [to, label] = useStart(href);
  return (
    <a className={`gl-btn ${quiet ? 'quiet' : 'blue'}${big ? ' big' : ''}${block ? ' block' : ''}`} href={to}>
      {label}
      {!quiet && <ArrowRight size={16} aria-hidden="true" />}
    </a>
  );
}
function DemoButton({ big, block }: { big?: boolean; block?: boolean }) {
  const { c } = useCopy();
  return (
    <a className={`gl-btn white${big ? ' big' : ''}${block ? ' block' : ''}`} href={DEMO}>
      <CirclePlay size={16} aria-hidden="true" />
      {c.cta.demo}
    </a>
  );
}

/* ---------- nav and the phone menu ---------- */

function Nav() {
  const { c } = useCopy();
  const [scrolled, setScrolled] = useState(false);
  const [menu, setMenu] = useState<'closed' | 'open' | 'leaving'>('closed');
  useEffect(() => {
    const on = () => setScrolled(scrollY > 8);
    on();
    addEventListener('scroll', on, { passive: true });
    return () => removeEventListener('scroll', on);
  }, []);
  const close = () => {
    if (menu !== 'open') return;
    if (reduced()) return setMenu('closed');
    setMenu('leaving');
    setTimeout(() => setMenu('closed'), 180);
  };
  useEffect(() => {
    if (menu === 'closed') return;
    const key = (e: KeyboardEvent) => e.key === 'Escape' && close();
    document.documentElement.classList.add('gl-locked');
    addEventListener('keydown', key);
    return () => (document.documentElement.classList.remove('gl-locked'), removeEventListener('keydown', key));
  });
  return (
    <>
      <header className={`gl-nav${scrolled ? ' scrolled' : ''}`}>
        <div className="gl-wrap gl-nav-in">
          <a className="gl-logo" href="/v2" aria-label="Sprint2go">
            <Wordmark height={22} />
          </a>
          <nav className="gl-links" aria-label="Sprint2go">
            {SECTIONS.map((s) => (
              <a key={s} href={`#${s}`}>
                {c.nav[s]}
              </a>
            ))}
          </nav>
          <div className="gl-nav-end">
            <span className="gl-desk">
              <LangSwitch />
            </span>
            <a className="gl-signin" href={SIGNIN}>
              {c.nav.signin}
            </a>
            {signupsOpen() && (
              <span className="gl-desk">
                <StartButton />
              </span>
            )}
            <button type="button" className="gl-menu-btn" aria-label={c.nav.open} aria-expanded={menu === 'open'} onClick={() => setMenu('open')}>
              <Menu size={20} />
            </button>
          </div>
        </div>
      </header>
      {menu !== 'closed' && (
        <div className={`gl-sheet${menu === 'leaving' ? ' is-leaving' : ''}`} role="dialog" aria-modal="true" aria-label={c.nav.open}>
          <div className="gl-sheet-top">
            <Wordmark height={22} />
            <button type="button" className="gl-menu-btn" aria-label={c.nav.close} onClick={close} autoFocus>
              <X size={20} />
            </button>
          </div>
          <nav className="gl-sheet-links">
            {SECTIONS.map((s) => (
              <a key={s} href={`#${s}`} onClick={close}>
                {c.nav[s]}
                <ChevronRight size={20} aria-hidden="true" />
              </a>
            ))}
          </nav>
          <div className="gl-sheet-lang">
            <span>{c.nav.lang}</span>
            <LangSwitch />
          </div>
          <div className="gl-sheet-foot">
            {/* Invite-only: Sign in is the one button, in blue. */}
            {signupsOpen() && <StartButton block big />}
            <a className={`gl-btn ${signupsOpen() ? 'white' : 'blue'} block big`} href={SIGNIN}>
              {c.nav.signin}
            </a>
          </div>
        </div>
      )}
    </>
  );
}

/** Phones: "14 days free" rides at the bottom once the hero's buttons scroll away; it stays out of pricing and the end. */
function StickyBar({ hide }: { hide: boolean }) {
  const { c } = useCopy();
  if (!signupsOpen()) return null;
  return (
    <div className={`gl-sticky${hide ? '' : ' on'}`} aria-hidden={hide}>
      <div>
        <b>{c.cta.stickyH}</b>
        <span>{c.cta.stickyP}</span>
      </div>
      <a className="gl-btn blue" href={SIGNUP} tabIndex={hide ? -1 : undefined}>
        {c.cta.start}
      </a>
    </div>
  );
}

/* ---------- small parts the pictures share (pictures only: aria-hidden, nothing in them is clickable) ---------- */

const Face = ({ who, tone = 0 }: { who: string; tone?: number }) => (
  <span className={`gl-face t${tone}`} aria-hidden="true">
    {who}
  </span>
);
const Tag = ({ children, tone }: { children: ReactNode; tone?: 'ok' | 'blue' }) => <span className={`gl-tag${tone ? ` ${tone}` : ''}`}>{children}</span>;
const FakeBtn = ({ children, dark }: { children: ReactNode; dark?: boolean }) => <span className={`gl-fake${dark ? ' dark' : ''}`}>{children}</span>;

function Points({ list, icons }: { list: [string, string][]; icons: LucideIcon[] }) {
  return (
    <ul className="gl-points">
      {list.map(([h, p], i) => {
        const Icon = icons[i];
        return (
          <li key={h}>
            <span className="gl-point-icon" aria-hidden="true">
              <Icon size={16} />
            </span>
            <div>
              <b>{h}</b>
              <span>{p}</span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

function Head({ h, p, center }: { h: string; p: string; center?: boolean }) {
  return (
    <div className={`gl-head${center ? ' center' : ''}`}>
      <h2>{h}</h2>
      <p>{p}</p>
    </div>
  );
}

/* ---------- 10.1 hero and proof ---------- */

const RAIL: [LucideIcon, string][] = [[House, 'Home'], [Mail, 'Mail'], [MessagesSquare, 'Chat'], [Calendar, 'Calendar'], [SquareCheck, 'Tasks'], [Video, 'Meetings'], [FolderOpen, 'More']];

function MeetingsPicture() {
  const { c } = useCopy();
  const m = c.meet;
  return (
    <div className="gl-shot" aria-hidden="true">
      <div className="gl-shot-top">
        <span className="gl-shot-co">
          <span className="gl-mini-mark">R</span>
          {m.company}
        </span>
        <span className="gl-shot-search">
          <Search size={12} />
          {m.search}
        </span>
        <span className="gl-shot-ai">
          <Sparkles size={12} />
          Ask AI
        </span>
      </div>
      <div className="gl-shot-body">
        <div className="gl-shot-rail">
          {RAIL.map(([Icon, label]) => (
            <span key={label} className={label === 'Meetings' ? 'on' : ''}>
              <Icon size={14} />
              {label}
            </span>
          ))}
        </div>
        <div className="gl-shot-side">
          <b>Meetings</b>
          <span className="gl-shot-new">
            <Plus size={12} />
            {m.side[0]}
          </span>
          <span>
            {m.side[1]} <i>3</i>
          </span>
          <span>{m.side[2]}</span>
          <span>{m.side[3]}</span>
          <span>
            {m.side[4]} <i>3</i>
          </span>
          <small>{m.today}</small>
          {m.list.map((x, i) => (
            <span key={x} className={i === 0 ? 'on' : ''}>
              {x}
            </span>
          ))}
        </div>
        <div className="gl-shot-main">
          <div className="gl-shot-title">
            <div>
              <b>{m.title}</b>
              <span>{m.when}</span>
            </div>
            <FakeBtn dark>
              <Send size={12} />
              {m.recap}
            </FakeBtn>
          </div>
          <div className="gl-shot-tabs">
            {m.tabs.map((x, i) => (
              <span key={x} className={i === 0 ? 'on' : ''}>
                {x}
                {i === 3 && <i>3</i>}
              </span>
            ))}
          </div>
          <div className="gl-shot-cols">
            <div className="gl-shot-col">
              <div className="gl-shot-card">
                <b>{m.summary}</b>
                <p>{m.summaryText}</p>
              </div>
              <div className="gl-shot-card">
                <b>{m.decisions}</b>
                {m.decided.map((d) => (
                  <span key={d} className="gl-shot-check">
                    <CircleCheck size={12} />
                    {d}
                  </span>
                ))}
              </div>
            </div>
            <div className="gl-shot-col">
              <ActionItems compact />
              <Transcript compact />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function Hero() {
  const { c } = useCopy();
  return (
    <section className="gl-hero">
      <div className="gl-wrap gl-hero-in">
        <div className="gl-hero-text">
          <span className="gl-chip">
            {signupsOpen() ? <Gift size={16} aria-hidden="true" /> : <MailOpen size={16} aria-hidden="true" />}
            {signupsOpen() ? c.hero.chip : c.hero.closedChip}
          </span>
          <h1>{c.hero.h}</h1>
          <p className="gl-lead">{c.hero.p}</p>
          <div className="gl-actions" data-hero-actions>
            <StartButton big />
            <DemoButton big />
          </div>
          <p className="gl-fine">{signupsOpen() ? c.hero.fine : c.hero.closedFine}</p>
        </div>
        <div className="gl-hero-pic">
          <MeetingsPicture />
        </div>
      </div>
      <Proof />
    </section>
  );
}

const WORKS = ['Google Meet', 'Zoom', 'Gmail', 'Microsoft 365', 'Outlook', 'WhatsApp Business', 'Claude', 'ChatGPT'];
const FACT_ICONS: LucideIcon[] = [Building2, Receipt, Languages, FileText];
function Proof() {
  const { c } = useCopy();
  return (
    <div className="gl-wrap gl-proof">
      <p>{c.proof.h}</p>
      <ul className="gl-works">
        {WORKS.map((w) => (
          <li key={w}>{w}</li>
        ))}
      </ul>
      <ul className="gl-facts">
        {c.proof.facts.map((f, i) => {
          const Icon = FACT_ICONS[i];
          return (
            <li key={f}>
              <Icon size={14} aria-hidden="true" />
              {f}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

/* ---------- 10.2 notetaker ---------- */

function ActionItems({ compact }: { compact?: boolean }) {
  const { c } = useCopy();
  const n = c.note;
  const faces: [string, number][] = [['DP', 1], ['RH', 2], ['JW', 3]];
  return (
    <div className={`gl-card gl-items${compact ? ' compact' : ''}`}>
      <div className="gl-card-head">
        <b>{n.itemsH}</b>
        <Tag tone="ok">{n.itemsTag}</Tag>
      </div>
      {n.items.map(([t, s], i) => (
        <div key={t} className="gl-item">
          <span className="gl-ring" />
          <div>
            <b>{t}</b>
            <span>{s}</span>
          </div>
          {!compact && <Tag tone="ok">{n.inTasks}</Tag>}
          <Face who={faces[i][0]} tone={faces[i][1]} />
        </div>
      ))}
      {!compact && (
        <div className="gl-items-foot">
          <span>
            <CircleCheck size={14} />
            {n.recapDone}
          </span>
          <FakeBtn>{n.openTasks}</FakeBtn>
        </div>
      )}
    </div>
  );
}

function Transcript({ compact }: { compact?: boolean }) {
  const { c } = useCopy();
  return (
    <div className={`gl-card gl-transcript${compact ? ' compact' : ''}`}>
      <div className="gl-card-head">
        <b>{c.note.transcript}</b>
        <span className="gl-muted">{c.note.langs}</span>
      </div>
      <div className="gl-said">
        <Face who="DP" tone={1} />
        <div>
          <b>
            Dina Pratama <small>10:12</small>
          </b>
          <span>Untuk launch kita mundur ke 8 Januari ya, biar QA aman.</span>
        </div>
      </div>
      <div className="gl-said">
        <Face who="SW" tone={4} />
        <div>
          <b>
            Sari Wulandari, Lestari Coffee <small>10:13</small>
          </b>
          <span>Okay, tapi menu photos harus ready by Friday.</span>
        </div>
      </div>
    </div>
  );
}

function Notetaker() {
  const { c } = useCopy();
  const n = c.note;
  return (
    <section id="notetaker" className="gl-sec">
      <div className="gl-wrap gl-split">
        <div className="gl-split-text">
          <Head h={n.h} p={n.p} />
          <Points list={n.points as [string, string][]} icons={[Video, Languages, ListChecks, Send]} />
          <div className="gl-actions">
            <StartButton />
            <a className="gl-link" href={DEMO_MEETING}>
              {n.demo}
              <ArrowRight size={14} aria-hidden="true" />
            </a>
          </div>
        </div>
        <div className="gl-split-pic gl-stack" aria-hidden="true">
          <div className="gl-card gl-join">
            <span className="gl-join-icon">
              <Video size={16} />
            </span>
            <div>
              <b>{n.joinT}</b>
              <span>{n.joinP}</span>
            </div>
            <Tag tone="blue">{n.joinTag}</Tag>
          </div>
          <ActionItems />
          <Transcript />
        </div>
      </div>
    </section>
  );
}

/* ---------- 10.3 apps ---------- */

const APP_ICONS: Record<string, LucideIcon> = { Mail, Chat: MessagesSquare, Meetings: Video, Tasks: SquareCheck, Calendar, Tables: Table2, Projects: Building2, Drive: HardDrive, Notes: NotebookPen, Home: House, People: Users, Vault: KeyRound };
const GRID = ['Home', 'Mail', 'Chat', 'Calendar', 'Tasks', 'Meetings', 'Projects', 'Notes', 'Drive', 'Tables', 'People', 'Vault'];

function QuickAdd() {
  const { c } = useCopy();
  const a = c.apps;
  return (
    <div className="gl-card gl-quick" aria-hidden="true">
      <b className="gl-card-title">{a.quickH}</b>
      <span className="gl-muted">{a.quickP}</span>
      <div className="gl-quick-field">
        <Plus size={14} />
        Kirim invoice ke Lestari besok jam 3 sore @Dina
      </div>
      <div className="gl-quick-foot">
        <span className="gl-found">
          <Calendar size={12} />
          {a.quickWhen}
        </span>
        <span className="gl-found">
          <Building2 size={12} />
          Lestari Coffee
        </span>
        <span className="gl-found">
          <User size={12} />
          Dina Pratama
        </span>
        <FakeBtn dark>{a.quickAdd}</FakeBtn>
      </div>
    </div>
  );
}

function Apps({ phone }: { phone: boolean }) {
  const { c } = useCopy();
  const a = c.apps;
  return (
    <section id="apps" className="gl-sec">
      <div className="gl-wrap">
        <Head h={a.h} p={a.p} />
        {phone ? (
          <ul className="gl-grid" aria-label={a.h}>
            {GRID.map((name) => {
              const Icon = APP_ICONS[name];
              return (
                <li key={name}>
                  <span className="gl-grid-icon" aria-hidden="true">
                    <Icon size={16} />
                  </span>
                  {name}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="gl-groups">
            {a.groups.map(([h, apps]) => (
              <div key={h} className="gl-card gl-group">
                <b className="gl-card-title">{h}</b>
                {apps.map(([name, line]) => {
                  const Icon = APP_ICONS[name];
                  return (
                    <div key={name} className="gl-app">
                      <span className="gl-app-icon" aria-hidden="true">
                        <Icon size={14} />
                      </span>
                      <div>
                        <b>{name}</b>
                        <span>{line}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        )}
        <div className="gl-pair">
          <QuickAdd />
          {!phone && (
            <div className="gl-card gl-vault" aria-hidden="true">
              <b className="gl-card-title">{a.vaultH}</b>
              <span className="gl-muted">{a.vaultP}</span>
              {a.vault.map(([t, s], i) => (
                <div key={t} className="gl-row">
                  <span className="gl-app-icon">
                    <KeyRound size={14} />
                  </span>
                  <div>
                    <b>{t}</b>
                    <span>{s}</span>
                  </div>
                  {i === 0 ? (
                    <span className="gl-code">
                      482 913 <EyeOff size={14} />
                    </span>
                  ) : (
                    <Lock size={14} className="gl-muted" />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

/* ---------- 10.4 AI ---------- */

function AI() {
  const { c } = useCopy();
  const a = c.ai;
  return (
    <section id="ai" className="gl-sec">
      <div className="gl-wrap gl-split flip">
        <div className="gl-split-pic gl-stack" aria-hidden="true">
          <div className="gl-card gl-ask">
            <div className="gl-card-head">
              <b className="gl-ai-name">
                <Sparkles size={14} />
                {a.ask}
              </b>
              <span className="gl-muted">
                Rimba Group <X size={14} />
              </span>
            </div>
            <p className="gl-bubble">Apa saja yang disetujui Lestari Coffee bulan ini?</p>
            <p className="gl-answer">Tiga hal. Budget iklan Januari Rp 45.000.000, foto menu baru paling lambat Jumat 25 Desember, dan launch mundur ke 8 Januari.</p>
            <div className="gl-sources">
              {a.sources.map((s, i) => {
                const Icon = [Video, Mail, SquareCheck][i];
                return (
                  <span key={s} className="gl-found">
                    <Icon size={12} />
                    {s}
                  </span>
                );
              })}
            </div>
            <div className="gl-ask-field">
              {a.placeholder}
              <Send size={14} />
            </div>
          </div>
          <div className="gl-card gl-use">
            <b className="gl-card-title">{a.useH}</b>
            <div className="gl-row">
              <span className="gl-app-icon claude">C</span>
              <div>
                <b>Claude</b>
                <span>{a.claudeP}</span>
              </div>
              <Tag tone="ok">{a.connected}</Tag>
            </div>
            <div className="gl-row">
              <span className="gl-app-icon">G</span>
              <div>
                <b>ChatGPT</b>
                <span>{a.chatgptP}</span>
              </div>
              <FakeBtn>{a.connect}</FakeBtn>
            </div>
          </div>
        </div>
        <div className="gl-split-text">
          <Head h={a.h} p={a.p} />
          <Points list={a.points as [string, string][]} icons={[Sparkles, Lightbulb, MailOpen, KeyRound]} />
        </div>
      </div>
    </section>
  );
}

/* ---------- 10.5 clients and guests ---------- */

function Clients() {
  const { c } = useCopy();
  const k = c.clients;
  const brand = rp(ADDONS.branding.price);
  const points = k.points.map(([h, p]) => [h, typeof p === 'function' ? p(brand) : p] as [string, string]);
  return (
    <section id="clients" className="gl-sec">
      <div className="gl-wrap gl-split">
        <div className="gl-split-text">
          <Head h={k.h} p={k.p} />
          <Points list={points} icons={[UserCheck, CircleCheck, MessagesSquare, Palette]} />
        </div>
        <div className="gl-split-pic gl-stack" aria-hidden="true">
          <div className="gl-card gl-portal">
            <span className="gl-address">
              <Lock size={12} />
              portal.rimbagroup.co.id
            </span>
            <div className="gl-row">
              <span className="gl-mini-mark big">R</span>
              <div>
                <b>Rimba Group</b>
                <span>{k.shared}</span>
              </div>
            </div>
            <small className="gl-label">{k.needs}</small>
            <div className="gl-row">
              <span className="gl-app-icon warm">
                <Receipt size={14} />
              </span>
              <div>
                <b>{k.approveT}</b>
                <span>{k.approveP}</span>
              </div>
              <FakeBtn dark>{k.approve}</FakeBtn>
            </div>
            <div className="gl-row">
              <span className="gl-app-icon blue">
                <FileText size={14} />
              </span>
              <div>
                <b>{k.briefT}</b>
                <span>{k.briefP}</span>
              </div>
              <FakeBtn>{k.open}</FakeBtn>
            </div>
          </div>
          <div className="gl-card gl-chan">
            <div className="gl-card-head">
              <b>#lestari-coffee</b>
              <Tag>{k.guests}</Tag>
            </div>
            <div className="gl-said">
              <Face who="SW" tone={4} />
              <div>
                <b>
                  Sari Wulandari <Tag>WhatsApp</Tag> <small>10:24</small>
                </b>
                <span>Mas, foto menunya bisa dikirim Jumat ya?</span>
              </div>
            </div>
            <div className="gl-said">
              <Face who="DP" tone={1} />
              <div>
                <b>
                  Dina Pratama <small>10:31</small>
                </b>
                <span>Bisa. Jumat pagi kami kirim.</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}

/* ---------- 10.6 keep or move your email ---------- */

function Email() {
  const { c } = useCopy();
  const e = c.email;
  const importIcons: LucideIcon[] = [Hash, HardDrive, SquareKanban, Mail];
  return (
    <section id="email" className="gl-sec">
      <div className="gl-wrap">
        <Head h={e.h} p={e.p} center />
        <div className="gl-pair" aria-hidden="true">
          <div className="gl-card">
            <b className="gl-card-title">{e.keepH}</b>
            <span className="gl-muted gl-desk-only">{e.keepP}</span>
            {e.keep.map(([t, s], i) => (
              <div key={t} className="gl-row">
                <span className="gl-app-icon">{i === 0 ? <Mail size={14} /> : <Users size={14} />}</span>
                <div>
                  <b>{t}</b>
                  <span>{s}</span>
                </div>
                {i === 0 && <Tag tone="ok">{e.connected}</Tag>}
              </div>
            ))}
          </div>
          <div className="gl-card">
            <b className="gl-card-title">{e.moveH}</b>
            <span className="gl-muted gl-desk-only">{e.moveP}</span>
            {e.move.map(([t, s], i) => (
              <div key={t} className="gl-row">
                <span className="gl-app-icon">{i === 0 ? <Globe size={14} /> : <Inbox size={14} />}</span>
                <div>
                  <b>{t}</b>
                  <span>{s}</span>
                </div>
                <Tag tone="ok">{i === 0 ? e.verified : e.done}</Tag>
              </div>
            ))}
          </div>
        </div>
        <div className="gl-card gl-imports" aria-hidden="true">
          <b className="gl-card-title">{e.importH}</b>
          <div className="gl-imports-grid">
            {e.imports.map(([t, s], i) => {
              const Icon = importIcons[i];
              return (
                <div key={t} className="gl-row">
                  <span className="gl-app-icon">
                    <Icon size={14} />
                  </span>
                  <div>
                    <b>{t}</b>
                    <span>{s}</span>
                  </div>
                  <FakeBtn>{e.import}</FakeBtn>
                </div>
              );
            })}
          </div>
        </div>
        <div className="gl-toast" aria-hidden="true">
          <Check size={14} />
          <span>{e.toast}</span>
          <b>{e.undo}</b>
        </div>
      </div>
    </section>
  );
}

/* ---------- 10.7 pricing ---------- */

function Pricing({ phone }: { phone: boolean }) {
  const { c, lang } = useCopy();
  const p = c.pricing;
  const f = p.feat;
  const [track, setTrack] = useState<Track>('ai');
  const [cycle, setCycle] = useState<'monthly' | 'yearly'>('monthly');
  const [pick, setPick] = useState<Tier>('studio');
  const y = cycle === 'yearly';
  const per = (n: number) => rp(y ? n * 10 : n);
  const ai = track === 'ai';
  const hours = ai ? 10 : 4; // meetHours() in src/data/pricing.ts
  const brand = per(ADDONS.branding.price);
  const feats: Record<Tier, string[]> = {
    free: [f.everyTeam, f.ownKeys, f.history, f.freeRoom, f.oneGuest],
    small: [f.everyApp, ai ? f.shared : f.ownKeys, f.hours(hours), f.perGB, f.guests],
    studio: [f.everyApp, ai ? f.shared : f.ownKeys, f.hours(hours), f.studioGB, f.guests],
    agency: [f.everything, f.agencyGB, f.rules, f.hours(hours), f.guests],
  };
  const signup = (tier: Tier) => `${SIGNUP}?plan=${tier}&ai=${ai ? 'included' : 'own'}`;
  const shown = phone ? [pick] : TIERS;
  const addons = [ADDONS.mailboxes.price, ADDONS.storage50.price, ADDONS.meetHours10.price, ADDONS.branding.price].map(rp);
  const addonIcons: LucideIcon[] = [Mail, HardDrive, Video, Palette];
  return (
    <section id="pricing" className="gl-sec" data-pricing>
      <div className="gl-wrap">
        <Head h={p.h} p={p.p} center />
        <div className="gl-switches">
          <Seg label={p.inc} value={track} options={[['ai', p.inc], ['own', p.own]]} onPick={setTrack} />
          <Seg label={p.monthly} value={cycle} options={[['monthly', p.monthly], ['yearly', p.yearly]]} onPick={setCycle} />
          {phone && <Seg wide label={p.plans} value={pick} options={TIERS.map((t) => [t, TIER_NAME[t](lang)] as [Tier, string])} onPick={setPick} />}
        </div>
        <div className="gl-prices">
          {shown.map((tier) => {
            const price = tier === 'free' ? null : PRICES[track][tier];
            const studio = tier === 'studio';
            return (
              <div key={tier} className={`gl-price${studio ? ' hl' : ''}`}>
                <div className="gl-price-name">
                  <b>{TIER_NAME[tier](lang)}</b>
                  {studio && <span className="gl-tag">{p.trialPlan}</span>}
                </div>
                <div className="gl-amount">
                  <b>{price ? per(price.base) : 'Rp 0'}</b>
                  {!price ? (
                    <span>
                      {p.free1}
                      <br />
                      {p.free2}
                    </span>
                  ) : price.perPerson ? (
                    <span>
                      {p.perPerson(y)}
                      <br />
                      {p.small2}
                    </span>
                  ) : (
                    <span>
                      {p.team1(price.included, y)}
                      <br />
                      {p.team2(per(price.extra))}
                    </span>
                  )}
                </div>
                <span className="gl-then">
                  <Gift size={14} aria-hidden="true" />
                  {p.then(TIER_NAME[tier](lang))}
                </span>
                {signupsOpen() && (
                  <a className={`gl-btn ${studio ? 'blue' : 'white'} block`} href={signup(tier)}>
                    {c.cta.start}
                  </a>
                )}
                <ul className="gl-feats">
                  {feats[tier].map((x) => (
                    <li key={x}>
                      <Check size={14} aria-hidden="true" />
                      {x}
                    </li>
                  ))}
                </ul>
                <span className="gl-brandline">
                  <Palette size={14} aria-hidden="true" />
                  {tier === 'free' ? p.brandFree : p.brand(brand, y)}
                </span>
              </div>
            );
          })}
        </div>
        <div className="gl-card gl-biz">
          <span className="gl-app-icon big" aria-hidden="true">
            <Building2 size={16} />
          </span>
          <div>
            <b>{p.bizH(per(PRICES[track].business.base), y)}</b>
            <span>{p.bizP}</span>
          </div>
          <StartButton quiet href={signup('studio')} />
        </div>
        {phone ? (
          <>
            <div className="gl-card gl-list">
              <b className="gl-card-title">{p.fairH}</b>
              {p.fair.map((x, i) => {
                const Icon = [UserCheck, CirclePause, ShieldCheck, CalendarRange][i];
                return (
                  <span key={x} className="gl-list-row">
                    <Icon size={16} aria-hidden="true" />
                    {x}
                  </span>
                );
              })}
            </div>
            <div className="gl-card gl-list">
              <b className="gl-card-title">{p.addonsH}</b>
              {p.addons.map((x, i) => {
                const Icon = addonIcons[i];
                return (
                  <span key={x} className="gl-list-row">
                    <Icon size={16} aria-hidden="true" />
                    {x}
                    <b>{addons[i]}</b>
                  </span>
                );
              })}
            </div>
          </>
        ) : (
          <>
            <ul className="gl-fair">
              {p.fair.map((x, i) => {
                const Icon = [UserCheck, CirclePause, ShieldCheck, CalendarRange][i];
                return (
                  <li key={x}>
                    <Icon size={16} aria-hidden="true" />
                    {x}
                  </li>
                );
              })}
            </ul>
            <p className="gl-addons">{p.addonsLine(addons)}</p>
          </>
        )}
      </div>
    </section>
  );
}

/* ---------- 10.8 FAQ ---------- */

function Faq({ phone }: { phone: boolean }) {
  const { c } = useCopy();
  const q = c.faq;
  const qa = q.qa.map(([h, a], i) => [h, i === 12 && !caps.desktopUrl ? q.appsNoDesktop : a] as [string, string]);
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const [all, setAll] = useState(false);
  const toggle = (i: number) => setOpen((s) => (s.has(i) ? new Set([...s].filter((x) => x !== i)) : new Set([...s, i])));
  const answer = (i: number, a: string) =>
    i === 13 ? (
      <>
        {a}{' '}
        <a href={GITHUB} target="_blank" rel="noreferrer">
          GitHub
        </a>
      </>
    ) : (
      a
    );
  return (
    <section id="faq" className="gl-sec">
      <div className="gl-wrap gl-faq">
        <div className="gl-faq-side">
          <h2>{q.h}</h2>
          <p>{q.p}</p>
          <a className="gl-link" href={DEMO}>
            {c.cta.demo}
            <ArrowRight size={14} aria-hidden="true" />
          </a>
        </div>
        {phone ? (
          <div className="gl-card gl-faq-list">
            {qa.map(([h, a], i) => (
              <div key={h} className={`gl-qa fold-wrap${i >= 7 && !all ? ' gone' : ''}`} id={i === 8 ? 'faq-vault' : undefined}>
                <h3>
                  <button type="button" aria-expanded={open.has(i)} onClick={() => toggle(i)}>
                    {h}
                    <ChevronDown size={16} className={`rot-chev down${open.has(i) ? ' open' : ''}`} aria-hidden="true" />
                  </button>
                </h3>
                <div className={`fold${open.has(i) ? ' open' : ''}`}>
                  <div>
                    <p>{answer(i, a)}</p>
                  </div>
                </div>
              </div>
            ))}
            <button type="button" className="gl-more" onClick={() => setAll(!all)}>
              {all ? q.fewer : q.more(qa.length - 7)}
              <ChevronDown size={16} className={`rot-chev down${all ? ' open' : ''}`} aria-hidden="true" />
            </button>
          </div>
        ) : (
          <div className="gl-faq-cols">
            {[qa.slice(0, 7), qa.slice(7)].map((col, k) => (
              <div key={k} className="gl-card gl-faq-list">
                {col.map(([h, a], j) => (
                  <div key={h} className="gl-qa" id={k * 7 + j === 8 ? 'faq-vault' : undefined}>
                    <h3>{h}</h3>
                    <p>{answer(k * 7 + j, a)}</p>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}

/* ---------- 10.9 the end ---------- */

function Final() {
  const { c } = useCopy();
  return (
    <section className="gl-sec gl-final-sec" data-final>
      <div className="gl-wrap">
        <div className="gl-card gl-final">
          <h2>{signupsOpen() ? c.final.h : c.final.closedH}</h2>
          <p>{signupsOpen() ? c.final.p : c.final.closedP}</p>
          <div className="gl-actions center">
            <StartButton big />
            <DemoButton big />
          </div>
          <p className="gl-fine">{signupsOpen() ? c.final.fine : c.final.closedFine}</p>
        </div>
      </div>
    </section>
  );
}

function Footer() {
  const { c } = useCopy();
  const f = c.foot;
  return (
    <footer className="gl-foot">
      <div className="gl-wrap">
        <div className="gl-foot-cols">
          <div className="gl-foot-about">
            <Wordmark height={20} />
            <p>{f.about}</p>
          </div>
          <div>
            <b>{f.product}</b>
            <a href="#notetaker">{c.nav.notetaker}</a>
            <a href="#apps">{c.nav.apps}</a>
            <a href="#ai">{c.nav.ai}</a>
            <a href="#pricing">{c.nav.pricing}</a>
            <a href={DEMO}>{f.demo}</a>
            {caps.desktopUrl && <a href={caps.desktopUrl}>{f.desktop}</a>}
          </div>
          <div>
            <b>{f.company}</b>
            <a href={ELKIYA} target="_blank" rel="noreferrer">
              {f.elkiya}
            </a>
            <a href={GITHUB} target="_blank" rel="noreferrer">
              {f.github}
            </a>
            <a href="#faq-vault">{f.vault}</a>
          </div>
        </div>
        <div className="gl-foot-end">
          <span>{f.rights}</span>
          <LangSwitch />
        </div>
      </div>
    </footer>
  );
}

/* ---------- the page ---------- */

function Page() {
  const phone = usePhone();
  const [hideBar, setHideBar] = useState(true);
  useEffect(() => {
    if (!phone) return;
    // The bar shows once the hero's buttons have scrolled away, and hides over pricing (every card has its own button)
    // and the final call to action.
    const on = (sel: string) => {
      const r = document.querySelector(sel)?.getBoundingClientRect();
      return !!r && r.top < innerHeight && r.bottom > 0;
    };
    // Three measurements per scroll; React skips the render when the answer is the same.
    const check = () => {
      const hero = document.querySelector('[data-hero-actions]')?.getBoundingClientRect();
      setHideBar(!hero || hero.bottom > 0 || on('[data-pricing]') || on('[data-final]'));
    };
    check();
    addEventListener('scroll', check, { passive: true });
    addEventListener('resize', check);
    return () => (removeEventListener('scroll', check), removeEventListener('resize', check));
  }, [phone]);
  return (
    <>
      <Nav />
      <main>
        <Hero />
        <Notetaker />
        <Apps phone={phone} />
        <AI />
        <Clients />
        <Email />
        <Pricing phone={phone} />
        <Faq phone={phone} />
        <Final />
      </main>
      <Footer />
      {phone && <StickyBar hide={hideBar} />}
    </>
  );
}

export function GlassLanding() {
  const [lang, setLangState] = useState<Lang>(startLang);
  const setLang = (l: Lang) => {
    setLangState(l);
    try {
      localStorage.setItem('s2g-lang', l);
    } catch {
      /* storage blocked: the choice lasts this visit */
    }
  };
  const c = COPY[lang];
  useEffect(() => {
    document.documentElement.lang = lang;
    document.title = c.title;
  }, [lang, c]);
  return (
    <CopyCtx.Provider value={{ lang, c, setLang }}>
      <Page />
    </CopyCtx.Provider>
  );
}
