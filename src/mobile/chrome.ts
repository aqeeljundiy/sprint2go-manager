import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import type { AppId } from '../types';
import type { Option } from '../components/ui/Select';
import type { SheetAction } from '../components/ui/ActionSheet';

/**
 * How an app talks to the phone shell (the top bar, the bottom bar and its create button). Each app calls these hooks
 * from its own component; the shell shows what the app on screen registered. Nothing here renders anything.
 *
 *   useCreateAction('mail', { label: 'Compose', icon: PenLine, run: compose, extended: true })   the floating button
 *   useTitleMenu('tasks', { label, value, options, onChange })                   the screen title as a switcher
 *   useAppSettings('tasks', { id, label, hint, render })                         a row at the bottom of that switcher
 *   useAppSections('tasks', { sections, current, onChange })                     the app's own bottom bar of sections
 *   useFocusedScreen(open, back?)                                                 the tab bar steps aside
 *   useSidebarDrawer(on, { open, onClose, label })                                the app's Sidebar opens as a left drawer (a dialog)
 *   useDrawerModal(panel, open, onClose)                                          a phone drawer: focus in, Tab kept inside, Escape closes
 *   <TopBar lead={…} title={…} actions={…} search={false} />  (src/mobile/TopBar.tsx)  the app owns parts of the top bar
 *
 * Registrations follow the component: they're there while it's mounted and gone when it unmounts. When two parts of an
 * app register the same thing, the one mounted last wins.
 */

export interface CreateAction {
  label: string; // said by screen readers and shown as the button's tooltip ("New task")
  icon: LucideIcon;
  run: () => void;
  /** Long-press the button (or right-click it) for these, e.g. Brain dump next to New task. */
  more?: SheetAction[];
  /** Gmail's extended button: the icon and the label ("Compose"). It shrinks to the round icon while the list scrolls
   *  down and grows back on the way up (and at the top). */
  extended?: boolean;
  /** Keep it registered but out of sight for now (while selecting rows, say): it scales away and comes back. */
  hidden?: boolean;
}

export interface TitleMenu {
  label: string; // what the list is ("Mailbox and folder"): the sheet's title and the button's aria-label
  value: string;
  options: Option[];
  onChange: (v: string) => void;
}

export interface SettingsEntry {
  id: string;
  label: string; // "Swipe actions"
  hint?: string; // one line under it
  render: () => ReactNode; // the content of the full-screen page it opens (a PushScreen made by the shell)
}

type Entry<T> = { app: AppId | '*'; value: T; seq: number };
let seq = 0;

/** A small store: registrations by app, newest first, with subscribers for useSyncExternalStore. */
function slot<T>() {
  let list: Entry<T>[] = [];
  let version = 0;
  const subs = new Set<() => void>();
  const changed = () => {
    version++;
    subs.forEach((f) => f());
  };
  return {
    add(app: AppId | '*', value: T) {
      const e = { app, value, seq: ++seq };
      list = [...list, e];
      changed();
      return () => {
        list = list.filter((x) => x !== e);
        changed();
      };
    },
    latest: (app: AppId | '*') => list.filter((x) => x.app === app).sort((a, b) => b.seq - a.seq)[0]?.value ?? null,
    all: (app: AppId | '*') => list.filter((x) => x.app === app).sort((a, b) => a.seq - b.seq).map((x) => x.value),
    subscribe: (f: () => void) => (subs.add(f), () => void subs.delete(f)),
    version: () => version,
  };
}

export interface AppSection {
  id: string; // the URL's part (src/route.ts SECTIONS): 'upcoming' in /tasks/upcoming
  label: string;
  icon: LucideIcon;
  badge?: number; // a count for you (99+ cap); nothing else
  dot?: boolean; // something new, no count (the Apps tab)
  /** A section that does something instead of showing a list (Search opens the app's search). */
  run?: () => void;
}

