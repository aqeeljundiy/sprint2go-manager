import { useEffect, useRef } from 'react';
import { Keyboard, LogOut, Monitor, Moon, ServerCog, Settings as Cog, Sun, UserPlus, UserRound, LifeBuoy } from 'lucide-react';
import { server } from '../sync';
import type { Person, User } from '../types';
import type { Settings, ThemePref } from '../settings';
import { Avatar } from './Avatar';
import { t, tn } from '../i18n';
import { adminHome } from '../surface';

export type SettingsSection = 'workspace' | 'members' | 'mailboxes' | 'email' | 'agency' | 'permissions' | 'teams' | 'stages' | 'clients' | 'apps' | 'meetings' | 'ai' | 'billing' | 'storage' | 'security' | 'import' | 'account' | 'appearance' | 'mail' | 'notifications' | 'shortcuts' | 'developer' | 'myapps' | 'help' | 'mailapps' | 'mailaccess' | 'mailstorage' | 'mailgroups' | 'mailrules' | 'domains' | 'ai-apps' | 'app-chat' | 'app-calendar' | 'app-projects' | 'app-tables' | 'app-drive'; // app-*: v2's one page per app (SettingsV2.tsx) // ai-apps: Connect AI apps (AiAppsPage.tsx); before it, the last four: Mail for teams (src/components/mail/)

interface Props {
  me: Person & { color?: string };
  settings: Settings;
  used?: number;
  quota?: number;
  workspaceCount?: number;
  onSettings: (s: SettingsSection) => void;
  onTheme: (t: ThemePref) => void;
  onSignOut: () => void;
  onClose: () => void;
  others: User[]; // other people signed in on this device
  onSwitchUser: (id: string) => void;
  onAddUser: () => void;
}

export function AccountMenu({ me, settings, workspaceCount, onSettings, onTheme, onSignOut, onClose, others, onSwitchUser, onAddUser }: Props) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const down = (e: MouseEvent) => {
      if (!(e.target as HTMLElement).closest('.account-wrap')) onClose();
    };
    const key = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    document.addEventListener('mousedown', down);
    document.addEventListener('keydown', key);
    return () => {
      document.removeEventListener('mousedown', down);
      document.removeEventListener('keydown', key);
    };
  }, [onClose]);

  return (
    <div className="account-menu" ref={ref} role="menu">
      <div className="am-head">
        <Avatar person={me} size={42} />
        <div>
          <strong>{me.name}</strong>
          <small>{t('Signed in as {email}', { email: me.email })}</small>
          {workspaceCount ? <small>{tn(workspaceCount, '{n} workspace', '{n} workspaces')}</small> : settings.title ? <small>{settings.title}</small> : null}
        </div>
      </div>

      <div className="am-theme segmented wide">
        {([
          ['light', Sun, t('Light')],
          ['dark', Moon, t('Dark')],
          ['system', Monitor, t('Auto')],
        ] as const).map(([id, Icon, label]) => (
          <button key={id} className={settings.theme === id ? 'on' : ''} onClick={() => onTheme(id)}>
            <Icon size={14} /> {label}
          </button>
        ))}
      </div>

      <button className="am-item" onClick={() => onSettings('account')}>
        <UserRound size={16} /> {t('Account & sign-in')}
      </button>
      <button className="am-item" onClick={() => onSettings('appearance')}>
        <Cog size={16} /> {t('Personal settings')}
      </button>
      <button className="am-item" onClick={() => onSettings('help')}>
        <LifeBuoy size={16} /> {t('Help & support')}
      </button>
      <button className="am-item" onClick={() => onSettings('shortcuts')}>
        <Keyboard size={16} /> {t('Keyboard shortcuts')}
      </button>
      <div className="am-sep" />
      {others.length > 0 && <div className="am-label">{t('Also signed in here')}</div>}
      {others.map((u) => (
        <button key={u.id} className="am-item am-user" onClick={() => onSwitchUser(u.id)}>
          <Avatar person={u} size={26} />
          <span className="amu-text">
            <strong>{u.name}</strong>
            <small>{u.email}</small>
          </span>
        </button>
      ))}
      <button className="am-item" onClick={onAddUser}>
        <UserPlus size={16} /> {t('Add another account')}
      </button>
      <div className="am-sep" />
      {server.operator && (
        <a className="am-item" href={adminHome}>
          <ServerCog size={16} /> {t('Operator backend')}
        </a>
      )}
      <button className="am-item danger" onClick={onSignOut}>
        <LogOut size={16} /> {t('Sign out of {name}', { name: me.name.split(' ')[0] })}
      </button>
    </div>
  );
}
