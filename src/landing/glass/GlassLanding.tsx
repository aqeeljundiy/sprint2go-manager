// The Clear glass landing page at /v2 (boards 10.1 to 10.13 in "Sprint2go Design System v2, Clear glass").
// The page at / stays as it is (src/landing/Landing.tsx). Light only, like every landing page here.
import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import {
  ArrowDown,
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
  Gift,
  Globe,
  HardDrive,
  Hash,
  House,
  Inbox,
  KeyRound,
  Languages,
  Lightbulb,
  Lock,
  Mail,
  MailOpen,
  Menu,
  MessagesSquare,
  NotebookPen,
  Palette,
  Receipt,
  Search,
  Send,
  ShieldCheck,
  Sparkles,
  SquareCheck,
  SquareKanban,
  Table2,
  UserCheck,
  Users,
  Video,
  X,
  Briefcase,
  CalendarDays,
  Clock,
  Folder,
  FolderArchive,
  Handshake,
  Image,
  ListChecks,
  Paperclip,
  Plus,
  Presentation,
  Sheet,
  Star,
  Sun,
  Trash2,
  type LucideIcon,
} from 'lucide-react';
import { Wordmark } from '../../components/Logo';
import { ADDONS, PRICES, rp } from '../../data/pricing';
import { caps } from '../../caps';
import type { Track } from '../../types';
import { startLang, type Lang } from '../i18n';
import { COPY, CopyCtx, useCopy } from './copy';
import { LOGOS } from './logos';

// Every address stays under /v2, so people who start here keep Clear glass.
const SIGNIN = '/v2/signin';
const SIGNUP = '/v2/signup';
const DEMO = '/try';
const GITHUB = 'https://github.com/aqeeljundiy';
const ELKIYA = 'https://elkiyagroup.com';
const SECTIONS = ['replaces', 'together', 'move', 'ai', 'pricing', 'faq'] as const;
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

/* Pictures that play a short story once, when they scroll into view (data-play). Each step waits --d seconds.
   With reduced motion, or before the code runs, the picture simply shows its first state. */
const at = (d: number) => ({ ['--d' as string]: `${d}s` });
/** One thing turning into another at second d: a button into its result, a status into done. */
const Flip = ({ d, from, to }: { d: number; from: ReactNode; to: ReactNode }) => (
  <span className="a-flip" style={at(d)}>
    <span className="a-from">{from}</span>
    <span className="a-to">{to}</span>
  </span>
);
function usePlayOnView() {
  useEffect(() => {
    if (!('IntersectionObserver' in window) || !matchMedia('(prefers-reduced-motion: no-preference)').matches) return;
    const root = document.documentElement;
    root.classList.add('gl-anim');
    const io = new IntersectionObserver(
      (list) =>
        list.forEach((e) => {
          if (!e.isIntersecting) return;
          e.target.classList.add('play');
          io.unobserve(e.target);
        }),
      { threshold: 0.45 },
    );
    document.querySelectorAll('[data-play]').forEach((el) => io.observe(el));
    return () => {
      io.disconnect();
      root.classList.remove('gl-anim');
    };
  }, []);
}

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

/* ---------- the app window the pictures share ---------- */

// The rail, in the app's own order. The ten tiles of the hero land on these.
const RAIL: [string, LucideIcon, number?][] = [
  ['Home', House],
  ['Mail', Mail, 3],
  ['Chat', MessagesSquare, 2],
  ['Tasks', ListChecks],
  ['Projects', Briefcase],
  ['People', Users],
  ['Tables', Table2],
  ['Calendar', CalendarDays],
  ['Notes', NotebookPen],
  ['Drive', HardDrive],
  ['Meetings', Video],
  ['Vault', KeyRound],
];

/** One Sprint2go window drawn like the real app: the rail, then the app (its own sidebar and the white main panel). */
function Win({ app, children }: { app: string; children: ReactNode }) {
  return (
    <div className="gl-shot gl-win" aria-hidden="true">
      <div className="gl-win-rail">
        <span className="gl-win-logo">R</span>
        {RAIL.map(([name, Icon, badge], i) => (
          <span key={name} data-app={name} className={name === app ? 'on' : ''} style={LANDS.includes(i) ? { ['--k' as string]: ORDER[LANDS.indexOf(i)] } : undefined} data-lands={LANDS.includes(i) || undefined}>
            <Icon size={14} />
            {badge ? <i>{badge}</i> : null}
          </span>
        ))}
      </div>
      {children}
    </div>
  );
}

/** An app inside the window: its sidebar (when it has one) and the main panel. */
function App({ side, children }: { side?: ReactNode; children: ReactNode }) {
  return (
    <div className={`gl-win-app${side ? '' : ' solo'}`}>
      {side && <div className="gl-win-side">{side}</div>}
      <div className="gl-win-main">{children}</div>
    </div>
  );
}