export interface AppSections {
  sections: AppSection[];
  current: string;
  onChange: (id: string) => void;
  /** The selected section tapped again: scroll to the top, then back to the section's root. */
  onReselect?: (id: string) => void;
}

const creates = slot<CreateAction>();
const sectionBars = slot<AppSections>();
const titles = slot<TitleMenu>();
const settings = slot<SettingsEntry>();
const focused = slot<{ back?: () => void }>();

/**
 * The app's main action: the button floating above the bottom bar at the right on phones (Gmail's Compose, Teams'
 * round compose). Pass null when there's none. `extended` shows the label too and shrinks on scroll; `hidden` keeps it
 * registered but out of sight.
 */
export function useCreateAction(app: AppId, action: CreateAction | null | false | undefined) {
  const ref = useRef(action || null);
  ref.current = action || null;
  const on = !!action;
  const label = action ? action.label : '';
  const icon = action ? action.icon : null;
  const extended = !!(action && action.extended);
  const hidden = !!(action && action.hidden);
  const moreKey = action && action.more ? action.more.map((m) => `${m.label}:${m.disabled ? 0 : 1}`).join('|') : '';
  useEffect(() => {
    if (!on || !icon) return;
    const more = ref.current?.more?.map((m, i) => ({ ...m, run: () => ref.current?.more?.[i]?.run() }));
    return creates.add(app, { label, icon, run: () => ref.current?.run(), more, extended, hidden });
  }, [app, on, label, icon, moreKey, extended, hidden]);
}

/**
 * The app's own bottom bar on phones (research/launcher/plan.md, section 3): two to four sections with labels and
 * badges, like Gmail's and Zoho's. Pass null for an app with no bar (Tables, Vault, Settings). The shell writes the
 * section into the URL (`/tasks/upcoming`) and calls onChange when the URL names another one (Back, a link).
 */
export function useAppSections(app: AppId, bar: AppSections | null | false | undefined) {
  const ref = useRef(bar || null);
  ref.current = bar || null;
  const key = bar ? JSON.stringify([bar.current, bar.sections.map((s) => [s.id, s.label, s.badge ?? 0, !!s.run])]) : '';
  useEffect(() => {
    const b = ref.current;
    if (!b) return;
    return sectionBars.add(app, {
      current: b.current,
      sections: b.sections.map((s, i) => ({ ...s, run: s.run ? () => ref.current?.sections[i]?.run?.() : undefined })),
      onChange: (id) => ref.current?.onChange(id),
      onReselect: (id) => ref.current?.onReselect?.(id),
    });
  }, [app, key]);
}

/** The screen title as a switcher (mailbox in Mail, scope in Tasks…). Pass null for a plain title. */
export function useTitleMenu(app: AppId, menu: TitleMenu | null | false | undefined) {
  const ref = useRef(menu || null);
  ref.current = menu || null;
  const key = menu ? JSON.stringify([menu.label, menu.value, menu.options.map((o) => [o.value, o.label, o.hint, o.group])]) : '';
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    return titles.add(app, { ...m, onChange: (v) => ref.current?.onChange(v) });
  }, [app, key]);
}

/** One of the app's own settings, listed at the bottom of the title switcher and opened full screen over the app. */
export function useAppSettings(app: AppId, entry: SettingsEntry | null | false | undefined) {
  const ref = useRef(entry || null);
  ref.current = entry || null;
  const key = entry ? `${entry.id}|${entry.label}|${entry.hint ?? ''}` : '';
  useEffect(() => {
    if (!ref.current) return;
    const { id, label, hint } = ref.current;
    return settings.add(app, { id, label, hint, render: () => ref.current?.render() ?? null });
  }, [app, key]);
}

/**
 * A focused screen (a mail, a channel, a note, a record, a project): while `open`, the tab bar and the create button
 * step aside so the screen's own actions take the bottom. `back` puts a Back button in the phone's top bar, for screens
 * that have no Back of their own.
 */
