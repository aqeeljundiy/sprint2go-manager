import { fmtDate, fmtMonth } from './i18n/format';
import { t } from './i18n';

/** Apple Notes' sections, shared by Notes and Mail on phones: Today, Yesterday, Previous 7 days, Previous 30 days,
 * then each month (with its year when it isn't this year). */
export function sectionOf(iso: string, now = new Date()) {
  const d = new Date(iso);
  const day = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diff = Math.round((day(now) - day(d)) / 86_400_000);
  if (diff <= 0) return { key: 'today', label: t('Today') };
  if (diff === 1) return { key: 'yesterday', label: t('Yesterday') };
  if (diff < 7) return { key: 'week', label: t('Previous 7 days') };
  if (diff < 30) return { key: 'month', label: t('Previous 30 days') };
  return { key: `${d.getFullYear()}-${d.getMonth()}`, label: d.getFullYear() === now.getFullYear() ? fmtDate(d, { month: 'long' }) : fmtMonth(d) };
}
