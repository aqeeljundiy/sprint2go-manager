// The operator console in Clear glass, at /admin/v2 (boards 09, design/ds2/p_admin.py; design/BUILD-V2.md).
// The same window as the app: a top bar, a rail of the console's six groups (Today, Support, Customers, Business, System,
// Team) the way the app's rail holds apps, and a sidebar with the open group's pages and tabs, the way Mail's sidebar holds
// folders. Today has no sidebar, like Home. Every page and tab of the console has a place here; nothing is cut.
// Phones keep the console's own menu (no phone boards yet).
import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  BadgePercent,
  Banknote,
  Bot,
  Building2,
  ChartColumn,
  ChartLine,
  Database,
  Flag,
  GitBranch,
  HeartPulse,
  History,
  Inbox,
  Infinity as InfinityIcon,
  KeyRound,
  LayoutGrid,
  LifeBuoy,
  Mail,
  Megaphone,
  MessageSquareText,
  ReceiptText,
  Search,
  Server,
  Settings,
  Shield,
  ShieldUser,
  Sparkles,
  Sun,
  TrafficCone,
  TrendingUp,
  TriangleAlert,
  Users,
  UsersRound,
} from 'lucide-react';
import { t, tx } from '../i18n';
import { adminPath, appHome } from '../surface';
import { Wordmark } from '../components/Logo';

type Link = { to: string; label: string; icon: LucideIcon; badge?: number };
type Group = { id: string; label: string; icon: LucideIcon; heads: { head?: string; links: Link[] }[] };

/** The six groups and what each one holds. `open`: new and open tickets (a dot on Support, the number in its sidebar). */
export const glassGroups = (open: number): Group[] => [
  { id: 'today', label: t('Today'), icon: Sun, heads: [] },
  {
    id: 'support',
    label: tx('area', 'Support'),
    icon: LifeBuoy,
    heads: [
      { links: [{ to: '/admin/tickets', label: t('Tickets'), icon: Inbox, badge: open }] },
      { head: t('Set up'), links: [{ to: '/admin/team/replies', label: t('Saved replies'), icon: MessageSquareText }] },
    ],
  },
  {
    id: 'customers',
    label: t('Customers'),
    icon: Building2,
    heads: [
      {
        links: [
          { to: '/admin/companies', label: t('Companies'), icon: Building2 },
          { to: '/admin/people', label: t('People'), icon: Users },
          { to: '/admin/whitelist', label: t('Unlimited'), icon: InfinityIcon },
        ],
      },
    ],
  },
  {
    id: 'business',
    label: t('Business'),
    icon: ChartColumn,
    heads: [
      {
        head: tx('nav', 'Money'),
        links: [
          { to: '/admin/money/revenue', label: t('Revenue'), icon: ChartLine },
          { to: '/admin/money/invoices', label: t('Invoices'), icon: ReceiptText },
          { to: '/admin/money/plans', label: t('Plans & coupons'), icon: BadgePercent },
        ],
      },
      {
        head: 'AI',
        links: [
          { to: '/admin/ai/margin', label: t('Margin'), icon: Sparkles },
          { to: '/admin/ai/keys', label: t('Our keys'), icon: KeyRound },
          { to: '/admin/ai/models', label: t('Models per job'), icon: GitBranch },
          { to: '/admin/ai/prices', label: t('Prices'), icon: Banknote },
          { to: '/admin/ai/accounts', label: t('Subscriptions'), icon: UsersRound },
        ],
      },
      {
        head: t('Growth and product'),
        links: [
          { to: '/admin/growth', label: t('Growth'), icon: TrendingUp },
          { to: '/admin/product/announcements', label: t('Announcements'), icon: Megaphone },
          { to: '/admin/product/flags', label: t('Feature flags'), icon: Flag },
          { to: '/admin/product/broadcasts', label: t('Email to owners'), icon: Mail },
          { to: '/admin/product/maintenance', label: t('Maintenance'), icon: TrafficCone },
        ],
      },
    ],
  },
  {
    id: 'system',
    label: t('System'),
    icon: Server,
    heads: [
      {
        head: t('Platform'),
        links: [
          { to: '/admin/platform/health', label: t('Health'), icon: HeartPulse },
          { to: '/admin/platform/mail', label: t('Mail'), icon: Mail },
          { to: '/admin/platform/errors', label: t('Errors'), icon: TriangleAlert },
          { to: '/admin/platform/backups', label: t('Backups'), icon: Database },
          { to: '/admin/platform/safety', label: t('Safety'), icon: Shield },
        ],
      },
    ],
  },
  {
    id: 'team',
    label: t('Team'),
    icon: ShieldUser,
    heads: [
      {
        links: [
          { to: '/admin/team/operators', label: t('Operators'), icon: UsersRound },
          { to: '/admin/team/audit', label: t('Audit log'), icon: History },
          { to: '/admin/team/agents', label: t('Agent access'), icon: Bot },
          { to: '/admin/team/settings', label: t('Settings'), icon: Settings },
        ],
      },
    ],
  },
];