export function useFocusedScreen(open = true, back?: () => void) {
  const ref = useRef(back);
  ref.current = back;
  const hasBack = !!back;
  useEffect(() => {
    if (!open) return;
    return focused.add('*', { back: hasBack ? () => ref.current?.() : undefined });
  }, [open, hasBack]);
}

/**
 * The app's own Sidebar (the desktop one, from App.tsx) opens on phones as a modal drawer from the left while `on`
 * (Gmail's folders). Without it the sidebar stays hidden on phones. Open and close it with App's `sidebarOpen`; pass
 * `drawer` and, while it's open, it's a modal dialog named after the app (useDrawerModal: focus moves in, Tab stays
 * inside, Escape closes it, focus goes back to the title that opened it). Desktop sidebars never get any of this.
 */
export function useSidebarDrawer(on = true, drawer?: { open: boolean; onClose: () => void; label: string }) {
  useEffect(() => {
    if (!on) return;
    const root = document.documentElement;
    root.classList.add('phone-sidebar');
    return () => root.classList.remove('phone-sidebar');
  }, [on]);
  const open = on && !!drawer?.open;
  const label = drawer?.label ?? '';
  const panel = useCallback(() => document.querySelector<HTMLElement>('aside.sidebar:not(.client-sidebar)'), []);
  // The aside is the desktop Sidebar's own element, always mounted: it's a dialog only while it's open as a drawer.
  useEffect(() => {
    const el = panel();
    if (!open || !el) return;
    el.setAttribute('role', 'dialog');
    el.setAttribute('aria-modal', 'true');
    el.setAttribute('aria-label', label);
    return () => {
      el.removeAttribute('role');
      el.removeAttribute('aria-modal');
      el.removeAttribute('aria-label');
    };
  }, [open, label, panel]);
  useDrawerModal(panel, open, drawer?.onClose ?? noop);
}
const noop = () => {};

/* ---------- Phone drawers as modal dialogs (the app's sidebar, SideDrawer) ---------- */

// The button that opened the app's menu (the top bar's title), for focus to go back to. A tap on a phone doesn't focus
// a button, so the title says so itself when it's pressed; it counts only for a drawer that opens right after.
let opener: { el: HTMLElement; at: number } | null = null;
/** Remember the button that is opening a drawer (the title, the ☰). Takes an element or the click event. */
export function noteMenuOpener(from?: unknown) {
  const t = from instanceof Event || (from && typeof from === 'object' && 'currentTarget' in from) ? (from as { currentTarget: unknown }).currentTarget : from;
  const el = t instanceof HTMLElement ? t : document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null;
  opener = el ? { el, at: Date.now() } : null;
}
function takeOpener(panel: HTMLElement | null) {
  const o = opener && Date.now() - opener.at < 1500 ? opener.el : null;
  opener = null;
  if (o) return o;
  const a = document.activeElement;
  return a instanceof HTMLElement && a !== document.body && !panel?.contains(a) ? a : null;
}
const shown = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
const FOCUSABLE = 'a[href], button:not([disabled]), input:not([disabled]):not([type="hidden"]), textarea:not([disabled]), select:not([disabled]), summary, iframe, audio[controls], video[controls], [tabindex], [contenteditable="true"]';
function focusables(panel: HTMLElement) {
  return [...panel.querySelectorAll<HTMLElement>(FOCUSABLE)].filter((el) => el.tabIndex >= 0 && !el.closest('[inert], [aria-hidden="true"]') && shown(el));
}
/** The drawer's current row, best guess first: what says it's current, then the drawers' own "on" classes. */
const CURRENT = ['[aria-current]:not([aria-current="false"])', '.nav-item.active, .gm-nav.active, .ad-row.on > .ad-main', '.active, [aria-selected="true"]'];
/** A layer opened over the drawer (a popover, a sheet, a dialog) owns Escape and Tab while it's there. */
const layerAbove = () => !!document.querySelector('.pop:not(.is-leaving), .sheet-scrim:not(.is-leaving), .modal-scrim:not(.is-leaving)');