// Rows that slide in one after another when their app comes up in the story.
const In = ({ r, className = '', children }: { r: number; className?: string; children: ReactNode }) => (
  <div className={`gl-in ${className}`} style={{ ['--r' as string]: r }}>
    {children}
  </div>
);

function SideNav({ title, button, items, on = 0 }: { title: string; button?: string; items: [string, LucideIcon?, (number | string)?][]; on?: number }) {
  return (
    <>
      <b className="gl-win-title">{title}</b>
      {button && (
        <span className="gl-win-btn">
          <Plus size={12} />
          {button}
        </span>
      )}
      {items.map(([label, Icon, n], i) => (
        <span key={label} className={`gl-win-nav${i === on ? ' on' : ''}`}>
          {Icon ? <Icon size={12} /> : null}
          <span>{label}</span>
          {n ? <em>{n}</em> : null}
        </span>
      ))}
    </>
  );
}

const Dot = ({ children, c }: { children: ReactNode; c?: string }) => (
  <span className="gl-dot-tag" style={c ? { ['--c' as string]: c } : undefined}>
    {children}
  </span>
);
const PROJECT_COLOR: Record<string, string> = { 'Lestari Coffee': '#c2410c', 'Kopi Senja': '#7c3aed', 'Rimba Group': '#0f766e', Sales: '#0284c7', Finance: '#16a34a', Keuangan: '#16a34a' };

const NEED_ICONS: LucideIcon[] = [Receipt, Mail, ListChecks, Clock];
const NEED_TONES = ['warm', 'blue', 'blue', 'warm'];
function HomePane() {
  const { c } = useCopy();
  const p = c.pic;
  const w = c.win;
  return (
    <App>
      <div className="gl-home-head">
        <small>{p.date}</small>
        <b>{p.hi}</b>
        <span>{w.homeSub}</span>
      </div>
      <div className="gl-win-find">
        <Search size={12} />
        <span>{w.find}</span>
        <kbd>Ctrl K</kbd>
      </div>
      <div className="gl-home-cols">
        <div className="gl-win-card">
          <b className="gl-win-h">{p.needs}</b>
          {p.rows.map(([t, s, btn], i) => {
            const Icon = NEED_ICONS[i];
            return (
              <In key={t} r={i} className="gl-need">
                <span className={`gl-app-icon ${NEED_TONES[i]}`}>
                  <Icon size={12} />
                </span>
                <div>
                  <b>{t}</b>
                  <span>{s}</span>
                </div>
                <FakeBtn>{btn}</FakeBtn>
              </In>
            );
          })}
        </div>
        <div className="gl-win-card">
          <div className="gl-win-hrow">
            <b className="gl-win-h">{p.today}</b>
            <span className="gl-win-link">{w.calendar}</span>
          </div>
          {p.events.map(([tm, t], i) => (
            <In key={t} r={i + 1} className="gl-ev">
              <time>{tm}</time>
              <div>
                <b>{t}</b>
                <span>{w.eventsSub[i]}</span>
              </div>
              {i === 0 && <span className="gl-win-link">{w.join}</span>}
            </In>
          ))}
        </div>
      </div>
    </App>
  );
}

const MAIL_ICONS: LucideIcon[] = [Inbox, Star, Send, FileText, Clock, UserCheck];
function MailPane() {
  const { c } = useCopy();
  const w = c.win;
  return (
    <App side={<SideNav title={w.mail} button={w.compose} items={w.folders.map(([f, n], i) => [f, MAIL_ICONS[i], n])} />}>
      <div className="gl-win-hrow">
        <b className="gl-win-big">{c.pic.inbox}</b>
        <span className="gl-tag blue">{w.unread}</span>
      </div>
      <div className="gl-win-find">
        <Search size={12} />
        <span>{w.searchMail}</span>
      </div>
      <div className="gl-chips">
        {w.chips.map((x) => (
          <span key={x}>{x}</span>
        ))}
      </div>
      <div className="gl-list">
        {w.mails.map(([ini, tone, from, subj, snip, tag, time], i) => (
          <In key={subj} r={i} className={`gl-mail-row${i < 3 ? ' unread' : ''}`}>
            <span className={`gl-face t${tone}`}>{ini}</span>
            <div>
              <div className="gl-mail-top">
                <b>{from}</b>
                <time>{time}</time>
              </div>
              <span className="gl-subj">{subj}</span>
              <span className="gl-snip">{snip}</span>
              <Dot c={PROJECT_COLOR[tag]}>{tag}</Dot>
            </div>
          </In>
        ))}
      </div>
      <In r={5} className="gl-win-toast">
        <Sparkles size={12} />
        <span>{w.foundTodo}</span>
        <b>{w.view}</b>
      </In>
    </App>
  );
}

