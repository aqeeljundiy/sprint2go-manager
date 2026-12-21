import { useRef, useState, type ReactNode } from 'react';
import { useActionMenu } from './ui/ActionSheet';
import { usePersisted } from '../settings';
import { term } from '../terms';
import {
  Activity,
  Archive,
  ChevronRight,
  Mails,
  MailOpen,
  FileText,
  Inbox,
  PanelLeftClose,
  PanelLeftOpen,
  PenLine,
  Send,
  ShieldAlert,
  Star,
  Trash2,
  type LucideIcon, Clock, CalendarClock, UserCheck, Plus, ListChecks, Inbox as InboxIcon, Hourglass, ListTodo, File, Tag, Folder, Settings, HelpCircle, Paperclip, Contact as ContactIcon } from 'lucide-react';
import type { Account, AppId, FolderId, Label, View, Workspace } from '../types';
import { usePhone } from '../mobile/media';
import { WorkspaceLogo } from './WorkspaceLogo';
import { t, tx } from '../i18n';
import type { MailState } from '../mailStatus';
import { InboxSwitcher } from './mail/InboxSwitcher';

import { teamV2 } from '../surface';
export const FOLDERS: { id: FolderId; icon: LucideIcon }[] = [
  { id: 'inbox', icon: Inbox },
  { id: 'starred', icon: Star },
  { id: 'sent', icon: Send },
  { id: 'drafts', icon: FileText },
  { id: 'archive', icon: Archive },
  { id: 'all', icon: Mails },
  { id: 'spam', icon: ShieldAlert },
  { id: 'trash', icon: Trash2 },
  { id: 'snoozed', icon: Clock },
  { id: 'scheduled', icon: CalendarClock },
  { id: 'assigned', icon: UserCheck },
];

/** v2 (board 06.10): six folders show; the rest fold under More with the extra views, so labels and projects stay in
 *  reach. Nothing is removed, and More opens by itself while one of them is in use. */
const V2_PINNED_FOLDERS: FolderId[] = ['inbox', 'starred', 'snoozed', 'sent', 'drafts', 'archive'];
const PINNED_FOLDERS = teamV2 ? FOLDERS.filter((f) => V2_PINNED_FOLDERS.includes(f.id)).sort((a, b) => V2_PINNED_FOLDERS.indexOf(a.id) - V2_PINNED_FOLDERS.indexOf(b.id)) : FOLDERS;
const MORE_FOLDERS = teamV2 ? FOLDERS.filter((f) => !V2_PINNED_FOLDERS.includes(f.id)) : [];

/** A mail folder's name in the person's language: the sidebar, the list's title, the phone's switcher. */
export function folderName(id: FolderId): string {
  switch (id) {
    case 'inbox':
      return t('Inbox');
    case 'all':
      return t('All mail');
    case 'starred':
      return t('Starred');
    case 'sent':
      return t('Sent');
    case 'drafts':
      return t('Drafts');
    case 'archive':
      return tx('folder', 'Archive');
    case 'spam':
      return t('Spam');
    case 'trash':
      return t('Trash');
    case 'snoozed':
      return t('Snoozed');
    case 'scheduled':
      return t('Scheduled');
    case 'assigned':
      return t('Assigned to me');
  }
}

export type Mode = AppId | 'settings';

export const SIDEBAR_MIN = 200;
export const SIDEBAR_MAX = 360;