/**
 * A drawer open over the page is a modal dialog for the keyboard: focus moves into it (the current row, or the first),
 * Tab and Shift+Tab stay inside it, Escape closes it, and when it closes focus goes back to the button that opened it
 * (the top bar's title). How it looks opening and closing doesn't change. Used by SideDrawer and useSidebarDrawer.
 */
export function useDrawerModal(panel: () => HTMLElement | null, open: boolean, onClose: () => void) {
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const el = panel();
    if (!el) return;
    const back = takeOpener(el);
    const rows = focusables(el);
    const current = CURRENT.reduce<HTMLElement | undefined>((hit, sel) => hit ?? rows.find((r) => r.matches(sel)), undefined);
    const first = current ?? rows.find((r) => r.closest('.sb-panel, .ad-row, .gm-nav')) ?? rows[0];
    first?.focus({ preventScroll: true });
    if (first) reveal(first, el);
    const key = (e: KeyboardEvent) => {
      if (e.defaultPrevented || layerAbove()) return;
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopPropagation();
        close.current();
        return;
      }
      if (e.key !== 'Tab') return;
      const list = focusables(el);
      if (!list.length) return void e.preventDefault();
      const at = document.activeElement as HTMLElement | null;
      const inside = !!at && el.contains(at);
      if (e.shiftKey && (!inside || at === list[0])) {
        e.preventDefault();
        list[list.length - 1].focus();
      } else if (!e.shiftKey && (!inside || at === list[list.length - 1])) {
        e.preventDefault();
        list[0].focus();
      }
    };
    window.addEventListener('keydown', key, true);
    return () => {
      window.removeEventListener('keydown', key, true);
      // Back to the title, unless something else (a sheet or dialog the row opened) has taken focus since.
      const a = document.activeElement;
      if (a && a !== document.body && !el.contains(a)) return;
      const to = back && shown(back) ? back : ['.mobile-top button.mt-title', '.mobile-top button.mt-cal-title', '.mobile-top .mt-launch'].map((q) => document.querySelector<HTMLElement>(q)).find(Boolean) ?? null;
      to?.focus({ preventScroll: true });
    };
  }, [open, panel]);
}

/** Scroll the drawer's list (only up and down) so the focused row shows. */
function reveal(row: HTMLElement, panel: HTMLElement) {
  for (let p = row.parentElement; p && panel.contains(p); p = p.parentElement) {
    if (p.scrollHeight <= p.clientHeight || !/(auto|scroll)/.test(getComputedStyle(p).overflowY)) continue;
    const r = row.getBoundingClientRect();
    const b = p.getBoundingClientRect();
    if (r.top < b.top) p.scrollTop -= b.top - r.top + 8;
    else if (r.bottom > b.bottom) p.scrollTop += r.bottom - b.bottom + 8;
    return;
  }
}

/* ---------- The company sheet, opened from an app's own place (Calendar's drawer header) ---------- */

const companyOpeners = new Set<() => void>();
/** Opens the shell's company sheet (you, your status, your companies), the one behind the top bar's logo. */
export function openCompanySheet() {
  companyOpeners.forEach((f) => f());
}
/** Used by the shell's top bar: what opens its company sheet. */
export function useCompanySheetOpener(open: () => void) {
  const ref = useRef(open);
  ref.current = open;
  useEffect(() => {
    const f = () => ref.current();
    companyOpeners.add(f);
    return () => void companyOpeners.delete(f);
  }, []);
}

/* ---------- The top bar: which parts an app owns (filled by <TopBar>, src/mobile/TopBar.tsx) ---------- */

export interface TopBarClaim {
  lead: boolean; // the left button (the company logo by default)
  title: boolean; // the title (the app's name or its title switcher by default)
  actions: boolean; // buttons before search
  search: boolean; // false: no search button
  replace: boolean; // the whole row is the app's (Gmail's search pill)
}
const bars = slot<TopBarClaim>();
const larges = slot<{ tucked: () => boolean; sub: (f: () => void) => () => void }>();