function ChatPane() {
  const { c } = useCopy();
  const w = c.win;
  const side = (
    <>
      <b className="gl-win-title">{w.chat}</b>
      {w.chatGroups.map(([g, items], gi) => (
        <div key={g} className="gl-win-group">
          <small>{g}</small>
          {items.map(([name, extra]) => (
            <span key={name} className={`gl-win-nav${gi === 0 && name === w.channel ? ' on' : ''}`}>
              {gi === 1 ? <Handshake size={12} /> : <Hash size={12} />}
              <span>{name}</span>
              {extra && (gi === 1 ? <span className="gl-tag">{extra}</span> : <em>{extra}</em>)}
            </span>
          ))}
        </div>
      ))}
    </>
  );
  return (
    <App side={side}>
      <div className="gl-chan-head">
        <b className="gl-win-big">
          <Hash size={14} />
          {w.channel}
        </b>
        <span>{w.channelSub}</span>
      </div>
      <div className="gl-list gl-msgs">
        {w.msgs.map(([ini, tone, who, time, text], i) => (
          <In key={who + time} r={i} className="gl-msg">
            <span className={`gl-face t${tone}`}>{ini}</span>
            <div>
              <b>
                {who} <time>{time}</time>
              </b>
              {text ? (
                <span>{text}</span>
              ) : (
                <span className="gl-voice">
                  <CirclePlay size={14} />
                  <i />
                  {c.pic.voice}
                </span>
              )}
            </div>
          </In>
        ))}
      </div>
      <div className="gl-compose">
        <span>{c.pic.msg}</span>
        <Send size={12} />
      </div>
    </App>
  );
}

function MeetPane() {
  const { c } = useCopy();
  const w = c.win;
  const side = (
    <>
      <SideNav title={w.meetings} items={[[w.meetNav[0], CalendarDays], [w.meetNav[1], ListChecks, 3]]} on={-1} />
      <div className="gl-win-group">
        <small>{w.meetFoldersH}</small>
        {w.meetFolders.map((f) => (
          <span key={f} className="gl-win-nav">
            <span className="gl-letter" style={{ ['--c' as string]: PROJECT_COLOR[f] }}>
              {f[0]}
            </span>
            <span>{f}</span>
          </span>
        ))}
      </div>
    </>
  );
  return (
    <App side={side}>
      <small className="gl-win-group-h">{w.upcomingH}</small>
      {w.upcoming.map(([t, s]) => (
        <div key={t} className="gl-meet-row soon">
          <span className="gl-meet-icon">
            <Video size={12} />
          </span>
          <div>
            <b>{t}</b>
            <span>{s}</span>
          </div>
        </div>
      ))}
      <small className="gl-win-group-h">{w.meetListH}</small>
      <div className="gl-win-find">
        <Search size={12} />
        <span>{w.searchMeet}</span>
      </div>
      <div className="gl-list">
        {w.meetRows.map(([t, s, tag], i) => (
          <In key={t} r={i} className="gl-meet-row">
            <span className="gl-meet-icon">
              <Video size={12} />
            </span>
            <div>
              <b>{t}</b>
              <span>{s}</span>
            </div>
            <Dot c={PROJECT_COLOR[tag]}>{tag}</Dot>
          </In>
        ))}
      </div>
      <In r={3} className="gl-win-toast">
        <ListChecks size={12} />
        <span>{c.note.itemsTag}</span>
        <b>{c.note.openTasks}</b>
      </In>
    </App>
  );
}

const TEAM_COLORS = ['#0ea5e9', '#22c55e', '#f97316'];
function TasksPane() {
  const { c } = useCopy();
  const w = c.win;
  const side = (
    <>
      <SideNav title={w.tasks} button={w.newTask} items={w.taskViews.map(([v, n], i) => [v, [Sun, CalendarDays, CircleCheck][i], n])} />
      <div className="gl-win-group">
        <small>{w.teamsH}</small>
        {w.teams.map((t, i) => (
          <span key={t} className="gl-win-nav">
            <span className="gl-team-dot" style={{ ['--c' as string]: TEAM_COLORS[i] }} />
            <span>{t}</span>
          </span>
        ))}
      </div>
    </>
  );
  return (
    <App side={side}>
      <b className="gl-win-big">{w.todayH}</b>
      <div className="gl-list">
        {w.taskRows.map(([t, proj, due, who, tone, late], i) => (
          <div key={t}>
            {i === 3 && <small className="gl-win-group-h">{w.weekH}</small>}
            <In r={i} className="gl-task-row">
              <span className="gl-check" />
              <div>
                <b>{t}</b>
                <Dot c={PROJECT_COLOR[proj]}>{proj}</Dot>
              </div>
              <span className={`gl-due${late ? ' late' : ''}`}>{due}</span>
              <span className={`gl-face t${tone}`}>{who}</span>
            </In>
          </div>
        ))}
      </div>
    </App>
  );
}

