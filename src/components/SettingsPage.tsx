import { WaitingToJoin } from './JoinRequests';
import { appHome, glass } from '../surface';
import { SettingsNavV2, SetCards, V2_GROUPS } from './SettingsV2';
import { lazy, Suspense, useEffect, useState, type ReactNode } from 'react';
import { primaryDomain } from '../domains';
import { SmoothHeight, useLeaving } from './ui/Smooth';
import { PushScreen } from './ui/PushScreen';
import { usePhone } from '../mobile/media';
import { doneSettingsList, takeSettingsList } from './settingsList';
import { term, brand as product } from '../terms';
import { Briefcase, CalendarDays, MessageSquare, Table2 } from 'lucide-react';
import { Handshake, Ban, Bell, Building2, ChevronDown, ChevronRight, Columns3, CreditCard, HardDrive, KeyRound, KeySquare, Stamp, LayoutGrid, UserPlus, Inbox, Plus, Sparkles, Trash2, Users, Keyboard, Menu, Palette, PenLine, ShieldCheck, UserRound, Video, type LucideIcon, FlaskConical, Send, LifeBuoy, FolderInput, Search, ArrowUpDown, X, ArrowLeft, UserX, UserCheck } from 'lucide-react';
import { postJson } from './mail/teamsApi';
import { ACCENTS, type Settings, DEFAULT_SCALE } from '../settings';
import { mailState, type MailState } from '../mailStatus';
import { BackupEmailRow } from './BackupEmail';
import { tj } from '../i18n/tj';
import { DEFAULT_PERMISSIONS } from '../types';
import type { Account, AISettings, AppId, BlockRule, CalendarDef, DriveItem, HomeTemplateId, MeetingSettings, Plan, Role, StorageSettings, Team, Todo, User, Workspace } from '../types';
import { Globe } from 'lucide-react';
import { HOLIDAY_COUNTRIES } from '../data/holidays';
import { LinkRow } from './admin/AdminMore';
import { AppsSection, MyAppsSection, MeetingsSection, PermissionsSection, SecuritySection, StorageSection, TeamsLink } from './admin/AdminMore';
import { trialPlan } from '../data/workspaces';
import { Badge, PersonCell } from './ui/Person';
import { BrandFields } from './WorkspaceForms';
import { WorkspaceLogo } from './WorkspaceLogo';
import type { SettingsSection } from './AccountMenu';
import { PhotoPicker } from './PhotoPicker';
import { accessFor } from '../clientView';
import { Select } from './ui/Select';
import { zoneOptions } from './ui/zones';
import { SUMMARY_HOUR, companyTz } from '../jobTimes';
import { changePassword, server, signOut } from '../sync';
import { EmailSetupGuide, providerLabel } from './EmailSetupGuide';
import { caps } from '../caps';
import { hasBranding } from '../data/pricing';
import { relative } from '../utils';
import { PROJECT_TYPES } from '../terms';
import { TwoStepRow } from './TwoStep';
import { DemoCompanyBlock, type DemoSettings } from './DemoCompany';
import { AI_APPS_SECTION, AiAppsPage } from './AiAppsPage';
import { BarDefaults } from '../mobile/BarDefaults';
import { MAIL_APPS_SECTION, PhoneMailApps } from './PhoneMailApps';

const TaskStagesSection = lazy(() => import('./admin/TaskStages').then((m) => ({ default: m.TaskStagesSection })));
const DomainsSection = lazy(() => import('./admin/Domains').then((m) => ({ default: m.DomainsSection })));
const AISection = lazy(() => import('./admin/AISection').then((m) => ({ default: m.AISection })));
const BillingSection = lazy(() => import('./admin/BillingSection').then((m) => ({ default: m.BillingSection })));
const UnlimitedSection = lazy(() => import('./admin/UnlimitedSection').then((m) => ({ default: m.UnlimitedSection })));
const ClientAccessForm = lazy(() => import('./admin/ClientAccessForm').then((m) => ({ default: m.ClientAccessForm })));
const AgencySection = lazy(() => import('./admin/AgencySection').then((m) => ({ default: m.AgencySection })));
const EmailDeliverySection = lazy(() => import('./admin/EmailDelivery').then((m) => ({ default: m.EmailDeliverySection })));
const HelpSection = lazy(() => import('./HelpSection').then((m) => ({ default: m.HelpSection })));
const NotificationSettings = lazy(() => import('./NotificationSettings').then((m) => ({ default: m.NotificationSettings })));
const ImportSection = lazy(() => import('./imports/ImportSection').then((m) => ({ default: m.ImportSection })));
// Mail for teams: delegation, forwarding and POP; mail storage; groups and shared inboxes; retention and rules.
import { MAIL_ACCESS_SECTION, MailAccess } from './mail/MailAccess';
import { MAIL_STORAGE_SECTION, MailStorage } from './mail/MailStorage';
import { MAIL_GROUPS_SECTION, MailGroups } from './mail/MailGroups';
import { MAIL_RULES_SECTION, MailRules } from './mail/MailRules';
import { Avatar } from './Avatar';
import { SettingsSearch } from './SettingsSearch';
import { registerSettings } from '../settingsIndex';
import { ChoiceRow, Group, GRow } from './ui/Grouped';
import { ProfileDetailsFields, ProfileDetailsPhone, type ProfilePatch } from './ProfileDetails';
import { AccountPhone, DeleteAccountPhone, DeleteFacts, deleteTyped, MailPhone, MailboxesPhone, MembersPhone, PasswordPhone, WorkspacePhone } from './SettingsPhone';
import { SignaturesDesktop, WritingDesktop } from './mail/MailWriting';
import { fmtSize } from '../data/drive';
import { planName } from '../data/pricing';
import { LANGS, getLang, mark, t, tn, type Lang, tx } from '../i18n';
import { fmtDate, fmtTime } from '../i18n/format';

const SECTIONS: { id: SettingsSection; name: string; icon: LucideIcon; group: 'Company' | 'You' }[] = [
  { id: 'workspace', name: mark('General'), icon: Building2, group: 'Company' },
  { id: 'members', name: mark('Members'), icon: UserPlus, group: 'Company' },
  { id: 'mailboxes', name: mark('Shared inboxes'), icon: Inbox, group: 'Company' },
  { id: 'domains', name: mark('Domains'), icon: Globe, group: 'Company' },
  { id: 'email', name: mark('Email delivery'), icon: Send, group: 'Company' },
  { id: 'permissions', name: mark('Permissions'), icon: KeySquare, group: 'Company' },
  { id: 'agency', name: mark('Client portal & brand'), icon: Stamp, group: 'Company' },
  { id: 'teams', name: mark('Teams'), icon: Users, group: 'Company' },
  { id: 'stages', name: mark('Task stages'), icon: Columns3, group: 'Company' },
  { id: 'clients', get name() { return t('{Who} access', { who: term.who }); }, icon: Handshake, group: 'Company' },
  { id: 'apps', get name() { return glass ? mark('Company apps') : mark('Apps & chat'); }, icon: LayoutGrid, group: 'Company' }, // v2: chat has its own page
  { id: 'meetings', name: mark('Meetings'), icon: Video, group: 'Company' },
  { id: 'ai', name: mark('AI'), icon: Sparkles, group: 'Company' },
  { id: 'billing', name: mark('Plan & billing'), icon: CreditCard, group: 'Company' },
  { id: 'storage', name: mark('Storage'), icon: HardDrive, group: 'Company' },
  { id: 'security', name: mark('Security & data'), icon: ShieldCheck, group: 'Company' },
  MAIL_GROUPS_SECTION,
  MAIL_RULES_SECTION,
  { id: 'import', name: mark('Import'), icon: FolderInput, group: 'Company' },
  { id: 'account', name: mark('Account'), icon: UserRound, group: 'You' },
  { id: 'appearance', name: mark('Appearance'), icon: Palette, group: 'You' },
  { id: 'myapps', name: mark('Your apps'), icon: LayoutGrid, group: 'You' },
  { id: 'mail', name: mark('Mail & signature'), icon: PenLine, group: 'You' },
  MAIL_APPS_SECTION,
  MAIL_ACCESS_SECTION,
  MAIL_STORAGE_SECTION,
  AI_APPS_SECTION,
  { id: 'notifications', name: mark('Notifications'), icon: Bell, group: 'You' },
  { id: 'help', name: mark('Help & support'), icon: LifeBuoy, group: 'You' },
  { id: 'shortcuts', name: mark('Shortcuts'), icon: Keyboard, group: 'You' },
  { id: 'developer', name: mark('Developer'), icon: FlaskConical, group: 'You' },
  // v2 only (boards 05.14, 05.15): one page per app. Each gathers what belongs to that app; the settings keep their
  // other homes too (Permissions, General, Apps).
  { id: 'app-chat', name: mark('Chat'), icon: MessageSquare, group: 'Company' },
  { id: 'app-calendar', name: mark('Calendar'), icon: CalendarDays, group: 'Company' },
  { id: 'app-projects', get name() { return term.Many; }, icon: Briefcase, group: 'Company' },
  { id: 'app-tables', name: mark('Tables'), icon: Table2, group: 'Company' },
  { id: 'app-drive', name: mark('Drive'), icon: HardDrive, group: 'Company' },
];
registerSettings(glass ? SECTIONS : SECTIONS.filter((x) => !x.id.startsWith('app-'))); // Settings search and ⌘K: which pages exist (the app pages only on /v2)


/** Settings the demo company leaves out: they reach the real world (billing, AI keys, mail delivery, brand, security). */
const DEMO_OUT: SettingsSection[] = ['email', 'agency', 'ai', 'billing', 'storage', 'security', 'import', 'mailapps', 'mailaccess', 'mailstorage', 'mailgroups', 'mailrules'];

const SHORTCUTS: [string, string[]][] = [
  [mark('Compose'), ['C']],
  [mark('Search'), ['/']],
  [mark('Next / previous conversation'), ['J', 'K']],
  [mark('Reply'), ['R']],
  [mark('Archive'), ['E']],
  [mark('Delete'), ['#']],
  [mark('Star'), ['S']],
  [mark('Mark unread'), ['U']],
  [mark('Send'), ['⌘', '↵']],
  [mark('Collapse sidebar'), ['[']],
  [mark('Switch workspace'), ['⌥', '1–9']],
  [mark('Search everything'), ['⌘', 'K']],
  [mark('Ask AI'), ['⌘', 'J']],
  [mark('Go to Home / Mail / Chat / Tasks'), ['G', mark('then H / M / C / T')]],
  [mark('Go to Calendar / Drive / Meet'), ['G', mark('then L / D / E')]],
  [mark('Tasks: new task'), ['N']],
  [mark('Calendar: today'), ['T']],
  [mark('Calendar: day / week / month'), ['D', 'W', 'M']],
];

