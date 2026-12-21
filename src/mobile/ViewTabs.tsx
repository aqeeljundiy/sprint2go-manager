import type { AppSections } from './chrome';
import { t, tn } from '../i18n';

const count = (n: number) => (n > 99 ? '99+' : String(n));

/**
 * Clear glass phones (board 07.0b): the app's places as tabs under its title, the same names and order its own bottom
 * bar had, so each is still one tap away while the bottom bar stays the same in every app. The highlight slides
 * between them (src/slidingTabs.ts, `.segmented`). Tapping the current one again goes back to its top.
 */
export function ViewTabs({ bar }: { bar: AppSections }) {
  return (
    <nav className="view-tabs" aria-label={t('Views')}>
      <div className="segmented" role="tablist">
        {bar.sections.map(({ id, label, badge, dot, run }) => {
          const on = bar.current === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={on}
              className={on ? 'on' : ''}
              onClick={() => (run ? run() : on ? bar.onReselect?.(id) : bar.onChange(id))}
            >
              {label}
              {badge ? (
                <span className="vt-count" aria-label={tn(badge, '{n} new', '{n} new')}>
                  {count(badge)}
                </span>
              ) : dot ? (
                <i className="vt-dot" aria-hidden="true" />
              ) : null}
            </button>
          );
        })}
      </div>
    </nav>
  );
}