const FILE_TONES: [LucideIcon, string][] = [
  [FileText, 'blue'],
  [Sheet, 'ok'],
  [Presentation, 'warm'],
  [FolderArchive, 'warm'],
  [FileText, 'warm'],
  [Image, 'ok'],
];
function DrivePane() {
  const { c } = useCopy();
  const w = c.win;
  return (
    <App side={<SideNav title={w.drive} items={w.driveNav.map((n, i) => [n, [HardDrive, Clock, Image, Paperclip, Star, Trash2][i]])} />}>
      <b className="gl-win-big">{w.driveNav[0]}</b>
      <small className="gl-win-group-h">{w.foldersH}</small>
      <div className="gl-win-card flat">
        {w.driveFolders.map(([f, n], i) => (
          <In key={f} r={i} className="gl-folder-row">
            <span className="gl-app-icon warm">
              <Folder size={12} />
            </span>
            <div>
              <b>{f}</b>
              <span>{n}</span>
            </div>
          </In>
        ))}
      </div>
      <small className="gl-win-group-h">{w.filesH}</small>
      <div className="gl-files">
        {w.files.map(([f, s], i) => {
          const [Icon, tone] = FILE_TONES[i % FILE_TONES.length];
          return (
            <In key={f} r={i + 3} className="gl-file">
              <span className="gl-file-pic">
                <span className={`gl-app-icon ${tone}`}>
                  <Icon size={14} />
                </span>
              </span>
              <b>{f}</b>
              <span>{s}</span>
            </In>
          );
        })}
      </div>
    </App>
  );
}

function VaultPane() {
  const { c } = useCopy();
  const w = c.win;
  const p = c.pic;
  return (
    <App side={<SideNav title={w.vault} button={w.newLogin} items={w.vaultNav.map((n, i) => [n, [KeyRound, Users, Briefcase, Briefcase][i]])} />}>
      <b className="gl-win-big">{w.allLogins}</b>
      <div className="gl-win-card flat">
        {p.vaultRows.map(([t, s], i) => (
          <In key={t} r={i} className="gl-login-row">
            <span className="gl-app-icon">
              <KeyRound size={12} />
            </span>
            <div>
              <b>{t}</b>
              <span>
                {w.users[i]}. {s}
              </span>
            </div>
            {i === 2 ? (
              <span className="gl-code">
                482 913
                <EyeOff size={12} />
              </span>
            ) : (
              <Lock size={12} className="gl-muted-icon" />
            )}
          </In>
        ))}
        <span className="gl-logged">
          <ShieldCheck size={12} />
          {p.logged}
        </span>
      </div>
      <In r={3} className="gl-win-card gl-guests">
        <span className="gl-app-icon blue">
          <UserCheck size={12} />
        </span>
        <div>
          <b>{w.guestsH}</b>
          <span>{w.guestsP}</span>
        </div>
      </In>
    </App>
  );
}

const PANES: Record<string, () => ReactNode> = { Mail: MailPane, Chat: ChatPane, Meetings: MeetPane, Tasks: TasksPane, Drive: DrivePane, Vault: VaultPane };

/* ---------- 10.1 hero ---------- */

const TILE_ICONS: Record<string, LucideIcon> = { Mail, Chat: MessagesSquare, Tasks: SquareCheck, Meetings: Video, Calendar, Drive: HardDrive, Notes: NotebookPen, Tables: Table2, Vault: KeyRound, Guests: UserCheck };
// Where each tile sits, in halves of the ring's width and height: five down each side of the headline.
const SPOTS: [number, number][] = [
  [-0.8, -0.92],
  [-0.98, -0.46],
  [-1, 0],
  [-0.98, 0.46],
  [-0.8, 0.92],
  [0.8, -0.92],
  [0.98, -0.46],
  [1, 0],
  [0.98, 0.46],
  [0.8, 0.92],
];

// Which app in the rail (RAIL) each tile becomes: the client space lands on Projects, where guests are invited.
const LANDS = [1, 2, 3, 10, 7, 9, 8, 6, 11, 4];
// The order the tiles land in: top to bottom of the rail, one after another, so the eye can follow each one.
const ORDER = LANDS.map((j) => [...LANDS].sort((x, y) => x - y).indexOf(j));
// The logos of the tools each tile replaces. Meeting notes has none: Otter and Fireflies are not in Simple Icons.
const TILE_LOGOS: string[][] = [['gmail', 'microsoftoutlook'], ['slack'], ['asana', 'trello'], [], ['googlecalendar'], ['googledrive'], ['notion'], ['airtable', 'googlesheets'], ['onepassword'], ['whatsapp']];

function Logo({ id, size = 16 }: { id: string; size?: number }) {
  const l = LOGOS[id];
  return (
    <svg viewBox="0 0 24 24" width={size} height={size} aria-hidden="true">
      <path d={l.d} fill={l.color} />
    </svg>
  );
}
/** The logo of a tool named in the copy ("Grup WhatsApp" finds WhatsApp), or nothing. */
const logoFor = (name: string) => Object.keys(LOGOS).find((k) => name.toLowerCase().includes(LOGOS[k].name.toLowerCase()));