interface Props {
  email: string;
  settings: Settings;
  update: (p: Partial<Settings>) => void;
  section: SettingsSection;
  onSection: (s: SettingsSection) => void;
  usage?: { mail: number; drive: number; media: number; quota: number };
  onMenu: () => void;
  workspace: Workspace;
  workspaces?: Workspace[];
  onSwitchWorkspace?: (id: string) => void;
  onWorkspace: (p: Partial<Workspace>) => void;
  /** Public holidays in everyone's calendar: a country, or none. */
  onHolidays: (country: string | null) => void;
  holidayCal?: CalendarDef; // the company's holiday calendar, for whether it's keeping up
  onAddAccount: () => void;
  onRemoveAccount: (id: string) => void;
  mailExtras?: React.ReactNode; // Mail & signature: out of office for your mailboxes
  users: User[];
  me: string; // current user id
  onPhoto?: (photo: string | undefined) => void;
  onProfile?: (patch: ProfilePatch) => void; // pronouns, phone, department, location, manager
  onPreviewOnboarding?: () => void;
  myApps?: { hidden: AppId[]; asked: AppId[]; onHidden: (l: AppId[]) => void; onAsk: (id: AppId) => void; onEdit?: () => void }; // onEdit: phones, Edit apps (the launcher's order)
  myRole: Role;
  onInvite: () => void;
  onRole: (userId: string, role: Role) => void;
  onSuspendMember?: (userId: string, suspended: boolean) => void;
  onUpdateMember?: (userId: string, patch: Partial<Pick<User, 'name' | 'photo' | 'title' | 'department'>>) => void;
  onRemoveMember: (userId: string) => void;
  /** Who opens a mailbox; `readOnly` (when given) also sets who of them can only read a shared inbox. */
  onAccess: (accountId: string, users: string[], readOnly?: string[]) => void;
  blocked: BlockRule[];
  onUnblock: (id: string) => void;
  admin: {
    people: number;
    teams: Team[];
    drive: DriveItem[];
    byChannel: { name: string; size: number }[];
    onTeams: (t: Team[]) => void;
    onOpenTeams: (id?: string) => void;
    onTeamHome: (teamId: string, t: HomeTemplateId) => void;
    onAI: (a: AISettings) => void;
    onPlan: (p: Plan) => void;
    onMeetings: (m: MeetingSettings) => void;
    onStorage: (s: StorageSettings) => void;
    onExport: () => void;
    onDelete: () => void;
    toast: (t: string) => void;
    tasks: Todo[]; // the company's tasks, for Task stages (where a removed stage's tasks go)
    projects: { id: string; name: string; color: string }[]; // for "Keep everything for these projects" (chat history)
    onMoveTasks: (moves: { id: string; patch: Partial<Todo> }[]) => void;
  };
  /** Their own demo company: Help & support and Your apps bring it back; inside it, money, keys and mail setup stay out. */
  demo?: DemoSettings;
  /** Mail storage's cleanup: delete conversations for good, empty Spam or Trash, open one in Mail. */
  /** Each mailbox's state (src/mailStatus.ts), worked out in App where the mail is. */
  accountState?: Record<string, MailState>;
  mailTeams?: { onDelete: (threadIds: string[]) => void; onEmpty: (where: 'spam' | 'trash') => void; onOpen: (threadId: string) => void };
}

