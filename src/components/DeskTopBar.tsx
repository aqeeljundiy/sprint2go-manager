import type { ReactNode } from 'react';
import { Bell, Search, Sparkles } from 'lucide-react';
import { t } from '../i18n';

const mac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform);

interface Props {
  workspace: ReactNode; // the company switcher
  account: ReactNode; // avatar and the account menu
  notifications: ReactNode; // the bell's popover, when open
  unreadNotices: number;
  noticesOpen: boolean;
  aiOpen: boolean;
  /** What the search box says, e.g. "Search mail, people and files". */
  searchLabel: string;
  onSearch: () => void;
  onAskAI: () => void;
  onNotices: () => void;
}

/** v2 on a computer (board 04.1): the company on the left, search in the middle, Ask AI, the bell and you on the right.
 *  The same buttons the rail's foot had on v1, moved up so the rail holds only apps. */
export function DeskTopBar(p: Props) {
  return (
    <header className="top-bar">
      <div className="tb-company">{p.workspace}</div>
      <button type="button" className="tb-search" onClick={p.onSearch} aria-label={p.searchLabel}>
        <Search size={16} aria-hidden="true" />
        <span className="tb-search-text">{p.searchLabel}</span>
        <kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
      </button>
      <div className="tb-tools">
        <button type="button" className={`tb-ask ${p.aiOpen ? 'on' : ''}`} onClick={p.onAskAI} aria-pressed={p.aiOpen}>
          <Sparkles size={16} aria-hidden="true" />
          <span>{t('Ask AI')}</span>
          <kbd>{mac ? '⌘J' : 'Ctrl J'}</kbd>
        </button>
        <div className="tb-notices">
          <button type="button" className={`tb-icon ${p.noticesOpen ? 'on' : ''}`} onClick={p.onNotices} aria-label={t('Notifications')} title={t('Notifications')}>
            <Bell size={20} aria-hidden="true" />
            {p.unreadNotices ? <i aria-label={t('{n} unread', { n: p.unreadNotices })} /> : null}
          </button>
          {p.noticesOpen && p.notifications}
        </div>
        <div className="tb-account">{p.account}</div>
      </div>
    </header>
  );
}
