import { Bell, ChevronDown, Search, Sparkles } from 'lucide-react';
import type { Person, Workspace } from '../types';
import { Avatar } from '../components/Avatar';
import { WorkspaceLogo } from '../components/WorkspaceLogo';
import { t } from '../i18n';

/**
 * Home's top bar on Clear glass phones (board 07.0), the computer's top bar narrowed: the company switcher on the left
 * (logo, name, chevron), then search, Ask AI, the bell and you. The logo and the avatar sit on the 16 px edge, like
 * everything under them. The buttons are 44 x 44 with no gap between them, so every point is a tap; the avatar button reaches 8 into the gutter so the face stays on the 16 px edge.
 */
export function StartTop(p: { ws: Workspace; me: Person & { color?: string }; ai: boolean; unread: number; onCompany: () => void; onSearch: () => void; onAsk: () => void; onBell: () => void; onAccount: () => void }) {
  return (
    <header className="st-top">
      <button type="button" className="st-company" onClick={p.onCompany} aria-haspopup="dialog" aria-label={t('Workspace: {name}', { name: p.ws.name })}>
        <WorkspaceLogo ws={p.ws} size={32} />
        <span className="st-name">{p.ws.name}</span>
        <ChevronDown size={16} aria-hidden="true" />
      </button>
      <button type="button" className="st-btn" onClick={p.onSearch} aria-label={t('Search')} title={t('Search')}>
        <Search size={20} />
      </button>
      {p.ai && (
        <button type="button" className="st-btn st-ai" onClick={p.onAsk} aria-label={t('Ask AI')} title={t('Ask AI')}>
          <Sparkles size={20} />
        </button>
      )}
      <button type="button" className="st-btn" onClick={p.onBell} aria-label={p.unread ? t('Notifications, new ones') : t('Notifications')}>
        <Bell size={20} />
        {p.unread > 0 && <i className="st-dot" />}
      </button>
      <button type="button" className="st-me" onClick={p.onAccount} aria-label={t('Your account')}>
        <Avatar person={p.me} size={32} />
      </button>
    </header>
  );
}