function Toggle({ on, onChange, label, hint }: { on: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  return (
    <label className="set-row toggle-row">
      <span>
        <strong>{label}</strong>
        {hint && <small>{hint}</small>}
      </span>
      <button role="switch" aria-checked={on} className={`switch ${on ? 'on' : ''}`} onClick={() => onChange(!on)}>
        <span />
      </button>
    </label>
  );
}

/** A role as people read it (the value stays 'member', 'admin' or 'owner'). */
const roleName = (r: Role) => (r === 'owner' ? t('Owner') : r === 'admin' ? t('Admin') : t('Member'));

/**
 * Phones: iOS Settings. Your account card first, then short groups of rows with coloured icons and the current value
 * on the right. Each section opens full screen over the list with Back. Keyboard shortcuts stay a desktop thing.
 */
const PHONE_PERSONAL_GROUPS: { id: string; head: () => string; rows: SettingsSection[] }[] = [
  { id: 'prefs', head: () => t('Preferences'), rows: ['notifications', 'appearance', 'myapps', 'ai-apps'] },
  { id: 'mymail', head: () => t('Your mail'), rows: ['mail', 'mailaccess', 'mailapps', 'mailstorage'] },
  { id: 'support', head: () => t('Support'), rows: ['help', 'developer'] },
];

const PHONE_WORKSPACE_GROUPS: { id: string; head: () => string; rows: SettingsSection[] }[] = [
  { id: 'company', head: () => t('Company'), rows: ['workspace', 'members', 'teams', 'permissions', 'clients', 'agency'] },
  { id: 'email', head: () => t('Email'), rows: ['mailboxes', 'domains', 'email', 'mailgroups', 'mailrules', 'import'] },
  { id: 'work', head: () => t('Work'), rows: ['stages', 'apps', 'meetings', 'ai'] },
  { id: 'plan', head: () => t('Plan and data'), rows: ['billing', 'storage', 'security'] },
];

/** v2 phones (board 07.16): one list in the computer's order, You, Apps, Company, Billing and Help; no You / Company switch. */
const PHONE_V2_GROUPS: { id: string; head: () => string; rows: SettingsSection[] }[] = [
  { id: 'you', head: () => t('You'), rows: ['notifications', 'appearance'] },
  { id: 'apps', head: () => t('Apps'), rows: ['myapps', 'ai-apps', 'apps', 'mail', 'mailaccess', 'mailapps', 'mailstorage', 'app-chat', 'app-calendar', 'stages', 'app-projects', 'meetings', 'app-tables', 'app-drive'] },
  { id: 'company', head: () => t('Company'), rows: ['workspace', 'members', 'teams', 'permissions', 'clients', 'agency', 'mailboxes', 'domains', 'email', 'mailgroups', 'mailrules', 'ai', 'security', 'import'] },
  { id: 'billing', head: () => t('Billing'), rows: ['billing', 'storage'] },
  { id: 'help', head: () => t('Help'), rows: ['help', 'developer'] },
];

interface NavBucket {
  id: string;
  label: () => string;
  icon: LucideIcon;
  tabs: SettingsSection[];
}

const DESKTOP_PERSONAL_NAV: NavBucket[] = [
  { id: 'account', label: () => t('Account'), icon: UserRound, tabs: ['account'] },
  { id: 'appearance', label: () => t('Appearance'), icon: Palette, tabs: ['appearance'] },
  { id: 'notifications', label: () => t('Notifications'), icon: Bell, tabs: ['notifications'] },
  { id: 'mymail', label: () => t('Your mail'), icon: PenLine, tabs: ['mail', 'mailapps', 'mailaccess', 'mailstorage'] },
  { id: 'myapps', label: () => t('Apps & AI'), icon: LayoutGrid, tabs: ['myapps', 'ai-apps'] },
  { id: 'shortcuts', label: () => t('Shortcuts'), icon: Keyboard, tabs: ['shortcuts'] },
  { id: 'help', label: () => t('Help & support'), icon: LifeBuoy, tabs: ['help', 'developer'] },
];

const DESKTOP_WORKSPACE_NAV: NavBucket[] = [
  { id: 'workspace', label: () => t('General'), icon: Building2, tabs: ['workspace'] },
  { id: 'people', label: () => t('People & access'), icon: Users, tabs: ['members', 'teams', 'permissions', 'clients', 'agency'] },
  { id: 'email', label: () => t('Email & domains'), icon: Globe, tabs: ['mailboxes', 'domains', 'email', 'mailgroups', 'mailrules'] },
  { id: 'work', label: () => t('Apps & workflow'), icon: LayoutGrid, tabs: ['apps', 'stages', 'meetings'] },
  { id: 'ai', label: () => t('AI'), icon: Sparkles, tabs: ['ai'] },
  { id: 'billing', label: () => t('Plan & storage'), icon: CreditCard, tabs: ['billing', 'storage'] },
  { id: 'security', label: () => t('Security & data'), icon: ShieldCheck, tabs: ['security', 'import'] },
];

function SettingsList({
  sections,
  ws,
  workspaces,
  onSwitchWorkspace,
  me,
  scope,
  onScope,
  values,
  onOpen,
}: {
  sections: typeof SECTIONS;
  ws: Workspace;
  workspaces?: Workspace[];
  onSwitchWorkspace?: (id: string) => void;
  me?: User;
  scope: 'personal' | 'workspace';
  onScope: (s: 'personal' | 'workspace') => void;
  values: Partial<Record<SettingsSection, string>>;
  onOpen: (id: SettingsSection) => void;
}) {
  const has = new Set(sections.map((x) => x.id));
  const company = ws.name || t('Workspace');
  const groups = glass ? PHONE_V2_GROUPS : scope === 'personal' ? PHONE_PERSONAL_GROUPS : PHONE_WORKSPACE_GROUPS;
  const you = glass || scope === 'personal';
  const companyPart = glass || scope === 'workspace';
  return (
    <div className="set-list g-page">
      {!glass && (
      <div className="set-list-scope">
        <div className="segmented wide" role="tablist" aria-label={t('Settings scope')}>
          <button type="button" role="tab" aria-selected={scope === 'personal'} className={scope === 'personal' ? 'on' : ''} onClick={() => onScope('personal')}>
            {t('You')}
          </button>
          <button type="button" role="tab" aria-selected={scope === 'workspace'} className={scope === 'workspace' ? 'on' : ''} onClick={() => onScope('workspace')}>
            {company}
          </button>
        </div>
      </div>
      )}
      {you && has.has('account') && me && (
        <div className="g-group">
          <div className="g-card">
            <button type="button" className="set-account" onClick={() => onOpen('account')}>
              <Avatar person={me} size={56} />
              <span className="set-account-text">
                <strong>{me.name}</strong>
                <small>{me.email}</small>
              </span>
              <ChevronRight size={18} className="g-chev" aria-hidden />
            </button>
          </div>
        </div>
      )}
      {companyPart && workspaces && workspaces.length > 1 && onSwitchWorkspace && (
        <Group title={glass ? undefined : t('Workspace')}>
          <ChoiceRow<string>
            label={glass ? t('Company') : t('Configuring')}
            value={ws.id}
            onChange={onSwitchWorkspace}
            options={workspaces.map((w) => ({ value: w.id, label: w.name || t('Untitled'), hint: primaryDomain(w) || undefined }))}
          />
        </Group>
      )}
      {groups.map((g) => {
        const rows = g.rows.filter((id) => has.has(id)).map((id) => sections.find((x) => x.id === id)!);
        if (!rows.length) return null;
        return (
          <Group key={g.id} title={g.head()}>
            {rows.map(({ id, name, icon }) => (
              // Plain icons, as on desktop: our look, not iOS's rainbow of coloured tiles.
              <GRow key={id} icon={icon} plainIcon label={t(name)} value={values[id]} onClick={() => onOpen(id)} />
            ))}
          </Group>
        );
      })}
      {/* Settings ends with Sign out and the version, as Slack and Linear do. */}
      {you && server.on && (
        <Group footer={`${product.name} ${t('version {v}', { v: '0.1.0' })}`}>
          <GRow label={t('Sign out')} danger onClick={() => void signOut()} />
        </Group>
      )}
    </div>
  );
}

/** One section: in place on desktop; on phones, full screen over the list while it's open. */
function SectionScreen({ phone, open, title, onBack, children }: { phone: boolean; open: boolean; title: string; onBack: () => void; children: ReactNode }) {
  if (!phone) return <>{children}</>;
  return open ? (
    <PushScreen title={title} backLabel={t('Settings')} onBack={onBack} className="settings-push">
      {children}
    </PushScreen>
  ) : null;
}

export function SettingsPage({ email, settings: s, update, section, onSection, usage, onMenu, workspace: ws, workspaces, onSwitchWorkspace, onWorkspace, onHolidays, holidayCal, onAddAccount, onRemoveAccount, mailExtras, users, me, onPhoto, onProfile, onPreviewOnboarding, myApps, myRole, onInvite, onRole, onSuspendMember, onUpdateMember, onRemoveMember, onAccess, blocked, onUnblock, admin, demo, embedded, mailTeams, accountState }: Props & { embedded?: boolean }) {
  // Phones: the list of sections, and the one open over it (Settings opened for one section starts on it).
  const onPhone = usePhone();
  const phone = onPhone && !embedded;
  const stateOf = (a: Account) => accountState?.[a.id] ?? mailState(a, ws);
  const [sectionOpen, setSectionOpen] = useState(() => !embedded && !takeSettingsList());
  useEffect(() => void (!embedded && doneSettingsList()), []); // eslint-disable-line react-hooks/exhaustive-deps
  const wsUsers = users.filter((u) => ws.members.some((m) => m.userId === u.id));
  const plan = ws.plan ?? trialPlan(ws.name, email);
  const [accessOpen, setAccessOpen] = useState<string | null>(null);
  const [routingGuide, setRoutingGuide] = useState(false);
  const [accessType, setAccessType] = useState(''); // Guest access: '' = every project, or one project type
  // A removed member or mailbox folds away instead of vanishing (the remove happens in a dialog or in App).
  const accountRows = useLeaving(ws.accounts.filter((a) => !a.temp), (a) => a.id);
  const canManage = myRole !== 'member';
  const realMail = server.on && !caps.demo; // a real server, not the standalone demo
  const perms = { ...DEFAULT_PERMISSIONS, ...ws.permissions };
  // Members see the company's money (plan, billing, AI costs) only when the company allows it.
  // The demo company has no money, keys, mail delivery or sign-in rules of its own: those are the real company's.
  const sections = SECTIONS.filter((x) => (canManage || perms.seeBilling || (x.id !== 'billing' && x.id !== 'ai' && x.id !== 'storage')) && (canManage || (x.id !== 'import' && x.id !== 'mailrules' && x.id !== 'domains')) && !(demo?.inDemo && DEMO_OUT.includes(x.id)) && (glass || !x.id.startsWith('app-')) && (x.id !== 'app-drive' || (canManage && !demo?.inDemo)));
  const meUser = users.find((u) => u.id === me);
  const scope: 'personal' | 'workspace' = (SECTIONS.find((x) => x.id === section)?.group ?? 'You') === 'You' ? 'personal' : 'workspace';
  const [phoneScope, setPhoneScope] = useState<'personal' | 'workspace'>(scope);
  useEffect(() => setPhoneScope(scope), [scope]);
  const switchScope = (next: 'personal' | 'workspace') => {
    if (next === scope) return;
    onSection(next === 'personal' ? 'account' : 'workspace');
  };
  const companyLabel = ws.name || t('Workspace');
  const searchPages = sections.map((x) => ({ ...x, scope: x.group === 'You' ? t('You') : companyLabel }));
  const hasSection = new Set(sections.map((x) => x.id));
  const desktopNav = (scope === 'personal' ? DESKTOP_PERSONAL_NAV : DESKTOP_WORKSPACE_NAV)
    .map((b) => ({ ...b, tabs: b.tabs.filter((id) => hasSection.has(id)) }))
    .filter((b) => b.tabs.length > 0);
  // v2 on a computer: one sidebar in five groups instead of the You / Company switch (boards 05).
  const v2nav = glass && !phone && !embedded;
  const v2Item = v2nav ? V2_GROUPS.flatMap((g) => g.items).find((i) => i.tabs.includes(section)) : undefined;
  const activeBucket = v2Item ? { id: v2Item.id, label: v2Item.label, icon: v2Item.icon, tabs: v2Item.tabs.filter((id) => hasSection.has(id)) } : desktopNav.find((b) => b.tabs.includes(section));
  const [routingOpen, setRoutingOpen] = useState(false);
  // Mail routing (some mail stays with Google or Microsoft): in place on desktop, its own screen on phones.
  const routingBlock = (
  <div className="set-block routing-block">
    <p className="small">
      {t('{domain} stays with {provider}, which passes mail for addresses it doesn’t know on to {product}.', { domain: primaryDomain(ws) || t('Your domain'), provider: providerLabel(ws.emailProvider), product: product.name })}{' '}
      {ws.mailRouting?.lastCheck
        ? ws.mailRouting.lastCheck.ok
          ? t('Last check {when}: working.', { when: relative(ws.mailRouting.lastCheck.at) })
          : t('Last check {when}: the test didn’t arrive. Check the routing rule.', { when: relative(ws.mailRouting.lastCheck.at) })
        : ws.mailRouting?.verifiedAt
          ? t('Checked {when} during setup.', { when: relative(ws.mailRouting.verifiedAt) })
          : t('Not checked yet: mail to {product} mailboxes may not arrive.', { product: product.name })}
    </p>
    {/* The server sends a real test each day when it can send mail (caps.routingCheck); the demo plays it. */}
    {(!realMail || caps.routingCheck) && (
      <Toggle
        on={ws.mailRouting?.dailyCheck ?? true}
        onChange={(v) => canManage && onWorkspace({ mailRouting: { ...(ws.mailRouting ?? {}), dailyCheck: v } })}
        label={t('Check every day')}
        hint={
          realMail
            ? t('Once a day we send a test to an address at {domain} that only {product} knows. If two tests in a row don’t arrive, admins get a notice and an email.', { domain: primaryDomain(ws) || t('your domain'), product: product.name }) +
              (ws.mailRouting?.verifiedAt ? '' : ` ${t('It starts once routing has worked.')}`)
            : t('A test email each morning. If it stops arriving, admins hear about it straight away. Runs once {product} mail is live.', { product: product.name })
        }
      />
    )}
    <button type="button" className="link-btn small" onClick={() => setRoutingGuide((x) => !x)}>
      {routingGuide ? t('Hide the setup steps') : t('Show the setup steps')}
    </button>
    <div className={`fold ${routingGuide ? 'open' : ''}`}>
      <div className="fold-in">
        <SmoothHeight>
          <EmailSetupGuide
            workspaceId={ws.id}
            mode="split"
            provider={ws.emailProvider ?? 'google'}
            domain={primaryDomain(ws) || ''}
            first={(users.find((u) => u.id === me)?.name ?? '').split(' ')[0].toLowerCase()}
            onAddMailbox={canManage ? onAddAccount : undefined}
            onVerified={() => onWorkspace({ mailRouting: { ...(ws.mailRouting ?? { dailyCheck: true }), verifiedAt: new Date().toISOString(), lastCheck: { at: new Date().toISOString(), ok: true } } })}
          />
        </SmoothHeight>
      </div>
    </div>
  </div>
  );
  // Public holidays: on General (v1) and on Settings › Calendar (v2).
  const holidaysField = (
    <div className="field">
      <label>{t('Public holidays')}</label>
      <Select
        value={ws.holidays?.country ?? ''}
        onChange={(v) => onHolidays(v || null)}
        label={t('Public holidays')}
        searchable
        options={[{ value: '', label: t('Don’t show holidays') }, ...HOLIDAY_COUNTRIES.map((c) => ({ value: c.code, label: t(c.name) }))]}
      />
      <small>
        {!ws.holidays
          ? t('Show your country’s public holidays as all-day items in everyone’s calendar here. Tasks due on a holiday get a note.')
          : holidayCal?.error
            ? holidayCal.syncedAt
              ? t('Couldn’t update them: {error} The list from {when} still shows.', { error: t(holidayCal.error), when: relative(holidayCal.syncedAt) })
              : t('Couldn’t update them: {error}', { error: t(holidayCal.error) })
            : holidayCal?.syncedAt
              ? t('In everyone’s calendar, and a note on tasks due that day. Checked {when}.', { when: relative(holidayCal.syncedAt) })
              : t('Adding them to everyone’s calendar…')}
      </small>
    </div>
  );
  const nameOf = (id: string) => (id === me ? t('You') : users.find((u) => u.id === id)?.name.split(' ')[0] ?? t('Someone'));

  return (
    <section className={`settings-pane view-enter${embedded ? ' embedded' : ''}${v2nav ? ' sn2-on' : ''}`}>
      {!v2nav && (
      <header className="settings-head">
        <div className="settings-head-id">
          <button className="icon-btn menu-btn" onClick={onMenu} aria-label={t('Open menu')}>
            <Menu size={18} />
          </button>
          {scope === 'personal' ? (
            <>
              {meUser && <Avatar person={meUser} size={28} />}
              <div className="settings-head-text">
                <h1>{t('Personal settings')}</h1>
                <span className="set-scope-sub">{email}</span>
              </div>
            </>
          ) : (
            <>
              <WorkspaceLogo ws={ws} size={28} />
              <div className="settings-head-text">
                <h1>{workspaces && workspaces.length > 1 ? t('Workspace settings') : t('{name} settings', { name: companyLabel })}</h1>
                <span className="set-scope-sub">{primaryDomain(ws) || t('Workspace')}</span>
              </div>
              {workspaces && workspaces.length > 1 && onSwitchWorkspace && (
                <Select<string>
                  value={ws.id}
                  onChange={onSwitchWorkspace}
                  label={t('Switch workspace')}
                  width={180}
                  options={workspaces.map((w) => ({ value: w.id, label: w.name || t('Untitled'), hint: primaryDomain(w) || undefined }))}
                />
              )}
            </>
          )}
        </div>
        <div className="settings-head-right">
          <div className="segmented" role="tablist" aria-label={t('Settings scope')}>
            <button type="button" role="tab" aria-selected={scope === 'personal'} className={scope === 'personal' ? 'on' : ''} onClick={() => switchScope('personal')}>
              {t('You')}
            </button>
            <button type="button" role="tab" aria-selected={scope === 'workspace'} className={scope === 'workspace' ? 'on' : ''} onClick={() => switchScope('workspace')}>
              {workspaces && workspaces.length > 1 ? t('Workspace') : companyLabel}
            </button>
          </div>
        </div>
      </header>
      )}
      <div className="settings-body">
        <nav className="settings-nav">
          {v2nav && (
            <div className="sn2-title">
              <button className="icon-btn menu-btn" onClick={onMenu} aria-label={t('Open menu')}>
                <Menu size={18} />
              </button>
              <h1>{t('Settings')}</h1>
            </div>
          )}
          <SettingsSearch pages={searchPages} phone={false} onOpen={(id) => onSection(id as SettingsSection)}>
          {v2nav ? (
            <SettingsNavV2
              has={hasSection}
              section={section}
              onSection={onSection}
              companyName={companyLabel}
              companySwitch={workspaces && workspaces.length > 1 && onSwitchWorkspace ? (
                <div className="sn2-switch">
                  <Select<string> value={ws.id} onChange={onSwitchWorkspace} label={t('Switch workspace')} width={200} options={workspaces.map((w) => ({ value: w.id, label: w.name || t('Untitled'), hint: primaryDomain(w) || undefined }))} />
                </div>
              ) : undefined}
              onSignOut={server.on ? () => void signOut() : undefined}
            />
          ) : desktopNav.map((b) => {
            const Icon = b.icon;
            const on = b.tabs.includes(section);
            return (
              <button key={b.id} className={on ? 'on' : ''} onClick={() => onSection(b.tabs[0])} title={b.label()}>
                <Icon size={16} /> <span className="nav-name">{b.label()}</span>
              </button>
            );
          })}
          {!v2nav && (
          <div className="settings-nav-jump">
            <button type="button" onClick={() => switchScope(scope === 'personal' ? 'workspace' : 'personal')}>
              {scope === 'personal' ? <Building2 size={14} /> : <UserRound size={14} />}
              <span className="nav-name">{scope === 'personal' ? t('{name} settings', { name: companyLabel }) : t('Personal settings')}</span>
            </button>
          </div>
          )}
          </SettingsSearch>
        </nav>
        {phone && (
          <SettingsSearch pages={searchPages} phone onOpen={(id) => (onSection(id as SettingsSection), setSectionOpen(true))}>
          <SettingsList
            sections={sections}
            ws={ws}
            workspaces={workspaces}
            onSwitchWorkspace={onSwitchWorkspace}
            me={meUser}
            scope={phoneScope}
            onScope={setPhoneScope}
            values={{
              billing: plan.unlimited ? t('Unlimited') : plan.trialEnds && Date.parse(plan.trialEnds) > Date.now() ? t('Trial, {n} days left', { n: Math.max(1, Math.ceil((Date.parse(plan.trialEnds) - Date.now()) / 86_400_000)) }) : planName(plan),
              storage: usage ? t('{used} of {total}', { used: fmtSize(usage.mail + usage.drive), total: fmtSize(usage.quota) }) : undefined,
              appearance: s.theme === 'dark' ? t('Dark') : s.theme === 'light' ? t('Light') : t('Automatic'),
            }}
            onOpen={(id) => (onSection(id), setSectionOpen(true))}
          />
          </SettingsSearch>
        )}

        <SectionScreen phone={phone} open={sectionOpen} title={t(SECTIONS.find((x) => x.id === section)?.name ?? 'Settings')} onBack={() => setSectionOpen(false)}>
        <div className="settings-content" key={section}>
          <Suspense fallback={<p className="muted small">{t('Loading…')}</p>}>
          {!phone && !embedded && activeBucket && activeBucket.tabs.length > 1 && (
            <div className="settings-subtabs segmented" role="tablist" aria-label={activeBucket.label()}>
              {activeBucket.tabs.map((id) => {
                const sec = sections.find((x) => x.id === id);
                if (!sec) return null;
                return (
                  <button key={id} type="button" role="tab" aria-selected={section === id} className={section === id ? 'on' : ''} onClick={() => onSection(id)}>
                    {t(sec.name)}
                  </button>
                );
              })}
            </div>
          )}
          {section === 'workspace' && (
            <SetCards>
              <h2>{t('General')}</h2>
              <p className="set-intro">
                {demo?.inDemo ? t('This is your demo company: change anything here, nothing leaves it. Billing, AI keys, mail delivery and security are set in your real company.') : t('Each business gets its own brand, mailboxes, calendar and drive.')}
              </p>
              {onPhone ? (
                <div className="set-rows">
                  <WorkspacePhone ws={ws} canManage={canManage} onWorkspace={onWorkspace} onHolidays={onHolidays} holidayCal={holidayCal} onDomains={canManage ? () => onSection('domains') : undefined} />
                </div>
              ) : (
              <>
              <div className="ws-preview">
                <WorkspaceLogo ws={ws} size={44} />
                <div>
                  <strong>{ws.name || t('Untitled')}</strong>
                  <small>{ws.domains.join(', ') || t('No domain yet')}</small>
                </div>
                <span className="ws-preview-btn" style={{ background: ws.color }}>
                  {t('Compose')}
                </span>
              </div>
              {!canManage && <p className="modal-note">{t('Only owners and admins can change workspace settings.')}</p>}
              <fieldset className="plain" disabled={!canManage}>
              <div className="field">
                <label>{t('Business name')}</label>
                <input value={ws.name} onChange={(e) => onWorkspace({ name: e.target.value })} />
              </div>
              <BrandFields value={ws} onChange={onWorkspace} />
              <div className="field">
                <label>{t('Email domains')}</label>
                <span className="dm-summary">
                  <span>{ws.domains.length ? ws.domains.join(', ') : t('None yet')}</span>
                  {canManage && (
                    <button type="button" className="link-btn" onClick={() => onSection('domains')}>
                      {t('Manage domains')}
                    </button>
                  )}
                </span>
                <small>{t('People at these domains are your team, so their email is never tracked.')}</small>
              </div>
              <div className="field">
                <label>{t('What you call your work')}</label>
                <Select<'project' | 'client'>
                  value={ws.terms?.word ?? 'project'}
                  onChange={(v) => onWorkspace({ terms: { word: v } })}
                  label={t('What you call your work')}
                  options={[
                    { value: 'project', label: t('Projects'), hint: t('Any kind of work: clients, partners, internal') },
                    { value: 'client', label: t('Clients'), hint: t('For agencies that work for clients') },
                  ]}
                />
                <small>{t('Changes the word everywhere in the app. With Projects, the people you invite are called guests.')}</small>
              </div>
              {holidaysField}
              <div className="field">
                <label>{t('Time zone')}</label>
                <Select value={companyTz(ws)} onChange={(v) => onWorkspace({ timeZone: v })} label={t('Time zone')} searchable options={zoneOptions(companyTz(ws))} />
                <small>{t('Scheduled channel summaries are written at {time} here. Email digests use it for anyone whose own time zone isn’t known yet.', { time: fmtTime(new Date(2000, 0, 1, SUMMARY_HOUR)) })}</small>
              </div>
              <div className="field">
                <label>{t('Language')}</label>
                <Select<'' | Lang>
                  value={ws.language ?? ''}
                  onChange={(v) => onWorkspace({ language: v || undefined })}
                  label={t('Language')}
                  options={[{ value: '', label: t('Each person’s browser') }, ...LANGS.map((l) => ({ value: l.id, label: l.name }))]}
                />
                <small>{t('For new members and anyone who hasn’t picked their own language in Settings, Account.')}</small>
              </div>
              </fieldset>
              </>
              )}
            </SetCards>
          )}

          {section === 'members' && (
            <SetCards>
              {onPhone ? (
                <>
                  <h2>{t('Members')}</h2>
                  <p className="set-intro">{t('People in {company} and their personal company mailboxes.', { company: ws.name || t('this workspace') })}</p>
                  <div className="set-rows">
                    <MembersPhone ws={ws} users={users} me={me} canManage={canManage} onRole={onRole} onRemove={onRemoveMember} onInvite={onInvite} />
                  </div>
                </>
              ) : (
                <MembersAdmin
                  ws={ws}
                  users={users}
                  wsUsers={wsUsers}
                  me={me}
                  myRole={myRole}
                  canManage={canManage}
                  teams={admin.teams}
                  onTeams={admin.onTeams}
                  onRole={onRole}
                  onSuspendMember={onSuspendMember}
                  onUpdateMember={onUpdateMember}
                  onRemoveMember={onRemoveMember}
                  onInvite={onInvite}
                  onAccess={onAccess}
                  onWorkspace={onWorkspace}
                  onRemoveAccount={onRemoveAccount}
                  onOpenSharedInbox={(accountId) => (onSection('mailboxes'), setAccessOpen(accountId))}
                  stateOf={stateOf}
                  toast={admin.toast}
                  showWaiting={canManage && server.on && !demo?.inDemo}
                />
              )}
            </SetCards>
          )}

          {section === 'mailboxes' && (
            <SetCards>
              <h2>{t('Shared inboxes')}</h2>
              <p className="set-intro">{t('Team inboxes opened by more than one person, such as team@ or hello@.')}</p>
              {onPhone ? (
                <div className="set-rows">
                  {ws.emailSetup === 'mix' && !demo?.inDemo && (
                    <Group footer={t('{domain} stays with {provider}, which passes mail for addresses it doesn’t know on to {product}.', { domain: primaryDomain(ws) || t('Your domain'), provider: providerLabel(ws.emailProvider), product: product.name })}>
                      <GRow label={t('Mail routing')} value={ws.mailRouting?.lastCheck ? (ws.mailRouting.lastCheck.ok ? t('Working') : t('Check the rule')) : ws.mailRouting?.verifiedAt ? t('Working') : t('Not checked yet')} onClick={() => setRoutingOpen(true)} />
                    </Group>
                  )}
                  <MailboxesPhone ws={ws} users={users} me={me} canManage={canManage} nameOf={nameOf} onAccess={onAccess} onAdd={onAddAccount} onRemove={onRemoveAccount} stateOf={stateOf} />
                  {routingOpen && (
                    <PushScreen title={t('Mail routing')} onBack={() => setRoutingOpen(false)} className="settings-push set-routing">
                      <div className="settings-content">{routingBlock}</div>
                    </PushScreen>
                  )}
                </div>
              ) : (
              <>
              {ws.emailSetup === 'mix' && !demo?.inDemo && (
                <>
                  <h3>{t('Mail routing')}</h3>
                  {routingBlock}
                </>
              )}

              <div className="acct-list">
                {accountRows
                  .filter(({ item: a }) => a.kind === 'shared' || !a.users.some((uid2) => ws.members.some((m) => m.userId === uid2)))
                  .map(({ item: a, leaving }) => (
                  <div key={a.id} className={`acct-block${leaving ? ' row-leaving' : ''}`}>
                  <div className="acct-row">
                    <span className="acct-icon">{a.kind === 'shared' ? <Users size={16} /> : <Inbox size={16} />}</span>
                    <span className="acct-info">
                      <strong>{a.email}</strong>
                      <small>
                        {a.kind === 'shared'
                          ? (a.users.length ? t('Opened by {names}', { names: a.users.map(nameOf).join(', ') }) : t('Opened by nobody'))
                          : t('Unassigned mailbox')}
                      </small>
                    </span>
                    <span title={stateOf(a).hint}><Badge tone={stateOf(a).ok ? 'good' : 'warn'}>{stateOf(a).label}</Badge></span>
                    {canManage && (
                      <button
                        className={`ghost-btn outline sm access-btn ${accessOpen === a.id ? 'on' : ''}`}
                        onClick={() => setAccessOpen((x) => (x === a.id ? null : a.id))}
                      >
                        <KeyRound size={13} /> {a.kind === 'shared' ? t('Access') : t('Assign')} <ChevronDown size={13} className="chev" />
                      </button>
                    )}
                    {canManage && ws.accounts.length > 1 && (
                      <button className="icon-btn sm" title={t('Remove mailbox')} onClick={() => onRemoveAccount(a.id)}>
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                  <SmoothHeight>
                  {accessOpen === a.id && (
                    <div className="access-panel">
                      <small>{a.kind === 'shared' ? t('Who can read and send from {email}', { email: a.email }) : t('Assign {email} to a member', { email: a.email })}</small>
                      {a.kind === 'personal' ? (
                        <Select<string>
                          value={a.users[0] ?? ''}
                          onChange={(uid2) => uid2 && onAccess(a.id, [uid2], [])}
                          label={t('Mailbox owner')}
                          width={260}
                          options={wsUsers.map((u) => ({ value: u.id, label: u.id === me ? `${u.name} (${t('You')})` : u.name, hint: u.email }))}
                        />
                      ) : (
                        <SharedInboxAccess
                          account={a}
                          members={ws.members}
                          users={users}
                          teams={admin.teams}
                          me={me}
                          onAccess={onAccess}
                          toast={admin.toast}
                        />
                      )}
                    </div>
                  )}
                  </SmoothHeight>
                  </div>
                ))}
                {canManage && (
                  <button className="acct-add" onClick={onAddAccount}>
                    <Plus size={16} /> <span>{t('Add a shared inbox or mailbox')}</span>
                  </button>
                )}
              </div>
              </>
              )}
            </SetCards>
          )}

          {section === 'account' && (
            <SetCards>
              <h2>{t('Account')}</h2>
              <p className="set-intro">{t('How you appear to people you email.')}</p>
              {onPhone ? (
                <div className="set-rows">
                  <AccountPhone
                    s={s}
                    update={update}
                    email={email}
                    me={users.find((u) => u.id === me)}
                    onPhoto={onPhoto}
                    security={
                      <>
                        {onProfile && <ProfileDetailsPhone me={users.find((u) => u.id === me)} people={users} onSave={onProfile} />}
                        <Group title={t('Security')}>
                          <PasswordPhone
                            on={server.on}
                            save={async (cur, next) => {
                              const err = await changePassword(cur, next);
                              if (!err) admin.toast(t('Password changed.'));
                              return err;
                            }}
                          />
                          <BackupEmailRow toast={admin.toast} />
                          <TwoStepRow toast={admin.toast} />
                        </Group>
                        {server.on && (
                          <Group>
                            <GRow label={t('Connected AI apps')} sub={t('Claude, ChatGPT and others: connect and disconnect them')} onClick={() => onSection('ai-apps')} />
                          </Group>
                        )}
                        {server.on && <DeleteAccountPhone go={deleteAccount} />}
                      </>
                    }
                  />
                </div>
              ) : (
              <>
              <div className="profile-card">
                <PhotoPicker name={s.name} email={email} color={s.avatarColor} photo={users.find((u) => u.id === me)?.photo} onChange={(ph) => onPhoto?.(ph)} />
                <div className="avatar-colors">
                  <small>{t('Avatar colour')}</small>
                  <div>
                    {ACCENTS.map((c) => (
                      <button
                        key={c}
                        className={`swatch ${s.avatarColor === c ? 'on' : ''}`}
                        style={{ background: c }}
                        onClick={() => update({ avatarColor: c })}
                        aria-label={t('Avatar colour {color}', { color: c })}
                      />
                    ))}
                  </div>
                </div>
              </div>
              <div className="field">
                <label>{t('Display name')}</label>
                <input value={s.name} onChange={(e) => update({ name: e.target.value })} />
              </div>
              <div className="field">
                <label>{t('Title')}</label>
                <input value={s.title} onChange={(e) => update({ title: e.target.value })} />
              </div>
              {onProfile && <ProfileDetailsFields me={users.find((u) => u.id === me)} people={users} onSave={onProfile} />}
              <div className="field">
                <label>{t('Email address')}</label>
                <input value={email} readOnly />
                <small>{t('Your address is set up by your administrator.')}</small>
              </div>
              <div className="field">
                <label>{t('Language')}</label>
                <Select<Lang> value={s.language ?? getLang()} onChange={(v) => update({ language: v })} label={t('Language')} options={LANGS.map((l) => ({ value: l.id, label: l.name }))} />
                <small>{t('The app’s words, dates and numbers. It follows you to your other devices.')}</small>
              </div>

              <h3>{t('Security')}</h3>
              <PasswordRow />
              <BackupEmailRow toast={admin.toast} />
              <TwoStepRow toast={admin.toast} />
              {server.on && (
                <div className="set-row">
                  <span>
                    <strong>{t('Connected AI apps')}</strong>
                    <small>{t('Claude, ChatGPT and others: connect and disconnect them')}</small>
                  </span>
                  <button type="button" className="ghost-btn outline sm" onClick={() => onSection('ai-apps')}>
                    {t('Open')}
                  </button>
                </div>
              )}
              <DeleteAccountRow />
              </>
              )}
            </SetCards>
          )}

          {section === 'developer' && (
            <SetCards>
              <h2>{t('Developer')}</h2>
              <p className="set-intro">{t('Walk through flows that can’t run for real yet. Nothing here changes your data.')}</p>
              <div className="set-row">
                <span>
                  <strong>{t('Sign-up and onboarding')}</strong>
                  <small>{t('Account, company, apps, email (forward from Gmail or Outlook, or move fully) and team. Waits like Gmail’s code and the DNS check are simulated.')}</small>
                </span>
                <button className="ghost-btn outline" onClick={onPreviewOnboarding}>
                  {t('Open preview')}
                </button>
              </div>
              <div className="set-row">
                <span>
                  <strong>{t('Link to the preview')}</strong>
                  <small>{t('Send it to someone to walk through sign-up themselves.')}</small>
                </span>
                {/* The address itself isn't shown (a raw localhost URL reads as an error): copy it instead. */}
                <button className="ghost-btn outline" onClick={() => void navigator.clipboard?.writeText(`${location.origin}/?preview=onboarding`).then(() => admin.toast(t('Link copied')))}>
                  {t('Copy link')}
                </button>
              </div>
            </SetCards>
          )}

          {section === 'appearance' && (
            <SetCards>
              <h2>{t('Appearance')}</h2>
              <p className="set-intro">{t('Make {product} feel like yours.', { product: product.name })}</p>
              <h3>{t('Theme')}</h3>
              <div className="theme-cards">
                {(['light', 'dark', 'system'] as const).map((th) => (
                  <button key={th} className={`theme-card ${s.theme === th ? 'on' : ''}`} onClick={() => update({ theme: th })}>
                    <span className={`tc-preview tc-${th}`}>
                      <i />
                      <i />
                      <i />
                    </span>
                    <span>{th === 'system' ? t('Match system') : th === 'dark' ? t('Dark') : t('Light')}</span>
                  </button>
                ))}
              </div>
              <h3>{t('Accent colour')}</h3>
              {/* One tappable row to the brand colour (it was an 18px link). */}
              <button type="button" className="accent-row" onClick={() => onSection('workspace')}>
                <i className="accent-dot" aria-hidden />
                <span>
                  <strong>{t('Change it in Workspace')}</strong>
                  <small>{t('Comes from your workspace’s brand colour.')}</small>
                </span>
                <ChevronRight size={18} className="g-chev" aria-hidden />
              </button>
              <h3>{t('Density')}</h3>
              <div className="segmented">
                {(['comfortable', 'compact'] as const).map((d) => (
                  <button key={d} className={s.density === d ? 'on' : ''} onClick={() => update({ density: d })}>
                    {d === 'compact' ? t('Compact') : t('Comfortable')}
                  </button>
                ))}
              </div>
              {!onPhone && (
                <>
                  <h3>{t('Interface scale')}</h3>
                  <div className="segmented">
                    {([100, 115, 125, 130] as const).map((sc) => (
                      <button key={sc} className={(s.scale ?? DEFAULT_SCALE) === sc ? 'on' : ''} onClick={() => update({ scale: sc })}>
                        {sc}%
                      </button>
                    ))}
                  </div>
                  <p className="set-hint">{glass ? t('{n}% is the default on a computer. Adjust here without changing your browser zoom.', { n: DEFAULT_SCALE }) : t('125% is the default on desktop. Adjust here without changing your browser zoom.')}</p>
                </>
              )}
              <h3>{t('Email')}</h3>
              <Toggle on={s.showSnippets} onChange={(v) => update({ showSnippets: v })} label={t('Show message previews')} hint={t('A line of each email under the subject.')} />
            </SetCards>
          )}

          {section === 'mail' && (
            <SetCards>
              <h2>{t('Mail & signature')}</h2>
              <p className="set-intro">{t('Added to the end of every new email and reply.')}</p>
              {onPhone ? (
                <div className="set-rows">
                  <MailPhone s={s} update={update} ws={ws} me={me} canManage={canManage} blocked={blocked} onUnblock={onUnblock} onSecurity={() => onSection('security')} extras={mailExtras} />
                </div>
              ) : (
              <>
              {/* A signature per address you send from (src/components/mail/MailWriting.tsx). */}
              <SignaturesDesktop s={s} update={update} ws={ws} me={me} />
              {mailExtras}
              <WritingDesktop s={s} update={update} />
              <h3>{t('Undo send')}</h3>
              {/* The mail engine keeps each email this long before anything leaves (server/mailer.ts, holdSend). */}
              <div className="segmented">
                {[0, 5, 10, 20, 30].map((n) => (
                  <button key={n} className={s.undoSend === n ? 'on' : ''} onClick={() => update({ undoSend: n })}>
                    {n ? t('{n}s', { n }) : tx('undo send', 'Off')}
                  </button>
                ))}
              </div>
              <small className="set-hint">{s.undoSend ? tn(s.undoSend, 'Your email waits {n} second before it goes out, so Undo can take it back and nobody gets it.', 'Your email waits {n} seconds before it goes out, so Undo can take it back and nobody gets it.') : t('Your email goes out the moment you press Send.')}</small>

              <h3>{t('Read tracking')}</h3>
              {ws.readTracking === false ? (
                // The company switched it off for everyone (Settings, Security & data).
                <div className="set-row">
                  <span>
                    <strong>{t('Read tracking is off for {company}', { company: ws.name || t('your company') })}</strong>
                    <small>{canManage ? t('You can turn it back on in Security & data.') : t('An owner or admin turned it off for everyone.')}</small>
                  </span>
                  {canManage && (
                    <button type="button" className="ghost-btn outline sm" onClick={() => onSection('security')}>
                      {t('Change')}
                    </button>
                  )}
                </div>
              ) : (
                <>
                  <Toggle
                    on={s.trackByDefault}
                    onChange={(v) => update({ trackByDefault: v })}
                    label={t('Track opens on emails to people outside the team')}
                    hint={t('See when they open your email and which links they click. You can switch it off per email. Apple Mail can open pictures by itself, so those opens show as maybe automatic.')}
                  />
                  <Toggle on={s.notifyOpens} onChange={(v) => update({ notifyOpens: v })} label={t('Tell me when someone opens')} hint={t('A notification the first time each person opens it.')} />
                </>
              )}
              {/* Pictures that load from elsewhere never load in mail you receive, so this is always on. */}
              <div className="set-row">
                <span>
                  <strong>{t('Trackers in emails you receive are blocked')}</strong>
                  <small>{t('Senders can’t see when or where you read their email.')}</small>
                </span>
                <Badge tone="good">{t('Always on')}</Badge>
              </div>
              {ws.readTracking !== false && <small className="set-hint">{t('Your team’s internal email is never tracked. If you email people in the EU, mention tracking in your privacy policy.')}</small>}

              <h3>{t('Blocked senders')}</h3>
              {blocked.length === 0 ? (
                <small className="set-hint" style={{ marginTop: 0 }}>
                  {t('Nobody yet. Use “Block” on any email to stop a sender for good.')}
                </small>
              ) : (
                <div className="acct-list">
                  {blocked.map((b) => (
                    <div key={b.id} className="acct-row">
                      <span className="acct-icon blocked">
                        <Ban size={15} />
                      </span>
                      <span className="acct-info">
                        <strong>{b.kind === 'domain' ? t('Everyone at @{domain}', { domain: b.value }) : b.value}</strong>
                        <small>{t('Blocked {date} · deleted on arrival', { date: fmtDate(b.at, { day: 'numeric', month: 'short', year: 'numeric' }) })}</small>
                      </span>
                      <button className="ghost-btn outline sm" onClick={() => onUnblock(b.id)}>
                        {t('Unblock')}
                      </button>
                    </div>
                  ))}
                </div>
              )}
              </>
              )}
            </SetCards>
          )}

          {section === 'notifications' && <NotificationSettings s={s} update={update} />}
          {section === 'mailapps' && <PhoneMailApps ws={ws} canManage={canManage} onWorkspace={onWorkspace} toast={admin.toast} />}
          {section === 'ai-apps' && <AiAppsPage ws={ws} toast={admin.toast} />}
          {section === 'mailaccess' && <MailAccess ws={ws} users={wsUsers} me={me} isAdmin={canManage} onImport={canManage ? () => onSection('import') : undefined} toast={admin.toast} />}
          {section === 'mailstorage' && <MailStorage ws={ws} onDelete={(ids) => mailTeams?.onDelete(ids)} onEmpty={(w) => mailTeams?.onEmpty(w)} onOpen={mailTeams ? (id) => mailTeams.onOpen(id) : undefined} />}
          {section === 'mailgroups' && <MailGroups ws={ws} users={wsUsers} me={me} toast={admin.toast} />}
          {section === 'mailrules' && canManage && <MailRules ws={ws} users={wsUsers} me={me} toast={admin.toast} />}

          {section === 'shortcuts' && (
            <SetCards>
              <h2>{t('Keyboard shortcuts')}</h2>
              <p className="set-intro">{t('Fly through your inbox without touching the mouse.')}</p>
              <div className="shortcut-list">
                {SHORTCUTS.map(([label, keys]) => (
                  <div key={label} className="shortcut">
                    <span>{t(label)}</span>
                    <span>
                      {keys.map((k) => (k.includes(' ') ? <small key={k}>{t(k)}</small> : <kbd key={k}>{k}</kbd>))}
                    </span>
                  </div>
                ))}
              </div>
            </SetCards>
          )}

          {section === 'storage' && sections.some((x) => x.id === 'storage') && <StorageSection ws={ws} people={admin.people} plan={plan} drive={admin.drive} byChannel={admin.byChannel} users={wsUsers} canManage={canManage} onStorage={admin.onStorage} onBilling={() => onSection('billing')} toast={admin.toast} />}
          {section === 'clients' && (
            <SetCards>
              <h2>{t('{Who} access', { who: term.who })}</h2>
              <p className="set-intro">{t('What your clients see and can do when they sign in to their portal. You can change any of these for one client on its client page (Portal tab).')}</p>
              <div className="access-types">
                <span className="muted small">{t('Settings for')}</span>
                {/* Phones: five choices don't fit in a row, so they're a row that opens a sheet. */}
                {onPhone && (
                  <div className="set-rows">
                    <Group>
                      <ChoiceRow
                        label={t('Settings for')}
                        value={accessType}
                        onChange={setAccessType}
                        options={['', ...PROJECT_TYPES].map((tp) => ({ value: tp, label: tp ? t(tp) : t('Every {project}', { project: term.one }), hint: tp && ws.clientAccessByType?.[tp] && Object.keys(ws.clientAccessByType[tp]).length ? t('Changed for this type') : undefined }))}
                      />
                    </Group>
                  </div>
                )}
                <div className="segmented sm">
                  {['', ...PROJECT_TYPES].map((tp) => (
                    <button key={tp || 'all'} type="button" className={accessType === tp ? 'on' : ''} onClick={() => setAccessType(tp)}>
                      {tp ? `${t(tp)}${ws.clientAccessByType?.[tp] && Object.keys(ws.clientAccessByType[tp]).length ? ' •' : ''}` : t('Every {project}', { project: term.one })}
                    </button>
                  ))}
                </div>
              </div>
              {accessType && (
                <p className="muted small">
                  {t('Changes here apply to {projects} of the type {type}, on top of the settings for every {project}.', { projects: term.many, type: t(accessType), project: term.one })}{' '}
                  {ws.clientAccessByType?.[accessType] && Object.keys(ws.clientAccessByType[accessType]).length > 0 && canManage && (
                    <button type="button" className="link-btn small" onClick={() => onWorkspace({ clientAccessByType: { ...ws.clientAccessByType, [accessType]: {} } })}>
                      {t('Use the settings for every {project}', { project: term.one })}
                    </button>
                  )}
                </p>
              )}
              <ClientAccessForm
                key={accessType || 'all'}
                value={accessFor(ws, { type: accessType || undefined })}
                teams={admin.teams.filter((tm) => tm.workspaceId === ws.id)}
                canManage={canManage}
                brandingAvailable={!!plan.addons.branding}
                onChange={(p) =>
                  accessType
                    ? onWorkspace({ clientAccessByType: { ...ws.clientAccessByType, [accessType]: { ...(ws.clientAccessByType?.[accessType] ?? {}), ...p } } })
                    : onWorkspace({ clientAccess: { ...accessFor(ws, {}), ...p } })
                }
              />
              <p className="muted small">{t('{Whos} never see Mail, Calendar, Drive, your team’s channels, internal comments or other {projects}. To check, open a {project}’s page and choose “View as guest”.', { whos: term.whos, projects: term.many, project: term.one })}</p>
            </SetCards>
          )}
          {section === 'help' && <HelpSection workspaceId={demo?.inDemo && demo.realWorkspaceId ? demo.realWorkspaceId : ws.id} toast={admin.toast} extra={demo && <DemoCompanyBlock d={demo} />} />}
          {section === 'email' && (
            <EmailDeliverySection
              ws={ws}
              canManage={canManage}
              firstName={users.find((u) => u.id === me)?.name.split(' ')[0] ?? 'you'}
              myEmail={ws.accounts.find((a) => !a.temp && a.kind === 'personal' && a.users.includes(me))?.email}
              onWorkspace={onWorkspace}
              onAddAccount={canManage ? onAddAccount : undefined}
              onRemoveAccount={canManage ? (a) => onRemoveAccount(a.id) : undefined}
              toast={admin.toast}
            />
          )}
          {section === 'agency' && <AgencySection ws={ws} canManage={canManage} onWorkspace={onWorkspace} brandingAddon={hasBranding(plan)} onBilling={() => onSection('billing')} toast={admin.toast} />}
          {section === 'permissions' && <PermissionsSection ws={ws} canManage={canManage} onWorkspace={onWorkspace} />}
          {section === 'teams' && <TeamsLink teams={admin.teams} users={wsUsers} onOpen={admin.onOpenTeams} />}
          {section === 'domains' && canManage && <DomainsSection ws={ws} canManage={canManage} onWorkspace={onWorkspace} />}
          {section === 'stages' && <TaskStagesSection ws={ws} canManage={canManage} tasks={admin.tasks} teams={admin.teams} me={me} onWorkspace={onWorkspace} onMoveTasks={admin.onMoveTasks} />}
          {section === 'apps' && <AppsSection ws={ws} canManage={canManage} onWorkspace={onWorkspace} projects={admin.projects} part={glass ? 'apps' : undefined} />}
          {section === 'app-chat' && sections.some((x) => x.id === 'app-chat') && <AppsSection ws={ws} canManage={canManage} onWorkspace={onWorkspace} projects={admin.projects} part="chat" />}
          {section === 'app-calendar' && sections.some((x) => x.id === 'app-calendar') && (
            <SetCards>
              <h2>{t('Calendar')}</h2>
              <p className="set-intro">{t('The company’s holidays and time zone. Everyone sees them in their calendar.')}</p>
              <h3>{t('For everyone')}</h3>
              <fieldset className="plain" disabled={!canManage}>
                {holidaysField}
              </fieldset>
              <LinkRow title={t('Time zone')} hint={ws.timeZone ? t('{zone}. Due dates and reminders use it.', { zone: ws.timeZone }) : t('Due dates and reminders use it.')} label={t('General')} onClick={() => onSection('workspace')} />
            </SetCards>
          )}
          {section === 'app-projects' && sections.some((x) => x.id === 'app-projects') && (
            <PermissionsSection
              ws={ws}
              canManage={canManage}
              onWorkspace={onWorkspace}
              only={['createProjects', 'seeAllProjects', 'inviteGuests']}
              heading={term.Many}
              intro={t('What every {project} shows and who can start one. A {project}’s Lead can always manage that {project}.', { project: term.one })}
              extra={
                <>
                  <h3>{t('More')}</h3>
                  <LinkRow title={t('What you call your work')} hint={term.Many} label={t('General')} onClick={() => onSection('workspace')} />
                  {sections.some((x) => x.id === 'clients') && <LinkRow title={t('{Who} access', { who: term.who })} hint={t('What guests see in each {project}.', { project: term.one })} label={t('Open')} onClick={() => onSection('clients')} />}
                </>
              }
            />
          )}
          {section === 'app-tables' && sections.some((x) => x.id === 'app-tables') && <PermissionsSection ws={ws} canManage={canManage} onWorkspace={onWorkspace} only={['editTables', 'deleteThings']} heading={t('Tables')} intro={t('Who can change how tables work and who can delete them.')} />}
          {section === 'app-drive' && sections.some((x) => x.id === 'app-drive') && (
            <SetCards>
              <h2>{t('Drive')}</h2>
              <p className="set-intro">{t('Big files, storage and bringing files in.')}</p>
              <h3>{t('For everyone')}</h3>
              {sections.some((x) => x.id === 'storage') && <LinkRow title={t('Storage')} hint={usage ? t('{used} of {total}', { used: fmtSize(usage.mail + usage.drive), total: fmtSize(usage.quota) }) : undefined} label={t('Usage')} onClick={() => onSection('storage')} />}
              {sections.some((x) => x.id === 'import') && <LinkRow title={t('Import from Google Drive')} label={t('Import')} onClick={() => onSection('import')} />}
            </SetCards>
          )}
          {section === 'apps' && <BarDefaults ws={ws} teams={admin.teams} canManage={canManage} onWorkspace={onWorkspace} />}
          {section === 'myapps' && myApps?.onEdit && (
            <Group footer={t('The order of the apps on your launcher, and the ones you hide.')}>
              <GRow label={t('Edit apps')} chevron onClick={myApps.onEdit} />
            </Group>
          )}
          {section === 'myapps' && myApps && (
            <MyAppsSection
              edited={!!myApps.onEdit}
              ws={ws}
              hidden={myApps.hidden}
              isAdmin={canManage}
              asked={myApps.asked}
              onHidden={myApps.onHidden}
              onAsk={myApps.onAsk}
              onCompanyApp={(id) => onWorkspace({ apps: [...(ws.apps ?? []), id] })}
            />
          )}
          {section === 'myapps' && myApps && demo && demo.state !== 'on' && (
            <div className="set-block set-demo-after">
              <DemoCompanyBlock d={demo} />
            </div>
          )}
          {section === 'meetings' && <MeetingsSection ws={ws} canManage={canManage} onMeetings={admin.onMeetings} me={users.find((u) => u.id === me)} onProfile={onProfile} />}
          {!sections.some((x) => x.id === section) && (
            <p className="muted">
              {demo?.inDemo && DEMO_OUT.includes(section)
                ? t('The demo company has no billing, AI keys, mail delivery, brand or sign-in rules of its own: they’re set in your real company.')
                : SECTIONS.some((x) => x.id === section && (glass || !x.id.startsWith('app-')))
                  ? t('Only admins can change this. Ask an admin of {company}.', { company: ws.name })
                  : // An address that isn't a Settings page at all (an old link): say so, and offer the first page.
                    tj('There’s no such page in Settings. {link}', { link: <button key="go" type="button" className="link-btn" onClick={() => onSection(sections[0].id)}>{t('Go to {page}', { page: sections[0].name })}</button> })}
            </p>
          )}
          {section === 'ai' && sections.some((x) => x.id === 'ai') && <AISection ws={ws} people={admin.people} users={wsUsers} me={me} canManage={canManage} onAI={admin.onAI} onBilling={() => onSection('billing')} toast={admin.toast} />}
          {section === 'billing' && sections.some((x) => x.id === 'billing') && (plan.unlimited ? <UnlimitedSection ws={ws} users={wsUsers} me={me} canManage={canManage} onExport={admin.onExport} toast={admin.toast} /> : <BillingSection ws={ws} people={admin.people} isOwner={myRole === 'owner'} onPlan={admin.onPlan} onExport={admin.onExport} toast={admin.toast} />)}
          {section === 'import' && sections.some((x) => x.id === 'import') && <ImportSection ws={ws} members={wsUsers} projects={admin.projects} toast={admin.toast} />}
          {section === 'security' && <SecuritySection ws={ws} me={me} isOwner={myRole === 'owner'} canManage={canManage} onWorkspace={onWorkspace} onExport={admin.onExport} onDelete={admin.onDelete} onAccount={() => onSection('account')} users={wsUsers} toast={admin.toast} />}
          </Suspense>
        </div>
        </SectionScreen>
      </div>
    </section>
  );
}

/** Change your sign-in password (the local server checks it). */
export function PasswordRow() {
  const [open, setOpen] = useState(false);
  const [cur, setCur] = useState('');
  const [next, setNext] = useState('');
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const save = async () => {
    const err = await changePassword(cur, next);
    setMsg(err ? { ok: false, text: err } : { ok: true, text: mark('Password changed.') }); // translated where it's shown, like the server's errors
    if (!err) (setOpen(false), setCur(''), setNext(''));
  };
  return (
    <>
      <div className="set-row">
        <span>
          <strong>{t('Password')}</strong>
          <small>{server.on ? (msg?.ok ? t(msg.text) : t('Used to sign in to {product}.', { product: product.name })) : t('Passwords are checked when the local server runs.')}</small>
        </span>
        <button className="ghost-btn outline" disabled={!server.on} onClick={() => (setOpen((o) => !o), setMsg(null))}>
          {t('Change password')}
        </button>
      </div>
      <SmoothHeight>
      {open && (
        <div className="pw-form">
          <div className="field">
            <label>{t('Current password')}</label>
            <input type="password" value={cur} onChange={(e) => setCur(e.target.value)} autoComplete="current-password" />
          </div>
          <div className="field">
            <label>{t('New password')}</label>
            <input type="password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" placeholder={t('At least 8 characters')} />
          </div>
          {msg && !msg.ok && <p className="err">{t(msg.text)}</p>}
          <button className="primary-btn sm" disabled={!cur || next.length < 8} onClick={() => void save()}>
            {t('Save new password')}
          </button>
        </div>
      )}
      </SmoothHeight>
    </>
  );
}

/** Deletes the signed-in account (the caller asked for the password and a typed DELETE); an error from the server comes back to show. */
async function deleteAccount(password: string): Promise<string | null> {
  const r = await fetch('/api/account/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password }) });
  const d = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) return d.error ?? mark('Couldn’t delete the account.');
  location.href = appHome; // / on v1, /v2 on v2 (src/surface.ts)
  return null;
}

/** Deleting the account: the sign-in goes, work stays with its company. The only owner of a company must hand over first. */
function DeleteAccountRow() {
  const [open, setOpen] = useState(false);
  const [pw, setPw] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);
  const [typed, setTyped] = useState('');
  const go = async () => {
    setBusy(true);
    const r = await fetch('/api/account/delete', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ password: pw }) });
    const d = (await r.json().catch(() => ({}))) as { error?: string };
    setBusy(false);
    if (!r.ok) return setMsg(d.error ?? mark('Couldn’t delete the account.')); // translated where it's shown, like the server's errors
    location.href = appHome; // / on v1, /v2 on v2 (src/surface.ts)
  };
  if (!server.on) return null;
  return (
    <div className="danger-zone">
      <div className="set-row">
        <span>
          <strong>{t('Delete your account')}</strong>
          <small>{t('Your sign-in goes for good. What you made stays with the company, marked as a deleted account.')}</small>
        </span>
        <button type="button" className="ghost-btn sm danger" onClick={() => setOpen((x) => !x)}>
          {open ? t('Cancel') : t('Delete…')}
        </button>
      </div>
      <div className={`fold ${open ? 'open' : ''}`}>
        <div className="fold-in pw-form">
          <DeleteFacts />
          <input type="password" value={pw} onChange={(e) => setPw(e.target.value)} placeholder={t('Your password, to be sure it’s you')} autoComplete="current-password" />
          <input value={typed} onChange={(e) => setTyped(e.target.value)} placeholder={t('Type DELETE to confirm')} aria-label={t('Type DELETE to confirm')} autoCapitalize="characters" autoComplete="off" />
          {msg && <p className="err small">{t(msg)}</p>}
          <button type="button" className="primary-btn sm danger" disabled={!pw || !deleteTyped(typed) || busy} onClick={() => void go()}>
            {busy ? t('Deleting…') : t('Delete my account')}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Scalable access manager for a shared inbox: search, filter, sort, and add an entire department at once. */
function SharedInboxAccess({
  account: a,
  members,
  users,
  teams,
  me,
  onAccess,
  toast,
}: {
  account: Account;
  members: Workspace['members'];
  users: User[];
  teams: Team[];
  me: string;
  onAccess: (accountId: string, users: string[], readOnly?: string[]) => void;
  toast: (text: string) => void;
}) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'access'>(() => (members.length > 12 ? 'access' : 'all'));
  const [sortBy, setSortBy] = useState<'access' | 'name'>('access');

  const resolved = members
    .map((m) => users.find((x) => x.id === m.userId))
    .filter((u): u is User => !!u);

  const q = query.trim().toLowerCase();
  const visible = resolved
    .filter((u) => {
      if (q) return u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q);
      if (filter === 'access') return a.users.includes(u.id);
      return true;
    })
    .sort((x, y) => {
      if (sortBy === 'access') {
        const ax = a.users.includes(x.id) ? 0 : 1;
        const ay = a.users.includes(y.id) ? 0 : 1;
        if (ax !== ay) return ax - ay;
      }
      return x.name.localeCompare(y.name);
    });

  const addTeam = (teamId: string) => {
    const team = teams.find((x) => x.id === teamId);
    if (!team) return;
    const memberSet = new Set(members.map((m) => m.userId));
    const toAdd = team.members.filter((uid) => memberSet.has(uid) && !a.users.includes(uid));
    if (!toAdd.length) {
      toast(t('Everyone in {team} already has access', { team: team.name }));
      return;
    }
    onAccess(a.id, [...a.users, ...toAdd]);
  };

  return (
    <>
      <div className="access-toolbar">
        <label className="access-search">
          <Search size={13} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search people…')}
            aria-label={t('Search people…')}
          />
          {query && (
            <button type="button" className="access-search-clear" onClick={() => setQuery('')} aria-label={t('Clear search')}>
              <X size={12} />
            </button>
          )}
        </label>
        <div className="access-filters" role="group" aria-label={t('Filter people')}>
          <button type="button" className={filter === 'access' && !q ? 'on' : ''} onClick={() => (setQuery(''), setFilter('access'))}>
            {t('With access ({n})', { n: a.users.length })}
          </button>
          <button type="button" className={filter === 'all' || !!q ? 'on' : ''} onClick={() => setFilter('all')}>
            {t('Everyone ({n})', { n: resolved.length })}
          </button>
        </div>
        <button
          type="button"
          className="ghost-btn outline sm"
          title={sortBy === 'access' ? t('Sorted by access first') : t('Sorted A to Z')}
          onClick={() => setSortBy((s) => (s === 'access' ? 'name' : 'access'))}
        >
          <ArrowUpDown size={12} /> {sortBy === 'access' ? t('Access first') : t('A to Z')}
        </button>
        {teams.length > 0 && (
          <Select<string>
            value=""
            placeholder={t('Add team')}
            label={t('Add a team to this inbox')}
            width={160}
            onChange={(tid) => tid && addTeam(tid)}
            options={teams.map((tm) => ({ value: tm.id, label: tm.name, hint: t('{n} people', { n: tm.members.length }) }))}
          />
        )}
      </div>
      <div className="access-scroll">
        {visible.length === 0 ? (
          <div className="access-empty">{q ? t('No people match “{q}”.', { q: query.trim() }) : t('No one has access yet.')}</div>
        ) : (
          visible.map((u) => {
            const on = a.users.includes(u.id);
            const last = on && a.users.length === 1;
            return (
              <div key={u.id} className="access-row" title={last ? t('At least one person needs access') : ''}>
                <PersonCell person={u} sub={u.email} size={24} badges={u.id === me && <Badge tone="accent">{t('You')}</Badge>} />
                {on && (
                  <Select
                    value={(a.readOnly ?? []).includes(u.id) ? 'read' : 'send'}
                    options={[{ value: 'send', label: t('Can read and send') }, { value: 'read', label: t('Can read') }]}
                    onChange={(v) => onAccess(a.id, a.users, v === 'read' ? [...(a.readOnly ?? []), u.id] : (a.readOnly ?? []).filter((x) => x !== u.id))}
                    label={t('Access for {name}', { name: u.name })}
                    width={170}
                  />
                )}
                <button
                  role="switch"
                  aria-checked={on}
                  disabled={last}
                  className={`switch ${on ? 'on' : ''}`}
                  onClick={() => onAccess(a.id, on ? a.users.filter((x) => x !== u.id) : [...a.users, u.id])}
                >
                  <span />
                </button>
              </div>
            );
          })
        )}
      </div>
    </>
  );
}