interface Props {
  mode: Mode;
  title: string;
  collapsed: boolean;
  onCollapse: (c: boolean) => void;
  width: number;
  onWidth: (w: number) => void;
  /** Sidebar contents for every app except Mail. */
  panel?: ReactNode;
  /** Workspace switcher + account, shown in the phone drawer (the rail is hidden there). */
  mobileTop?: ReactNode;
  /** The app's settings button (a gear that opens Settings at this app's section), next to the title. */
  settings?: ReactNode;
  accounts: Account[];
  activeAccount: string; // 'all' or an account id
  accountUnread: Record<string, number>;
  /** Each mailbox's state (src/mailStatus.ts): only problems show under its name. */
  accountState?: Record<string, MailState>;
  /** The colour of a mailbox's domain (Settings, Domains; lookOf in src/domains.ts), shown as a dot by its icon. */
  brandColor?: (email: string) => string | undefined;
  /** Mailboxes someone gave you access to (delegation): marked as theirs in the list. */
  delegated?: Set<string>;
  onAccountFilter: (id: string) => void;
  onNewTemp?: () => void;
  /** Marks every email in a folder read (the folder's right-click menu). */
  onFolderRead?: (id: FolderId) => void;
  /** Admins: add a mailbox (Settings' dialog), offered in the inbox picker. */
  onAddAccount?: () => void;
  onNewProject?: () => void;
  onTempMenu?: (a: Account, anchor: HTMLElement) => void;
  onStopDelegated?: (a: Account) => void;
  view: View;
  labels: Label[];
  /** Mail's Labels under the folders (src/components/mail/Labels.tsx: the tree, folds, + and each label's menu). */
  labelNav?: ReactNode;
  clients?: { id: string; name: string; color: string }[];
  onClient?: (id: string) => void;
  counts: Partial<Record<FolderId, number>>;
  open: boolean; // mobile drawer
  onSelect: (v: View) => void;
  onCompose: () => void;
  /** Why Compose is off (sending isn't set up). The button stays clickable so it can say why. */
  composeOff?: string;
  onClose: () => void;
  /** Mail: saved searches (desktop sidebar and phone drawer), and the inbox tabs in the phone drawer (mail/Sorting.tsx). */
  savedNav?: ReactNode;
  tabNav?: ReactNode;
  /** Phones, Mail: Gmail's drawer. Its header (the company and you), labels and projects with counts, settings last. */
  phoneMail?: {
    workspace: Workspace;
    email: string;
    onAccounts: () => void;
    labels: Label[]; // the ones in use
    labelNav?: ReactNode; // Mail's own Labels section (replaces `labels` when given)
    tagUnread: Record<string, number>; // `label:<id>` / `project:<id>`: unread in the inbox
    todo: number;
    onSettings: () => void;
    onHelp: () => void;
  };
}