/** Wide screens with motion allowed: the hero holds still while the scroll gathers the tiles into one window. */
function usePinned() {
  const q = '(min-width: 1024px) and (min-height: 680px) and (prefers-reduced-motion: no-preference)';
  const [on, setOn] = useState(() => matchMedia(q).matches);
  useEffect(() => {
    const mq = matchMedia(q);
    const ch = () => setOn(mq.matches);
    mq.addEventListener('change', ch);
    return () => mq.removeEventListener('change', ch);
  }, []);
  return on;
}

function Hero({ phone }: { phone: boolean }) {
  const { c } = useCopy();
  const h = c.hero;
  const pinned = usePinned();
  const box = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = box.current;
    if (!pinned || !el) return;
    let raf = 0;
    let gone = false;
    const paint = () => {
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, -r.top / Math.max(1, r.height - innerHeight)));
      // Each tile lands on its own app in the window's rail. Measured from layout (offsets ignore the
      // window's own scale), relative to the window's centre, which is where every tile starts from too.
      const win = el.querySelector<HTMLElement>('.gl-top-win');
      const rail = win ? [...win.querySelectorAll<HTMLElement>('.gl-win-rail [data-app]')] : [];
      const spots = rail.map((sp) => {
        let x = sp.offsetWidth / 2;
        let y = sp.offsetHeight / 2;
        for (let n: HTMLElement | null = sp; n && n !== win; n = n.offsetParent as HTMLElement | null) (x += n.offsetLeft), (y += n.offsetTop);
        return [x - win!.offsetWidth / 2, y - win!.offsetHeight / 2];
      });
      // The tile's icon is what lands, so the move and the shrink are measured from the icon's centre, not the tile's.
      el.querySelectorAll<HTMLElement>('.gl-tile').forEach((t, i) => {
        const spot = spots[LANDS[i]];
        const icon = t.querySelector<HTMLElement>('.gl-tile-mark .gl-tile-icon');
        if (!spot || !icon) return;
        const ox = icon.offsetLeft + icon.offsetWidth / 2 - t.offsetWidth / 2;
        const oy = icon.offsetTop + icon.offsetHeight / 2 - t.offsetHeight / 2;
        t.style.setProperty('--ox', `${ox}px`);
        t.style.setProperty('--oy', `${oy}px`);
        t.style.setProperty('--tx', `${spot[0] - ox}px`);
        t.style.setProperty('--ty', `${spot[1] - oy}px`);
      });
      el.style.setProperty('--p', p.toFixed(4));
      // The headline's buttons stop taking clicks once they have faded; only touch the class when it changes.
      if (p > 0.15 !== gone) el.classList.toggle('gathered', (gone = p > 0.15));
    };
    const on = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
    };
    paint();
    addEventListener('scroll', on, { passive: true });
    addEventListener('resize', on);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener('scroll', on);
      removeEventListener('resize', on);
      el.style.removeProperty('--p');
      el.classList.remove('gathered');
    };
  }, [pinned]);
  return (
    <>
      <section ref={box} className={`gl-top${pinned ? ' pinned' : ''}`}>
        <div className="gl-top-stage">
          <div className="gl-top-text">
            <span className="gl-chip">
              {signupsOpen() ? <Gift size={16} aria-hidden="true" /> : <MailOpen size={16} aria-hidden="true" />}
              {signupsOpen() ? h.chip : h.closedChip}
            </span>
            <h1>{h.h}</h1>
            <p className="gl-lead">{h.p}</p>
            <div className="gl-actions center" data-hero-actions>
              <StartButton big />
              <DemoButton big />
            </div>
            <p className="gl-fine">{signupsOpen() ? h.fine : h.closedFine}</p>
          </div>
          <ul className="gl-orbit" aria-label={h.h}>
            {h.ring.map(([app, job, was], i) => {
              const Icon = TILE_ICONS[app];
              const [x, y] = SPOTS[i];
              return (
                <li key={app} className="gl-tile" style={{ ['--x' as string]: x, ['--y' as string]: y, ['--i' as string]: i, ['--k' as string]: ORDER[i] }}>
                  <span className="gl-tile-mark" aria-hidden="true">
                    <span className="gl-tile-logos">
                      {TILE_LOGOS[i].length ? (
                        TILE_LOGOS[i].map((id) => (
                          <span key={id} className="gl-tool">
                            <Logo id={id} />
                          </span>
                        ))
                      ) : (
                        <span className="gl-tool plain">
                          <Icon size={16} />
                        </span>
                      )}
                    </span>
                    <span className="gl-tile-icon">
                      <Icon size={16} />
                    </span>
                  </span>
                  <span>
                    <b>{job}</b>
                    <small>
                      {h.instead} {was}
                    </small>
                  </span>
                </li>
              );
            })}
          </ul>
          {!phone && (
            <div className="gl-top-win">
              <Win app="Home">
                <HomePane />
              </Win>
              <p className="gl-merged">{h.merged}</p>
            </div>
          )}
        </div>
      </section>
      <Proof />
    </>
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
        {WORKS.map((w) => {
          const id = logoFor(w);
          return (
            <li key={w}>
              {id && <Logo id={id} size={18} />}
              {w}
            </li>
          );
        })}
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

/* ---------- what it replaces: the text scrolls, the window beside it switches apps ---------- */

const SWAP_ICONS: Record<string, LucideIcon> = { Mail, Chat: MessagesSquare, Meetings: Video, Tasks: ListChecks, Drive: HardDrive, Vault: KeyRound };

function StepText({ app, h, p, was, kicker = true }: { app: string; h: string; p: string; was: string[]; kicker?: boolean }) {
  const { c } = useCopy();
  const Icon = SWAP_ICONS[app];
  return (
    <>
      {kicker && (
        <span className="gl-kicker">
          <span className="gl-tile-icon" aria-hidden="true">
            <Icon size={16} />
          </span>
          {app}
        </span>
      )}
      <h3>{h}</h3>
      <p>{p}</p>
      <div className="gl-was">
        <span>{c.swap.replaces}</span>
        {was.map((w) => {
          const id = logoFor(w);
          return (
            <span key={w} className="gl-was-pill">
              {id && <Logo id={id} size={14} />}
              {w}
            </span>
          );
        })}
      </div>
    </>
  );
}

function Swap({ phone }: { phone: boolean }) {
  const { c } = useCopy();
  const s = c.swap;
  const n = s.steps.length;
  const [on, setOn] = useState(0);
  const pinned = usePinned() && !phone;
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = track.current;
    const st = stage.current;
    if (!el || !st || !pinned) return;
    // The stage sticks at the middle of the screen while the scroll runs through the six apps; each gets an equal share.
    // How far the stage has slid down its track is the progress, so it works at any screen height.
    let raf = 0;
    let sh = 0;
    const paint = () => {
      const h = Math.round(st.offsetHeight);
      if (h !== sh) {
        sh = h;
        el.style.setProperty('--sh', `${h}px`);
      }
      const r = el.getBoundingClientRect();
      const p = Math.min(1, Math.max(0, (st.getBoundingClientRect().top - r.top) / Math.max(1, r.height - h)));
      el.style.setProperty('--sp', p.toFixed(3));
      setOn(Math.min(n - 1, Math.floor(p * n)));
    };
    const tick = () => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(paint);
    };
    paint();
    const ro = new ResizeObserver(tick);
    ro.observe(st);
    addEventListener('scroll', tick, { passive: true });
    addEventListener('resize', tick);
    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      removeEventListener('scroll', tick);
      removeEventListener('resize', tick);
    };
  }, [pinned, n]);
  const jump = (i: number) => {
    const el = track.current;
    const st = stage.current;
    if (!el || !st) return;
    const stick = parseFloat(getComputedStyle(st).top) || 0;
    const top = scrollY + el.getBoundingClientRect().top - stick;
    scrollTo({ top: top + ((el.offsetHeight - st.offsetHeight) * (i + 0.5)) / n, behavior: 'smooth' });
  };
  return (
    <section id={pinned ? undefined : 'replaces'} className="gl-sec gl-swap">
      {!pinned && (
        <div className="gl-wrap">
          <Head h={s.h} p={s.p} />
        </div>
      )}
      {pinned ? (
        <div ref={track} id="replaces" className="gl-story" style={{ ['--n' as string]: n }}>
          <div ref={stage} className="gl-wrap gl-story-stage">
            <div className="gl-story-text">
              <Head h={s.h} p={s.p} />
              <div className="gl-story-tabs" role="tablist" aria-label={s.h}>
                {s.steps.map(([app], i) => (
                  <button key={app} type="button" role="tab" aria-selected={i === on} className={i === on ? 'on' : ''} onClick={() => jump(i)}>
                    {app}
                  </button>
                ))}
              </div>
              <p className="gl-story-hint" aria-hidden="true">
                <span className="gl-story-bar" />
                <ArrowDown size={14} />
                {on < n - 1 ? s.next.replace('{app}', s.steps[on + 1][0]) : s.last}
              </p>
              <div className="gl-story-steps">
                {s.steps.map(([app, h, p, was], i) => (
                  <div key={app} className={`gl-story-step${i === on ? ' on' : ''}`} aria-hidden={i !== on}>
                    <StepText app={app} h={h} p={p} was={was} kicker={false} />
                  </div>
                ))}
              </div>
            </div>
            <Win app={s.steps[on][0]}>
              <div className="gl-panes">
                {s.steps.map(([app], i) => {
                  const Pane = PANES[app];
                  return (
                    <div key={app} className={`gl-pane${i === on ? ' on' : ''}`}>
                      <Pane />
                    </div>
                  );
                })}
              </div>
            </Win>
          </div>
        </div>
      ) : (
        <ol className="gl-wrap gl-swap-steps">
          {s.steps.map(([app, h, p, was]) => {
            const Pane = PANES[app];
            return (
              <li key={app}>
                <div className="gl-swap-text">
                  <StepText app={app} h={h} p={p} was={was} />
                </div>
                <div className="gl-swap-mini">
                  <Win app={app}>
                    <Pane />
                  </Win>
                </div>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}

/* ---------- how the pieces fit: one project gets the call, the email and the client's yes ---------- */

const FOUND_ICONS: LucideIcon[] = [Building2, Video, FileText, Mail];
function Together() {
  const { c } = useCopy();
  const t = c.together;
  const n = c.note;
  const k = c.clients;
  const faces: [string, number][] = [['DP', 1], ['RH', 2], ['JW', 3]];
  const minis: ReactNode[] = [
    <>
      <div className="gl-row">
        <span className="gl-app-icon blue">
          <Video size={14} />
        </span>
        <div>
          <b>{t.meetT}</b>
          <span>{t.meetP}</span>
        </div>
        <span className="a-pop" style={at(1.3)}>
          <Tag tone="ok">{t.tasksMade}</Tag>
        </span>
      </div>
      {n.items.map(([title, sub], i) => (
        <div key={title} className="gl-item a-in" style={at(0.4 + i * 0.25)}>
          <span className="gl-ring" />
          <div>
            <b>{title}</b>
            <span>{sub}</span>
          </div>
          <Face who={faces[i][0]} tone={faces[i][1]} />
        </div>
      ))}
    </>,
    <>
      <div className="gl-said a-in" style={at(0)}>
        <Face who="SW" tone={4} />
        <div>
          <b>
            {t.mailFrom} <small>09:12</small>
          </b>
          <span>{t.mailText}</span>
        </div>
      </div>
      <div className="gl-todo a-in" style={at(0.6)}>
        <Lightbulb size={14} />
        <span>
          <b>{t.todoFound}</b> {t.todoT}. {t.todoDue}.
        </span>
        <Flip d={1.6} from={<FakeBtn dark>{t.add}</FakeBtn>} to={<Tag tone="ok">{t.added}</Tag>} />
      </div>
    </>,
    <>
      <div className="gl-row a-in" style={at(0)}>
        <span className="gl-app-icon warm">
          <Receipt size={14} />
        </span>
        <div>
          <b>{k.approveT}</b>
          <span>{k.approveP}</span>
        </div>
        <Flip d={1.2} from={<FakeBtn dark>{k.approve}</FakeBtn>} to={<Tag tone="ok">{k.approved}</Tag>} />
      </div>
      <div className="gl-row a-in" style={at(0.25)}>
        <span className="gl-app-icon blue">
          <FileText size={14} />
        </span>
        <div>
          <b>{k.briefT}</b>
          <span>{k.briefP}</span>
        </div>
        <FakeBtn>{k.open}</FakeBtn>
      </div>
    </>,
    <>
      <div className="gl-ask-field gl-find">
        <Search size={14} />
        <b>
          <span className="a-type" style={at(0.2)}>
            {t.searchQ}
          </span>
        </b>
        <kbd>Ctrl K</kbd>
      </div>
      {t.found.map(([title, kind], i) => {
        const Icon = FOUND_ICONS[i];
        return (
          <div key={title} className="gl-row a-in" style={at(1 + i * 0.15)}>
            <span className="gl-app-icon">
              <Icon size={14} />
            </span>
            <div>
              <b>{title}</b>
            </div>
            <span className="gl-muted">{kind}</span>
          </div>
        );
      })}
    </>,
  ];
  return (
    <section id="together" className="gl-sec">
      <div className="gl-wrap">
        <Head h={t.h} p={t.p} />
        <div className="gl-fits">
          {t.cards.map(([h, p], i) => (
            <div key={h} className="gl-card gl-fit" data-play>
              <div className="gl-fit-pic" aria-hidden="true">
                <div className="gl-fit-ui">{minis[i]}</div>
              </div>
              <div className="gl-fit-text">
                <h3>{h}</h3>
                <p>{p}</p>
              </div>
            </div>
          ))}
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
        <div className="gl-split-pic gl-stack gl-stage" aria-hidden="true" data-play>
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
            <p className="gl-bubble a-in" style={at(0)}>
              {a.q}
            </p>
            <p className="gl-answer a-in" style={at(0.7)}>
              {a.a}
            </p>
            <div className="gl-sources">
              {a.sources.map((s, i) => {
                const Icon = [Video, Mail, SquareCheck][i];
                return (
                  <span key={s} className="gl-found a-pop" style={at(1.3 + i * 0.12)}>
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
              <span className="a-pop" style={at(1.8)}>
                <Tag tone="ok">{a.connected}</Tag>
              </span>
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

/* ---------- 10.6 keep or move your email ---------- */

function Email() {
  const { c } = useCopy();
  const e = c.email;
  const importIcons: LucideIcon[] = [Hash, HardDrive, SquareKanban, Mail];
  return (
    <section id="move" className="gl-sec">
      <div className="gl-wrap">
        <Head h={e.h} p={e.p} center />
        <div className="gl-fits three">
          <div className="gl-card gl-fit" data-play>
            <div className="gl-fit-pic" aria-hidden="true">
              <div className="gl-fit-ui">
                {e.keep.map(([t, s], i) => (
                  <div key={t} className="gl-row a-in" style={at(i * 0.3)}>
                    <span className="gl-app-icon">{i === 0 ? <Mail size={14} /> : <Users size={14} />}</span>
                    <div>
                      <b>{t}</b>
                      <span>{s}</span>
                    </div>
                    {i === 0 && <Flip d={1.1} from={<Tag>{e.connecting}</Tag>} to={<Tag tone="ok">{e.connected}</Tag>} />}
                  </div>
                ))}
              </div>
            </div>
            <div className="gl-fit-text">
              <h3>{e.keepH}</h3>
              <p>{e.keepP}</p>
            </div>
          </div>
          <div className="gl-card gl-fit" data-play>
            <div className="gl-fit-pic" aria-hidden="true">
              <div className="gl-fit-ui">
                {e.move.map(([t, s], i) => (
                  <div key={t} className="gl-row a-in" style={at(i * 0.3)}>
                    <span className="gl-app-icon">{i === 0 ? <Globe size={14} /> : <Inbox size={14} />}</span>
                    <div>
                      <b>{t}</b>
                      <span>{s}</span>
                      {i === 1 && <i className="gl-meter a-fill" style={at(0.5)} />}
                    </div>
                    <Flip d={i === 0 ? 0.9 : 1.8} from={<Tag>{i === 0 ? e.checking : e.copying}</Tag>} to={<Tag tone="ok">{i === 0 ? e.verified : e.done}</Tag>} />
                  </div>
                ))}
              </div>
            </div>
            <div className="gl-fit-text">
              <h3>{e.moveH}</h3>
              <p>{e.moveP}</p>
            </div>
          </div>
          <div className="gl-card gl-fit" data-play>
            <div className="gl-fit-pic" aria-hidden="true">
              <div className="gl-fit-ui">
                {e.imports.map(([t, s], i) => {
                  const Icon = importIcons[i];
                  return (
                    <div key={t} className="gl-row gl-import-row a-in" style={at(i * 0.12)}>
                      <span className="gl-app-icon">
                        <Icon size={14} />
                      </span>
                      <div>
                        <b>{t}</b>
                        <span>{s}</span>
                      </div>
                      {i === 0 ? <Flip d={1.1} from={<FakeBtn>{e.import}</FakeBtn>} to={<Tag tone="ok">{e.imported}</Tag>} /> : <FakeBtn>{e.import}</FakeBtn>}
                    </div>
                  );
                })}
                <div className="gl-toast a-in" style={at(1.4)}>
                  <Check size={14} />
                  <span>{e.toast}</span>
                  <b>{e.undo}</b>
                </div>
              </div>
            </div>
            <div className="gl-fit-text">
              <h3>{e.importH}</h3>
              <p>{e.importP}</p>
            </div>
          </div>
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
                    {tier === 'free' ? c.cta.startFree : c.cta.start}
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
  const qa = q.qa.map(([h, a], i) => [h, i === 13 && !caps.desktopUrl ? q.appsNoDesktop : a] as [string, string]);
  const [open, setOpen] = useState<Set<number>>(() => new Set([0]));
  const [all, setAll] = useState(false);
  // The footer's "Security and the Vault" link points at an answer that may still be folded away: open it, then go there.
  useEffect(() => {
    const go = () => {
      if (location.hash !== '#faq-vault') return;
      setAll(true);
      setOpen((s) => new Set([...s, 9]));
      requestAnimationFrame(() => requestAnimationFrame(() => document.getElementById('faq-vault')?.scrollIntoView({ block: 'start' })));
    };
    go();
    addEventListener('hashchange', go);
    return () => removeEventListener('hashchange', go);
  }, []);
  const half = Math.ceil(qa.length / 2);
  const toggle = (i: number) => setOpen((s) => (s.has(i) ? new Set([...s].filter((x) => x !== i)) : new Set([...s, i])));
  const answer = (i: number, a: string) =>
    i === 14 ? (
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
              <div key={h} className={`gl-qa fold-wrap${i >= 7 && !all ? ' gone' : ''}`} id={i === 9 ? 'faq-vault' : undefined}>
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
            {[qa.slice(0, half), qa.slice(half)].map((col, k) => (
              <div key={k} className="gl-card gl-faq-list">
                {col.map(([h, a], j) => (
                  <div key={h} className="gl-qa" id={k * half + j === 9 ? 'faq-vault' : undefined}>
                    <h3>{h}</h3>
                    <p>{answer(k * half + j, a)}</p>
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
            <a href="#replaces">{c.nav.replaces}</a>
            <a href="#together">{c.nav.together}</a>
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
  usePlayOnView();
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
        <Hero phone={phone} />
        <Swap phone={phone} />
        <Together />
        <Email />
        <AI />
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