/** Google Admin Console-style Members directory + click-in Member Management view. */
function MembersAdmin({
  ws,
  users,
  wsUsers,
  me,
  myRole,
  canManage,
  teams,
  onTeams,
  onRole,
  onSuspendMember,
  onUpdateMember,
  onRemoveMember,
  onInvite,
  onAccess,
  onWorkspace,
  onRemoveAccount,
  onOpenSharedInbox,
  stateOf,
  toast,
  showWaiting,
}: {
  ws: Workspace;
  users: User[];
  wsUsers: User[];
  me: string;
  myRole: Role;
  canManage: boolean;
  teams: Team[];
  onTeams: (t: Team[]) => void;
  onRole: (userId: string, role: Role) => void;
  onSuspendMember?: (userId: string, suspended: boolean) => void;
  onUpdateMember?: (userId: string, patch: Partial<Pick<User, 'name' | 'photo' | 'title' | 'department'>>) => void;
  onRemoveMember: (userId: string) => void;
  onInvite: () => void;
  onAccess: (accountId: string, users: string[], readOnly?: string[]) => void;
  onWorkspace: (patch: Partial<Workspace>) => void;
  onRemoveAccount: (id: string) => void;
  onOpenSharedInbox: (accountId: string) => void;
  stateOf: (a: Account) => MailState;
  toast: (text: string) => void;
  showWaiting: boolean;
}) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'admins' | 'suspended'>('all');
  const [pendingRole, setPendingRole] = useState<{ userId: string; from: Role; to: Role } | null>(null);
  const [confirmAction, setConfirmAction] = useState<'suspend' | 'remove' | null>(null);

  // Reset detail selection when switching workspace
  useEffect(() => {
    setSelectedId(null);
    setPendingRole(null);
    setConfirmAction(null);
  }, [ws.id]);

  const selectedMember = selectedId ? ws.members.find((m) => m.userId === selectedId) ?? null : null;
  const selectedUser = selectedMember ? users.find((u) => u.id === selectedMember.userId) ?? null : null;

  // Editable profile draft for the currently selected member
  const [draftName, setDraftName] = useState('');
  const [draftTitle, setDraftTitle] = useState('');
  const [draftDept, setDraftDept] = useState('');
  useEffect(() => {
    if (!selectedUser) return;
    setDraftName(selectedUser.name);
    setDraftTitle(selectedUser.title ?? '');
    setDraftDept(selectedUser.department ?? '');
    setPendingRole(null);
    setConfirmAction(null);
  }, [selectedUser?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  if (selectedMember && selectedUser) {
    const m = selectedMember;
    const u = selectedUser;
    const owners = ws.members.filter((x) => x.role === 'owner').length;
    const myBoxes = ws.accounts.filter((a) => !a.temp && a.kind === 'personal' && a.users.includes(m.userId));
    const canEditRole = canManage && m.userId !== me && !(m.role === 'owner' && (owners === 1 || myRole !== 'owner'));
    const canLifecycle = canManage && m.userId !== me && (m.role !== 'owner' || (myRole === 'owner' && owners > 1));
    const profileDirty =
      draftName.trim() !== u.name ||
      draftTitle.trim() !== (u.title ?? '') ||
      draftDept.trim() !== (u.department ?? '');

    return (
      <div className="member-detail">
        <button type="button" className="ghost-btn sm member-detail-back" onClick={() => setSelectedId(null)}>
          <ArrowLeft size={14} /> {t('Back to members')}
        </button>

        <div className="member-detail-head">
          <div>
            <h2>
              {u.name}{' '}
              {m.userId === me && <Badge tone="accent">{t('You')}</Badge>}{' '}
              {m.suspended && <Badge tone="warn">{t('Suspended')}</Badge>}
            </h2>
            <p className="set-intro">{myBoxes[0]?.email ?? u.email}</p>
          </div>
          <span className="role-tag">{roleName(m.role)}</span>
        </div>

        {/* 1. Profile & Photo (Admin can set employee photo, name, title, department) */}
        <section className="member-detail-card">
          <h3>{t('Profile & photo')}</h3>
          {canManage && onUpdateMember ? (
            <>
              <PhotoPicker
                name={u.name}
                email={myBoxes[0]?.email ?? u.email}
                color={u.color}
                photo={u.photo}
                size={64}
                onChange={(photo) => onUpdateMember(u.id, { photo })}
              />
              <div className="member-profile-grid">
                <div className="field">
                  <label>{t('Name')}</label>
                  <input value={draftName} onChange={(e) => setDraftName(e.target.value)} />
                </div>
                <div className="field">
                  <label>{t('Job title')}</label>
                  <input value={draftTitle} onChange={(e) => setDraftTitle(e.target.value)} placeholder={t('e.g. Head of Design')} />
                </div>
                <div className="field">
                  <label>{t('Department')}</label>
                  <input value={draftDept} onChange={(e) => setDraftDept(e.target.value)} placeholder={t('e.g. Design')} />
                </div>
              </div>
              {profileDirty && (
                <div className="member-detail-save">
                  <button
                    type="button"
                    className="ghost-btn sm"
                    onClick={() => {
                      setDraftName(u.name);
                      setDraftTitle(u.title ?? '');
                      setDraftDept(u.department ?? '');
                    }}
                  >
                    {t('Cancel')}
                  </button>
                  <button
                    type="button"
                    className="primary-btn sm"
                    disabled={!draftName.trim()}
                    onClick={() =>
                      onUpdateMember(u.id, {
                        name: draftName.trim(),
                        title: draftTitle.trim(),
                        department: draftDept.trim() || undefined,
                      })
                    }
                  >
                    {t('Save changes')}
                  </button>
                </div>
              )}
            </>
          ) : (
            <div className="acct-row">
              <PersonCell person={u} sub={[u.title, u.department].filter(Boolean).join(' · ') || u.email} size={40} />
            </div>
          )}
        </section>

        {/* 2. Workspace Access Level (Role) */}
        <section className="member-detail-card">
          <h3>{t('Workspace role')}</h3>
          <div className="member-lifecycle-row">
            <span>
              <strong>{roleName(m.role)}</strong>
              <small>
                {m.role === 'owner'
                  ? t('Everything, including billing')
                  : m.role === 'admin'
                    ? t('Manages people, apps and settings')
                    : t('Uses the apps')}
              </small>
            </span>
            {canEditRole && (
              <Select<Role>
                value={pendingRole?.userId === m.userId ? pendingRole.to : m.role}
                onChange={(v) => {
                  if (v === m.role) return setPendingRole(null);
                  if (v === 'owner' || v === 'admin' || m.role === 'owner') {
                    setPendingRole({ userId: m.userId, from: m.role, to: v });
                  } else {
                    setPendingRole(null);
                    onRole(m.userId, v);
                  }
                }}
                label={t('Role')}
                className="role-select"
                options={[
                  { value: 'member', label: t('Member'), hint: t('Uses the apps') },
                  { value: 'admin', label: t('Admin'), hint: t('Manages people, apps and settings') },
                  ...(myRole === 'owner' ? [{ value: 'owner' as Role, label: t('Owner'), hint: t('Everything, including billing') }] : []),
                ]}
              />
            )}
          </div>
          <SmoothHeight>
            {pendingRole?.userId === m.userId && (
              <div className="role-confirm" role="alert">
                <span>
                  {pendingRole.to === 'owner'
                    ? t('Make {name} an Owner? Owners have full control over billing, members, and deleting the workspace.', { name: u.name })
                    : pendingRole.to === 'admin'
                      ? t('Make {name} an Admin? Admins can manage members, mailboxes, and workspace settings.', { name: u.name })
                      : t('Change {name} from Owner to {role}?', { name: u.name, role: roleName(pendingRole.to) })}
                </span>
                <div className="role-confirm-actions">
                  <button type="button" className="ghost-btn sm" onClick={() => setPendingRole(null)}>{t('Cancel')}</button>
                  <button
                    type="button"
                    className={`primary-btn sm${pendingRole.to === 'owner' ? ' danger' : ''}`}
                    onClick={() => {
                      onRole(m.userId, pendingRole.to);
                      setPendingRole(null);
                    }}
                  >
                    {t('Confirm')}
                  </button>
                </div>
              </div>
            )}
          </SmoothHeight>
        </section>

        {/* 3. Teams */}
        {teams.length > 0 && (
          <section className="member-detail-card">
            <h3>{t('Teams')}</h3>
            <div className="member-team-chips">
              {teams.map((tm) => {
                const inTeam = tm.members.includes(u.id);
                return (
                  <button
                    key={tm.id}
                    type="button"
                    disabled={!canManage}
                    className={`member-team-chip${inTeam ? ' on' : ''}`}
                    onClick={() => {
                      const next = teams.map((x) =>
                        x.id === tm.id ? { ...x, members: inTeam ? x.members.filter((id) => id !== u.id) : [...x.members, u.id] } : x,
                      );
                      onTeams(next);
                    }}
                  >
                    <span className="member-team-dot" style={{ background: tm.color }} />
                    {tm.name}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {/* 4. Personal Mailboxes */}
        <section className="member-detail-card">
          <h3>{t('Personal mailboxes')}</h3>
          {myBoxes.length === 0 ? (
            <p className="muted small">{t('No personal company mailbox assigned yet.')}</p>
          ) : (
            <div className="member-boxes">
              {myBoxes.map((b) => {
                const iAmDelegate = !!b.delegates?.some((d) => d.userId === me);
                const canSelfDelegate = canManage && !b.users.includes(me) && (!b.provider || b.provider === 'sprint2go');
                const toggleSelfDelegate = async () => {
                  const cur = (b.delegates ?? []).map((d) => ({ userId: d.userId, send: d.send, ...(d.silent ? { silent: true } : {}) }));
                  const next = iAmDelegate ? cur.filter((d) => d.userId !== me) : [...cur, { userId: me, send: 'as' as const, silent: true }];
                  try {
                    if (server.on) {
                      const res = await postJson<{ delegates: Account['delegates'] }>('/api/mail/delegates', { workspaceId: ws.id, accountId: b.id, delegates: next });
                      onWorkspace({ accounts: ws.accounts.map((a) => (a.id === b.id ? { ...a, delegates: res.delegates?.length ? res.delegates : undefined } : a)) });
                    } else {
                      const localDelegates = next.map((d) => ({ ...d, by: me, at: new Date().toISOString() }));
                      onWorkspace({ accounts: ws.accounts.map((a) => (a.id === b.id ? { ...a, delegates: localDelegates.length ? localDelegates : undefined } : a)) });
                    }
                    toast(iAmDelegate ? t('Removed {email} from your Mail', { email: b.email }) : t('{email} added to your Mail', { email: b.email }));
                  } catch {
                    toast(t('Couldn’t update mailbox access. Try again.'));
                  }
                };
                return (
                  <div key={b.id} className="access-row mailbox-mgmt-row">
                    <span className="acct-info">
                      <strong>{b.email}</strong>
                      <span title={stateOf(b).hint}><Badge tone={stateOf(b).ok ? 'good' : 'warn'}>{stateOf(b).label}</Badge></span>
                    </span>
                    {canManage && (
                      <div className="mailbox-mgmt-actions">
                        <Select<string>
                          value={b.users[0] ?? m.userId}
                          onChange={(uid2) => {
                            if (!uid2 || uid2 === m.userId) return;
                            onAccess(b.id, [uid2], []);
                          }}
                          label={t('Mailbox owner')}
                          width={180}
                          options={wsUsers.map((x) => ({ value: x.id, label: x.id === me ? `${x.name} (${t('You')})` : x.name, hint: x.email }))}
                        />
                        {canSelfDelegate && (
                          <button
                            type="button"
                            className={`ghost-btn outline sm${iAmDelegate ? ' on' : ''}`}
                            title={iAmDelegate ? t('Stop opening this mailbox in your Mail') : t('Open and send from this mailbox using your admin login')}
                            onClick={() => void toggleSelfDelegate()}
                          >
                            <Inbox size={13} /> {iAmDelegate ? t('In your Mail') : t('Open in my Mail')}
                          </button>
                        )}
                        <button
                          type="button"
                          className="ghost-btn outline sm"
                          title={t('Convert to a shared inbox so multiple people can open it')}
                          onClick={() => {
                            onWorkspace({ accounts: ws.accounts.map((a) => (a.id === b.id ? { ...a, kind: 'shared' } : a)) });
                            onOpenSharedInbox(b.id);
                            toast(t('{email} is now a shared inbox', { email: b.email }));
                          }}
                        >
                          <Users size={13} /> {t('Make shared')}
                        </button>
                        {ws.accounts.length > 1 && (
                          <button className="icon-btn sm" title={t('Remove mailbox')} onClick={() => onRemoveAccount(b.id)}>
                            <Trash2 size={14} />
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <small className="mailbox-mgmt-hint">{t('Reassign a mailbox to move it to another member, or make it a shared inbox.')}</small>
            </div>
          )}
        </section>

        {/* 5. Account Lifecycle: Suspend / Reactivate / Remove */}
        {canLifecycle && (
          <section className="member-detail-card member-danger-card">
            <h3>{t('Account status')}</h3>
            {onSuspendMember && (
              <div className="member-lifecycle-row">
                <span>
                  <strong>{m.suspended ? t('Suspended in {company}', { company: ws.name }) : t('Suspend in {company}', { company: ws.name })}</strong>
                  <small>
                    {m.suspended
                      ? t('They cannot open this workspace. Reactivate to restore access.')
                      : t('Temporarily block access to this workspace without deleting their emails or files.')}
                  </small>
                </span>
                {m.suspended ? (
                  <button type="button" className="primary-btn sm" onClick={() => onSuspendMember(u.id, false)}>
                    <UserCheck size={13} /> {t('Reactivate')}
                  </button>
                ) : (
                  <button type="button" className="ghost-btn outline sm" onClick={() => setConfirmAction(confirmAction === 'suspend' ? null : 'suspend')}>
                    <UserX size={13} /> {t('Suspend')}
                  </button>
                )}
              </div>
            )}
            <SmoothHeight>
              {confirmAction === 'suspend' && onSuspendMember && (
                <div className="role-confirm" role="alert">
                  <span>{t('Suspend {name} in {company}? They won’t be able to open this workspace until reactivated. Their emails and files stay safe.', { name: u.name, company: ws.name })}</span>
                  <div className="role-confirm-actions">
                    <button type="button" className="ghost-btn sm" onClick={() => setConfirmAction(null)}>{t('Cancel')}</button>
                    <button
                      type="button"
                      className="primary-btn sm danger"
                      onClick={() => {
                        onSuspendMember(u.id, true);
                        setConfirmAction(null);
                      }}
                    >
                      {t('Suspend')}
                    </button>
                  </div>
                </div>
              )}
            </SmoothHeight>
            {m.role !== 'owner' && (
              <>
                <div className="member-lifecycle-row">
                  <span>
                    <strong>{t('Remove from {company}', { company: ws.name })}</strong>
                    <small>{t('Revokes access to this workspace. Their personal mailboxes become unassigned.')}</small>
                  </span>
                  <button type="button" className="ghost-btn outline sm danger" onClick={() => setConfirmAction(confirmAction === 'remove' ? null : 'remove')}>
                    <Trash2 size={13} /> {t('Remove')}
                  </button>
                </div>
                <SmoothHeight>
                  {confirmAction === 'remove' && (
                    <div className="role-confirm" role="alert">
                      <span>{t('Remove {name} from {company}? Their personal mailboxes will become unassigned.', { name: u.name, company: ws.name })}</span>
                      <div className="role-confirm-actions">
                        <button type="button" className="ghost-btn sm" onClick={() => setConfirmAction(null)}>{t('Cancel')}</button>
                        <button
                          type="button"
                          className="primary-btn sm danger"
                          onClick={() => {
                            onRemoveMember(u.id);
                            setSelectedId(null);
                          }}
                        >
                          {t('Remove')}
                        </button>
                      </div>
                    </div>
                  )}
                </SmoothHeight>
              </>
            )}
          </section>
        )}
      </div>
    );
  }

  const adminCount = ws.members.filter((m) => m.role !== 'member').length;
  const suspendedCount = ws.members.filter((m) => !!m.suspended).length;
  const q = query.trim().toLowerCase();
  const visible = ws.members
    .map((m) => ({ m, u: users.find((x) => x.id === m.userId) }))
    .filter((row): row is { m: Workspace['members'][number]; u: User } => !!row.u)
    .filter(({ m, u }) => {
      if (filter === 'admins' && m.role === 'member') return false;
      if (filter === 'suspended' && !m.suspended) return false;
      if (!q) return true;
      const boxes = ws.accounts.filter((a) => !a.temp && a.kind === 'personal' && a.users.includes(m.userId));
      return (
        u.name.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q) ||
        (u.title ?? '').toLowerCase().includes(q) ||
        (u.department ?? '').toLowerCase().includes(q) ||
        boxes.some((b) => b.email.toLowerCase().includes(q))
      );
    });

  return (
    <div className="member-dir">
      <h2>{t('Members')}</h2>
      <p className="set-intro">{t('People in {company} and their personal company mailboxes.', { company: ws.name || t('this workspace') })}</p>
      <div className="access-toolbar member-dir-toolbar">
        <label className="access-search">
          <Search size={13} />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('Search members…')}
            aria-label={t('Search members…')}
          />
          {query && (
            <button type="button" className="access-search-clear" onClick={() => setQuery('')} aria-label={t('Clear search')}>
              <X size={12} />
            </button>
          )}
        </label>
        <div className="access-filters" role="group" aria-label={t('Filter members')}>
          <button type="button" className={filter === 'all' ? 'on' : ''} onClick={() => setFilter('all')}>
            {t('All ({n})', { n: ws.members.length })}
          </button>
          <button type="button" className={filter === 'admins' ? 'on' : ''} onClick={() => setFilter('admins')}>
            {t('Admins ({n})', { n: adminCount })}
          </button>
          {suspendedCount > 0 && (
            <button type="button" className={filter === 'suspended' ? 'on' : ''} onClick={() => setFilter('suspended')}>
              {t('Suspended ({n})', { n: suspendedCount })}
            </button>
          )}
        </div>
      </div>
      <div className="acct-list">
        {visible.length === 0 ? (
          <div className="access-empty">{q ? t('No people match “{q}”.', { q: query.trim() }) : t('No members here.')}</div>
        ) : (
          visible.map(({ m, u }) => {
            const myBoxes = ws.accounts.filter((a) => !a.temp && a.kind === 'personal' && a.users.includes(m.userId));
            const primaryBox = myBoxes[0]?.email ?? u.email;
            const extraBoxes = myBoxes.slice(1);
            const badBox = myBoxes.find((b) => !stateOf(b).ok);
            const boxState = myBoxes.length ? stateOf(badBox ?? myBoxes[0]) : null;
            const sub = u.title ? `${u.title} · ${primaryBox}` : primaryBox;
            return (
              <div key={m.userId} className="acct-block">
                <button type="button" className="acct-row member-dir-row" onClick={() => setSelectedId(m.userId)}>
                  <PersonCell
                    person={u}
                    sub={sub}
                    badges={
                      <>
                        {m.userId === me && <Badge tone="accent">{t('You')}</Badge>}
                        {m.suspended && <Badge tone="warn">{t('Suspended')}</Badge>}
                        {extraBoxes.length > 0 && (
                          <span title={extraBoxes.map((b) => b.email).join(', ')}>
                            <Badge>{`+${extraBoxes.length}`}</Badge>
                          </span>
                        )}
                      </>
                    }
                  />
                  {!m.suspended && boxState && (
                    <span title={boxState.hint}>
                      <Badge tone={boxState.ok ? 'good' : 'warn'}>{boxState.label}</Badge>
                    </span>
                  )}
                  <span className="role-tag">{roleName(m.role)}</span>
                  <ChevronRight size={15} className="member-dir-chev" />
                </button>
              </div>
            );
          })
        )}
        {showWaiting && <WaitingToJoin workspaceId={ws.id} />}
        {canManage && (
          <button className="acct-add" onClick={onInvite}>
            <UserPlus size={16} /> <span>{t('Invite someone')}</span>
          </button>
        )}
      </div>
    </div>
  );
}
