import { Children, Fragment, isValidElement, useEffect, useState, type ReactElement, type ReactNode } from 'react';
import { Briefcase, CalendarDays, MessageSquare, Table2 } from 'lucide-react';
import { term } from '../terms';
import { Bell, Building2, ChevronRight, CreditCard, FlaskConical, FolderInput, Globe, HardDrive, Keyboard, LayoutGrid, LifeBuoy, ListChecks, LogOut, Mail, Palette, ShieldCheck, Sparkles, Stamp, UserRound, Users, Video, type LucideIcon } from 'lucide-react';
import type { SettingsSection } from './AccountMenu';
import { glass } from '../surface';
import { t } from '../i18n';
import { usePhone } from '../mobile/media';

/**
 * v2 Settings on a computer (boards 05): one sidebar in five groups, You, Apps, Company, Billing and Help. The group you
 * are in is open, the others fold. It replaces v1's You / Company switch: every page is in the one list, and each page
 * keeps its tabs (Mail's seven pages are tabs of Mail).
 */
interface Item {
  id: string;
  label: () => string;
  icon: LucideIcon;
  tabs: SettingsSection[];
}
interface Group {
  id: string;
  head: () => string;
  items: Item[];
}

export const V2_GROUPS: Group[] = [
  {
    id: 'you',
    head: () => t('You'),
    items: [
      { id: 'account', label: () => t('Account'), icon: UserRound, tabs: ['account'] },
      { id: 'notifications', label: () => t('Notifications'), icon: Bell, tabs: ['notifications'] },
      { id: 'appearance', label: () => t('Appearance'), icon: Palette, tabs: ['appearance'] },
      { id: 'shortcuts', label: () => t('Shortcuts'), icon: Keyboard, tabs: ['shortcuts'] },
    ],
  },
  {
    id: 'apps',
    head: () => t('Apps'),
    items: [
      { id: 'myapps', label: () => t('Your apps'), icon: LayoutGrid, tabs: ['myapps', 'ai-apps', 'apps'] },
      { id: 'mail', label: () => t('Mail'), icon: Mail, tabs: ['mail', 'mailaccess', 'mailapps', 'mailstorage', 'mailboxes', 'mailgroups', 'mailrules'] },
      { id: 'chat', label: () => t('Chat'), icon: MessageSquare, tabs: ['app-chat'] },
      { id: 'calendar', label: () => t('Calendar'), icon: CalendarDays, tabs: ['app-calendar'] },
      { id: 'tasks', label: () => t('Tasks'), icon: ListChecks, tabs: ['stages'] },
      { id: 'projects', label: () => term.Many, icon: Briefcase, tabs: ['app-projects'] },
      { id: 'meetings', label: () => t('Meetings'), icon: Video, tabs: ['meetings'] },
      { id: 'tables', label: () => t('Tables'), icon: Table2, tabs: ['app-tables'] },
      { id: 'drive', label: () => t('Drive'), icon: HardDrive, tabs: ['app-drive'] },
    ],
  },
  {
    id: 'company',
    head: () => t('Company'),
    items: [
      { id: 'workspace', label: () => t('General'), icon: Building2, tabs: ['workspace'] },
      { id: 'people', label: () => t('People and teams'), icon: Users, tabs: ['members', 'teams', 'permissions', 'clients'] },
      { id: 'brand', label: () => t('Brand'), icon: Stamp, tabs: ['agency'] },
      { id: 'email', label: () => t('Email and domains'), icon: Globe, tabs: ['domains', 'email'] },
      { id: 'ai', label: () => t('AI'), icon: Sparkles, tabs: ['ai'] },
      { id: 'security', label: () => t('Security'), icon: ShieldCheck, tabs: ['security'] },
      { id: 'import', label: () => t('Import'), icon: FolderInput, tabs: ['import'] },
    ],
  },
  {
    id: 'billing',
    head: () => t('Billing'),
    items: [
      { id: 'billing', label: () => t('Plan'), icon: CreditCard, tabs: ['billing'] },
      { id: 'storage', label: () => t('Storage'), icon: HardDrive, tabs: ['storage'] },
    ],
  },
  {
    id: 'help',
    head: () => t('Help'),
    items: [
      { id: 'help', label: () => t('Help and support'), icon: LifeBuoy, tabs: ['help'] },
      { id: 'developer', label: () => t('Developer'), icon: FlaskConical, tabs: ['developer'] },
    ],
  },
];

