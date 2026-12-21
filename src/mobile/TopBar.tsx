import { type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronLeft, type LucideIcon } from 'lucide-react';
import { t } from '../i18n';
import type { AppId } from '../types';
import { openAppMenu, useAppMenu, useTopBarClaim, useTopTargets } from './chrome';

/**
 * An app takes over parts of the phone's top bar (docs/mobile-kit.md, section 3). Render it anywhere in the app's own
 * tree, before or after an early return; what it holds stays live with the app's state. Parts left out keep the
 * shell's default (the company logo with your avatar, the app's name, search).
 *
 *   <TopBar app="calendar" lead={<TopBarButton icon={Menu} label={t('Menu')} onClick={openDrawer} />} title={<MonthButton />} actions={<TodayButton />} />
 *   <TopBar app="mail" replace={<MailSearchPill />} />            the whole row is the app's (Gmail's search pill)
 *   <TopBar app="tasks" lead={<TopBarBack label={t('Tasks')} onClick={toBrowse} />} />
 *
 * Nothing on desktop: the bar is phones only.
 */
export function TopBar({ app, lead, title, actions, search = true, replace }: { app: AppId; lead?: ReactNode; title?: ReactNode; actions?: ReactNode; search?: boolean; replace?: ReactNode }) {
  useTopBarClaim(app, { lead: lead !== undefined, title: title !== undefined, actions: actions !== undefined, search, replace: replace !== undefined });
  const to = useTopTargets();
  return (
    <>
      {replace !== undefined && to.replace && createPortal(replace, to.replace)}
      {replace === undefined && lead !== undefined && to.lead && createPortal(lead, to.lead)}
      {replace === undefined && title !== undefined && to.title && createPortal(title, to.title)}
      {replace === undefined && actions !== undefined && to.actions && createPortal(actions, to.actions)}
    </>
  );
}

/** A 44 px icon button for the bar's left slot or its actions (☰, Today, a filter). */
export function TopBarButton({ icon: Icon, label, onClick, className = '' }: { icon: LucideIcon; label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" className={`icon-btn mt-btn ${className}`} onClick={onClick} aria-label={label} title={label}>
      <Icon size={22} />
    </button>
  );
}

/** Back in the bar's left slot: the chevron alone, or with the screen it goes back to ("‹ Tasks"). */
export function TopBarBack({ label, onClick }: { label?: string; onClick: () => void }) {
  return (
    <button type="button" className={`mt-back${label ? ' named' : ''}`} onClick={onClick} aria-label={label ? t('Back to {screen}', { screen: label }) : t('Back')}>
      <ChevronLeft size={24} />
      {label && <span>{label}</span>}
    </button>
  );
}

/** An app's own title in the bar. On Clear glass phones a main screen's title opens the app's sidebar, like the
 * shell's (board 07.0b); a sub-screen's title (small, next to Back) and everywhere else stays a heading. */
export function TopBarTitle({ text, small = false }: { text: string; small?: boolean }) {
  const menu = useAppMenu();
  if (menu && !small)
    return (
      <button type="button" className="mt-title" onClick={openAppMenu} aria-haspopup="dialog" aria-label={t('{title}: open the menu', { title: text })}>
        <span className="mt-title-text">{text}</span>
        <ChevronDown size={16} className="mt-chev" />
      </button>
    );
  return (
    <h1 className={`mt-title plain${small ? ' small' : ''}`}>
      <span className="mt-title-text">{text}</span>
    </h1>
  );
}