/** The first tab of each page with tabs, so /admin/money and /admin/money/revenue light the same row. */
const FIRST: Record<string, string> = { money: 'revenue', ai: 'margin', product: 'announcements', platform: 'health', team: 'operators' };

/** Which group an address belongs to. */
export function groupOf(section: string, a: string): string {
  if (section === 'tickets' || (section === 'team' && a === 'replies')) return 'support';
  if (section === 'companies' || section === 'people' || section === 'whitelist') return 'customers';
  if (section === 'money' || section === 'ai' || section === 'growth' || section === 'product') return 'business';
  if (section === 'platform') return 'system';
  if (section === 'team') return 'team';
  return 'today';
}

/** Whether a sidebar row is the page that's open (a company or a ticket keeps its list lit). */
function isOn(to: string, section: string, a: string) {
  const [, , s = '', tab = ''] = to.split('/');
  if (s !== section) return false;
  if (!tab) return true;
  return (a || FIRST[section]) === tab;
}

type Go = (to: string) => void;

const linkProps = (to: string, go: Go) => ({
  href: adminPath(to),
  onClick: (e: React.MouseEvent) => {
    if (e.metaKey || e.ctrlKey) return;
    e.preventDefault();
    go(to);
  },
});

/** The top bar: the console's name, search in the middle, then you. */
export function GlassTop({ onSearch, me }: { onSearch: () => void; me: ReactNode }) {
  return (
    <header className="ag-top">
      <div className="ag-brand">
        <Wordmark height={20} />
        <span className="ag-tag">{t('Operator')}</span>
      </div>
      <button type="button" className="ag-search" onClick={onSearch}>
        <Search size={16} />
        <span>{t('Search companies, people, tickets and invoices')}</span>
        <kbd>Ctrl K</kbd>
      </button>
      <div className="ag-tools">{me}</div>
    </header>
  );
}

/** The rail: the six groups, each opening its first page; the app at the foot. */
export function GlassRail({ groups, here, go }: { groups: Group[]; here: string; go: Go }) {
  return (
    <nav className="ag-rail" aria-label={t('Backend')}>
      {groups.map((g) => {
        const first = g.heads[0]?.links[0]?.to ?? '/admin';
        const needs = g.heads.some((h) => h.links.some((l) => (l.badge ?? 0) > 0));
        return (
          <a key={g.id} {...linkProps(first, go)} className={`ag-rail-item${here === g.id ? ' on' : ''}`} aria-current={here === g.id ? 'page' : undefined}>
            <span className="ag-rail-icon">
              <g.icon size={22} />
              {needs && <i aria-hidden />}
            </span>
            <span className="ag-rail-label">{g.label}</span>
          </a>
        );
      })}
      <span className="ag-rail-gap" />
      <a className="ag-rail-item" href={appHome}>
        <span className="ag-rail-icon">
          <LayoutGrid size={22} />
        </span>
        <span className="ag-rail-label">{t('App')}</span>
      </a>
    </nav>
  );
}

/** The open group's pages and tabs. Not drawn for Today. */
export function GlassSide({ group, section, a, go }: { group: Group | undefined; section: string; a: string; go: Go }) {
  if (!group || !group.heads.length) return null;
  return (
    <aside className="ag-side" aria-label={group.label}>
      <h2 className="ag-side-title">{group.label}</h2>
      {group.heads.map((h, i) => (
        <div key={h.head ?? i} className="ag-side-group">
          {h.head && <span className="ag-side-head">{h.head}</span>}
          {h.links.map((l) => {
            const on = isOn(l.to, section, a);
            return (
              <a key={l.to} {...linkProps(l.to, go)} className={`ag-side-item${on ? ' on' : ''}`} aria-current={on ? 'page' : undefined}>
                <l.icon size={16} />
                <span>{l.label}</span>
                {l.badge ? <em>{l.badge}</em> : null}
              </a>
            );
          })}
        </div>
      ))}
    </aside>
  );
}