export function Sidebar(props: Props) {
  const { mode, collapsed, view, counts, open } = props;
  const isActive = (v: View) => mode === 'mail' && v.kind === view.kind && v.id === view.id;
  const [moreStored, setMoreOpen] = usePersisted<boolean>('s2g-mail-more', false);
  const moreOpen = moreStored || (['tracking', 'todos', 'contacts', 'files'] as string[]).includes(view.kind) || (view.kind === 'folder' && MORE_FOLDERS.some((f) => f.id === view.id));
  // Right-click a folder: open it, or mark everything in it read (with Undo).
  const [folderHit, setFolderHit] = useState<FolderId | null>(null);
  const folderMenu = useActionMenu(() =>
    !folderHit
      ? []
      : [
          { label: t('Open {folder}', { folder: folderName(folderHit) }), icon: FOLDERS.find((f) => f.id === folderHit)?.icon, run: () => props.onSelect({ kind: 'folder', id: folderHit }) },
          ...(props.onFolderRead ? [{ label: t('Mark all as read'), icon: MailOpen, run: () => props.onFolderRead!(folderHit) }] : []),
        ],
  );
  const asideRef = useRef<HTMLElement>(null);
  const phone = usePhone();

  /** Drag the right edge to resize; dragging far enough left collapses it. */
  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    const startX = e.clientX;
    const startW = collapsed ? 68 : props.width;
    document.body.classList.add('resizing', 'resizing-x');
    const move = (ev: PointerEvent) => {
      const w = startW + ev.clientX - startX;
      if (w < 140) {
        props.onCollapse(true);
      } else {
        props.onCollapse(false);
        props.onWidth(Math.min(Math.max(w, SIDEBAR_MIN), SIDEBAR_MAX));
      }
    };
    const up = () => {
      document.body.classList.remove('resizing', 'resizing-x');
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', up);
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', up);
  };

  return (
    <>
      <div className={`scrim ${open ? 'show' : ''}`} onClick={props.onClose} />
      <aside
        ref={asideRef}
        className={`sidebar ${open ? 'open' : ''} ${collapsed ? 'collapsed' : ''}`}
        style={{ ['--sb-w' as string]: `${collapsed ? 68 : props.width}px` }}
      >
        {phone && mode === 'mail' && props.phoneMail ? (
          <PhoneMailDrawer {...props} pm={props.phoneMail} isActive={isActive} />
        ) : (
          <>
        {props.mobileTop && <div className="sb-mobile-top">{props.mobileTop}</div>}
        <div className="sb-top">
          <h2 className="sb-title sb-label">{props.title}</h2>
          {props.settings}
          <button
            className="icon-btn sm collapse-btn"
            onClick={() => props.onCollapse(!collapsed)}
            title={collapsed ? t('Expand sidebar ( [ )') : t('Collapse sidebar ( [ )')}
          >
            {collapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
          </button>
        </div>

        <div className="sb-scroll">
          {/* keyed so the panel fades in when switching sections */}
          <div className="sb-panel" key={mode}>
            {mode !== 'mail' ? (
              props.panel
            ) : (
              <>
                <button className={`compose-btn ${props.composeOff ? 'off' : ''}`} onClick={props.onCompose} title={props.composeOff ?? t('Compose (C)')} aria-disabled={props.composeOff ? true : undefined}>
                  <PenLine size={16} />
                  <span className="sb-label">{t('Compose')}</span>
                  <kbd className="sb-label">C</kbd>
                </button>

                <InboxSwitcher
                  accounts={props.accounts}
                  active={props.activeAccount}
                  unread={props.accountUnread}
                  state={props.accountState}
                  delegated={props.delegated}
                  brandColor={props.brandColor}
                  onPick={props.onAccountFilter}
                  onNewTemp={props.onNewTemp}
                  onAddAccount={props.onAddAccount}
                  onTempMenu={props.onTempMenu}
                  onStopDelegated={props.onStopDelegated}
                />
                <div className="nav-heading sb-label">{t('Folders')}</div>
                <nav className="nav">
                  {PINNED_FOLDERS.map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      className={`nav-item ${isActive({ kind: 'folder', id }) ? 'active' : ''}`}
                      onClick={() => props.onSelect({ kind: 'folder', id })}
                      onContextMenu={(e) => (setFolderHit(id), folderMenu.bind.onContextMenu(e))}
                      title={folderName(id)}
                    >
                      <Icon size={17} />
                      <span className="sb-label">{folderName(id)}</span>
                      {counts[id] ? <span className="count">{counts[id]}</span> : null}
                    </button>
                  ))}
                  {folderMenu.menu}
                </nav>

                {/* Gmail's "More": the extra views folded under the folders, so labels stay in reach. Open while one is in use. */}
                <button type="button" className="nav-more-head sb-label" aria-expanded={moreOpen} onClick={() => setMoreOpen(!moreOpen)}>
                  <ChevronRight size={14} className={`rot-chev${moreOpen ? ' open' : ''}`} /> {t('More')}
                </button>
                <div className={`fold${moreOpen ? ' open' : ''}`}>
                <nav className="nav">
                  {MORE_FOLDERS.map(({ id, icon: Icon }) => (
                    <button
                      key={id}
                      className={`nav-item ${isActive({ kind: 'folder', id }) ? 'active' : ''}`}
                      onClick={() => props.onSelect({ kind: 'folder', id })}
                      onContextMenu={(e) => (setFolderHit(id), folderMenu.bind.onContextMenu(e))}
                      title={folderName(id)}
                    >
                      <Icon size={17} />
                      <span className="sb-label">{folderName(id)}</span>
                      {counts[id] ? <span className="count">{counts[id]}</span> : null}
                    </button>
                  ))}
                  <button
                    className={`nav-item ${isActive({ kind: 'tracking', id: 'tracking' }) ? 'active' : ''}`}
                    onClick={() => props.onSelect({ kind: 'tracking', id: 'tracking' })}
                    title={t('Waiting for reply')}
                  >
                    <Activity size={17} />
                    <span className="sb-label">{t('Waiting for reply')}</span>
                  </button>
                  <button
                    className={`nav-item ${isActive({ kind: 'todos', id: 'todos' }) ? 'active' : ''}`}
                    onClick={() => props.onSelect({ kind: 'todos', id: 'todos' })}
                    title={t('To-do: emails that asked you to do something')}
                  >
                    <ListChecks size={17} />
                    <span className="sb-label">{t('To-do')}</span>
                  </button>
                  <button
                    className={`nav-item ${isActive({ kind: 'contacts', id: 'contacts' }) ? 'active' : ''}`}
                    onClick={() => props.onSelect({ kind: 'contacts', id: 'contacts' })}
                    title={t('Contacts')}
                  >
                    <ContactIcon size={17} />
                    <span className="sb-label">{t('Contacts')}</span>
                  </button>
                  <button className={`nav-item ${isActive({ kind: 'files', id: 'files' }) ? 'active' : ''}`} onClick={() => props.onSelect({ kind: 'files', id: 'files' })} title={t('Files: every attachment in your mail')}>
                    <Paperclip size={17} />
                    <span className="sb-label">{t('Files')}</span>
                  </button>

                </nav>
                </div>
                {props.savedNav}

                {props.labelNav}

                {(!!props.clients?.length || props.onNewProject) && (
                  <>
                    <div className="nav-heading sb-label">{term.Many}</div>
                    <nav className="nav">
                      {props.clients?.map((c) => (
                        <button key={c.id} className="nav-item" onClick={() => props.onClient?.(c.id)} title={t('{name}: emails on the {project} page', { name: c.name, project: term.one })}>
                          <span className="dot" style={{ background: c.color }} />
                          <span className="sb-label">{c.name}</span>
                        </button>
                      ))}
                      {props.onNewProject && (
                        <button className="nav-item temp-add" onClick={props.onNewProject} title={t('New {project}', { project: term.one })}>
                          <Plus size={16} />
                          <span className="sb-label">{t('New {project}', { project: term.one })}</span>
                        </button>
                      )}
                    </nav>
                  </>
                )}
              </>
            )}
          </div>
        </div>

          </>
        )}
        <div className="sb-resize" onPointerDown={startResize} onDoubleClick={() => props.onCollapse(!collapsed)} title={t('Drag to resize · double-click to collapse')} />
      </aside>
    </>
  );
}

