import { AtSign } from 'lucide-react';
import { t } from '../i18n';
import { Select } from './ui/Select';

/**
 * Which connected account to look at in Calendar and Meetings: all of them, or one address. One choice for both apps,
 * kept on this device (App). Only shown to people with two or more accounts.
 */
export function AccountPicker({ accounts, value, onChange }: { accounts: string[]; value: string; onChange: (a: string) => void }) {
  if (accounts.length < 2) return null;
  return (
    <div className="acct-pick sb-label">
      <Select
        value={value || 'all'}
        onChange={(v) => onChange(v === 'all' ? '' : v)}
        label={t('Account')}
        title={t('Show calendars and meetings from')}
        className="sel-flat"
        width={280}
        options={[{ value: 'all', label: t('All accounts'), icon: <AtSign size={14} /> }, ...accounts.map((a) => ({ value: a, label: a, icon: <AtSign size={14} /> }))]}
      />
    </div>
  );
}