/** Where <TopBar> puts its parts: the shell's top bar registers its slots here. */
type Targets = { lead: HTMLElement | null; title: HTMLElement | null; actions: HTMLElement | null; replace: HTMLElement | null };
let targets: Targets = { lead: null, title: null, actions: null, replace: null };
const targetSubs = new Set<() => void>();
export function setTopTargets(next: Partial<Targets>) {
  targets = { ...targets, ...next };
  targetSubs.forEach((f) => f());
}
export function useTopTargets() {
  return useSyncExternalStore(
    (f) => (targetSubs.add(f), () => void targetSubs.delete(f)),
    () => targets,
    () => targets,
  );
}
/** Used by <TopBar>: claim parts of the bar while mounted. */
export function useTopBarClaim(app: AppId, claim: TopBarClaim) {
  const key = JSON.stringify(claim);
  useEffect(() => bars.add(app, JSON.parse(key) as TopBarClaim), [app, key]);
}
/** Used by <LargeTitle>: while mounted the bar's title is tucked away until the big one scrolls under the bar. */
export function useLargeTitleClaim(app: AppId, tucked: () => boolean, sub: (f: () => void) => () => void) {
  const ref = useRef({ tucked, sub });
  ref.current = { tucked, sub };
  useEffect(() => larges.add(app, { tucked: () => ref.current.tucked(), sub: (f) => ref.current.sub(f) }), [app]);
}
/** The shell: is the bar's title tucked away right now (a large title on screen)? */
export function useTitleTucked(app: AppId | 'settings') {
  useSlot(larges);
  const lt = app === 'settings' ? null : larges.latest(app);
  const [, bump] = useState(0);
  useEffect(() => (lt ? lt.sub(() => bump((n) => n + 1)) : undefined), [lt]);
  return lt ? { large: true, tucked: lt.tucked() } : { large: false, tucked: false };
}

/* ---------- read by the shell ---------- */

function useSlot<T>(s: ReturnType<typeof slot<T>>) {
  useSyncExternalStore(s.subscribe, s.version, s.version);
  return s;
}

/** What the app on screen asked the shell for. */
export function useChrome(app: AppId | 'settings') {
  const c = useSlot(creates);
  const t = useSlot(titles);
  const s = useSlot(settings);
  const f = useSlot(focused);
  const b = useSlot(bars);
  const sb = useSlot(sectionBars);
  const isApp = app !== 'settings';
  const top = f.latest('*');
  return {
    create: isApp ? c.latest(app) : null,
    title: isApp ? t.latest(app) : null,
    settings: isApp ? s.all(app) : [],
    focused: !!top,
    back: top?.back,
    bar: isApp ? b.latest(app) : null,
    sections: isApp ? sb.latest(app) : null,
  };
}

/* ---------- The app's menu (its sidebar), opened from the title on Clear glass phones (board 07.0b) ---------- */

let appMenu: (() => void) | null = null;
const appMenuSubs = new Set<() => void>();
/** Used by the shell's top bar: what opens the app's sidebar, or null where the title doesn't open it. */
export function setAppMenu(open: (() => void) | null) {
  const changed = !!open !== !!appMenu;
  appMenu = open;
  if (changed) appMenuSubs.forEach((f) => f());
}
/** Opens the app's sidebar (what the shell's title opens), from a title an app draws itself. Pass the click (or the
 *  button) so focus goes back to that title when the drawer closes. */
export function openAppMenu(from?: unknown) {
  if (!appMenu) return;
  noteMenuOpener(from);
  appMenu();
}
/** Whether a title should open the app's sidebar right now. */
export function useAppMenu() {
  return useSyncExternalStore(
    (f) => (appMenuSubs.add(f), () => void appMenuSubs.delete(f)),
    () => !!appMenu,
    () => false,
  );
}