/**
 * Mail's folders on a phone: Gmail's drawer. Inboxes where Gmail lists accounts, then the folders, labels and projects
 * (Gmail's labels), with what's unread on the right and the current one on a pill; Mail settings and Help last.
 */
function PhoneMailDrawer(props: Props & { pm: NonNullable<Props['phoneMail']>; isActive: (v: View) => boolean }) {
  const { pm, view, counts, isActive } = props;
  const boxes = props.accounts.filter((a) => !a.temp);
  const temps = props.accounts.filter((a) => a.temp);
  const shared = boxes.some((a) => a.kind === 'shared');
  const inboxOn = (id: string) => view.kind === 'folder' && view.id === 'inbox' && props.activeAccount === id;
  const item = (key: string, Icon: LucideIcon | null, label: string, on: boolean, run: () => void, count?: number, color?: string) => (
    <button key={key} type="button" className={`gm-nav${on ? ' active' : ''}`} aria-current={on || undefined} onClick={run}>
      {Icon ? <Icon size={20} style={color ? { color } : undefined} /> : <span />}
      <span className="gm-nav-label">{label}</span>
      {count ? <span className="gm-nav-count">{count > 999 ? '999+' : count}</span> : null}
    </button>
  );
  // Picking a folder keeps the inbox you chose (Gmail keeps the account); the switcher above says which one it is.
  const pick = (v: View) => props.onSelect(v);
  void boxes;
  void temps;
  return (
    <div className="gm-drawer">
      <button type="button" className="gm-drawer-head" onClick={pm.onAccounts} aria-haspopup="dialog" aria-label={t('Your account and companies')}>
        <WorkspaceLogo ws={pm.workspace} size={28} />
        <span className="gm-drawer-who">
          <b>{pm.workspace.name}</b>
          <small>{pm.email}</small>
        </span>
      </button>
      <div className="gm-drawer-scroll">
        {/* The same inbox picker as on computers (full addresses, problems and unread under each, temporary
            addresses, New temporary address, Add an email address), as a sheet; then this inbox's folders. */}
        <div className="gm-switch">
          <InboxSwitcher
            accounts={props.accounts}
            active={props.activeAccount}
            unread={props.accountUnread}
            state={props.accountState}
            delegated={props.delegated}
            brandColor={props.brandColor}
            onPick={(id) => (props.onAccountFilter(id), props.onSelect({ kind: 'folder', id: 'inbox' }))}
            onNewTemp={props.onNewTemp}
            onAddAccount={props.onAddAccount}
            onTempMenu={props.onTempMenu}
            onStopDelegated={props.onStopDelegated}
          />
        </div>
        <nav className="gm-nav-group" aria-label={t('Inboxes')}>
          {item('inbox', InboxIcon, t('Inbox'), inboxOn(props.activeAccount), () => props.onSelect({ kind: 'folder', id: 'inbox' }), props.accountUnread[props.activeAccount] ?? counts.inbox)}
          {props.tabNav}
          {shared && item('assigned', UserCheck, t('Assigned to me'), isActive({ kind: 'folder', id: 'assigned' }), () => pick({ kind: 'folder', id: 'assigned' }), counts.assigned)}
        </nav>
        <div className="gm-sep" />
        <nav className="gm-nav-group" aria-label={t('Folders')}>
          {item('starred', Star, folderName('starred'), isActive({ kind: 'folder', id: 'starred' }), () => pick({ kind: 'folder', id: 'starred' }))}
          {item('snoozed', Clock, folderName('snoozed'), isActive({ kind: 'folder', id: 'snoozed' }), () => pick({ kind: 'folder', id: 'snoozed' }))}
          {item('tracking', Hourglass, t('Waiting for reply'), isActive({ kind: 'tracking', id: 'tracking' }), () => pick({ kind: 'tracking', id: 'tracking' }))}
          {item('todos', ListTodo, t('To-do'), isActive({ kind: 'todos', id: 'todos' }), () => pick({ kind: 'todos', id: 'todos' }), pm.todo)}
          {item('files', Paperclip, t('Files'), isActive({ kind: 'files', id: 'files' }), () => pick({ kind: 'files', id: 'files' }))}
          {item('sent', Send, folderName('sent'), isActive({ kind: 'folder', id: 'sent' }), () => pick({ kind: 'folder', id: 'sent' }))}
          {item('scheduled', CalendarClock, folderName('scheduled'), isActive({ kind: 'folder', id: 'scheduled' }), () => pick({ kind: 'folder', id: 'scheduled' }), counts.scheduled)}
          {item('drafts', File, folderName('drafts'), isActive({ kind: 'folder', id: 'drafts' }), () => pick({ kind: 'folder', id: 'drafts' }), counts.drafts)}
          {item('archive', Archive, folderName('archive'), isActive({ kind: 'folder', id: 'archive' }), () => pick({ kind: 'folder', id: 'archive' }))}
          {item('all', Mails, folderName('all'), isActive({ kind: 'folder', id: 'all' }), () => pick({ kind: 'folder', id: 'all' }))}
          {item('spam', ShieldAlert, folderName('spam'), isActive({ kind: 'folder', id: 'spam' }), () => pick({ kind: 'folder', id: 'spam' }), counts.spam)}
          {item('trash', Trash2, folderName('trash'), isActive({ kind: 'folder', id: 'trash' }), () => pick({ kind: 'folder', id: 'trash' }))}
        </nav>
        {props.savedNav}
        {pm.labelNav}
        {!pm.labelNav && pm.labels.length > 0 && (
          <>
            <div className="gm-sep" />
            <div className="gm-head">{t('Labels')}</div>
            <nav className="gm-nav-group" aria-label={t('Labels')}>
              {pm.labels.map((l) => item(`label:${l.id}`, Tag, l.name, isActive({ kind: 'label', id: l.id }), () => pick({ kind: 'label', id: l.id }), pm.tagUnread[`label:${l.id}`], l.color))}
            </nav>
          </>
        )}
        {!!props.clients?.length && (
          <>
            {pm.labels.length === 0 && !pm.labelNav && <div className="gm-sep" />}
            <div className="gm-head">{term.Many}</div>
            <nav className="gm-nav-group" aria-label={term.Many}>
              {props.clients?.map((c) => item(`project:${c.id}`, Folder, c.name, isActive({ kind: 'project', id: c.id }), () => pick({ kind: 'project', id: c.id }), pm.tagUnread[`project:${c.id}`], c.color))}
            </nav>
          </>
        )}
        <div className="gm-sep" />
        <nav className="gm-nav-group">
          {item('contacts', ContactIcon, t('Contacts'), isActive({ kind: 'contacts', id: 'contacts' }), () => props.onSelect({ kind: 'contacts', id: 'contacts' }))}
          {item('settings', Settings, t('Mail settings'), false, pm.onSettings)}
          {item('help', HelpCircle, t('Help'), false, pm.onHelp)}
        </nav>
      </div>
    </div>
  );
}