/** The v2 groups with only the pages this person has; the item a section belongs to. */
export function v2Nav(has: Set<SettingsSection>) {
  const groups = V2_GROUPS.map((g) => ({ ...g, items: g.items.map((i) => ({ ...i, tabs: i.tabs.filter((x) => has.has(x)) })).filter((i) => i.tabs.length) })).filter((g) => g.items.length);
  return groups;
}

export function SettingsNavV2({ has, section, onSection, companyName, companySwitch, onSignOut }: { has: Set<SettingsSection>; section: SettingsSection; onSection: (s: SettingsSection) => void; companyName: string; companySwitch?: ReactNode; onSignOut?: () => void }) {
  const groups = v2Nav(has);
  const here = groups.find((g) => g.items.some((i) => i.tabs.includes(section)))?.id;
  const [open, setOpen] = useState<Set<string>>(() => new Set(here ? [here] : []));
  // The group you are in is open and the others fold, also after a page opens from search, a gear or a link.
  useEffect(() => {
    if (here) setOpen(new Set([here]));
  }, [here]);
  const toggle = (id: string) => setOpen((o) => {
    const n = new Set(o);
    if (n.has(id)) n.delete(id);
    else n.add(id);
    return n;
  });
  return (
    <div className="sn2">
      {groups.map((g) => {
        const on = open.has(g.id);
        return (
          <div key={g.id} className="sn2-group">
            <button type="button" className="sn2-head" aria-expanded={on} onClick={() => toggle(g.id)}>
              <span>{g.head()}</span>
              {g.id === 'company' && !companySwitch && <small>{companyName}</small>}
              <ChevronRight size={14} className={`rot-chev${on ? ' open' : ''}`} aria-hidden />
            </button>
            <div className={`fold${on ? ' open' : ''}`}>
              <div className="fold-in">
                {g.id === 'company' && companySwitch}
                {g.items.map((i) => {
                  const Icon = i.icon;
                  const sel = i.tabs.includes(section);
                  return (
                    <button key={i.id} type="button" className={sel ? 'on' : ''} aria-current={sel ? 'page' : undefined} tabIndex={on ? 0 : -1} onClick={() => onSection(i.tabs[0])} title={i.label()}>
                      <Icon size={16} /> <span className="nav-name">{i.label()}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        );
      })}
      {onSignOut && (
        <div className="sn2-foot">
          <button type="button" onClick={onSignOut}>
            <LogOut size={16} /> <span className="nav-name">{t('Sign out')}</span>
          </button>
        </div>
      )}
    </div>
  );
}

/**
 * v2: a settings page as cards on the grey ground (boards 05). The page title and its intro stay on the ground; every
 * h3 starts a new card with what follows it. v1 and phones render the children as they are.
 */
export function SetCards({ children }: { children: ReactNode }) {
  const phone = usePhone(); // phones keep their own grouped lists (src/mobile/settings.css)
  if (!glass || phone) return <>{children}</>;
  const flat: ReactNode[] = [];
  const add = (n: ReactNode) =>
    Children.toArray(n).forEach((c) => {
      if (isValidElement(c) && c.type === Fragment) add((c as ReactElement<{ children?: ReactNode }>).props.children);
      else flat.push(c);
    });
  add(children);
  const head: ReactNode[] = [];
  const cards: ReactNode[][] = [];
  for (const c of flat) {
    const tag = isValidElement(c) ? c.type : null;
    const intro = isValidElement(c) && typeof (c.props as { className?: string }).className === 'string' && /\bset-intro\b/.test((c.props as { className: string }).className);
    if (!cards.length && (tag === 'h2' || intro)) head.push(c);
    else if (tag === 'h3' || !cards.length) cards.push([c]);
    else cards[cards.length - 1].push(c);
  }
  return (
    <>
      {head}
      <div className="s2-cards">
        {cards.map((c, i) => (
          <section key={isValidElement(c[0]) && c[0].key != null ? String(c[0].key) : i} className="s2-card">
            {c}
          </section>
        ))}
      </div>
    </>
  );
}
