// A sign-up or password code on Today: hidden until an operator asks, and each look is written in the audit log
// (server/admin.ts, today/code), because a code opens someone's account.
import { useState } from 'react';
import { post } from './api';
import { t } from '../i18n';

export function RevealCode({ kind, id, className = 'ghost-btn sm', codeClass = 'adm-code' }: { kind: 'signup' | 'reset'; id: string; className?: string; codeClass?: string }) {
  const [code, setCode] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (code) return <code className={codeClass}>{code}</code>;
  return (
    <button
      type="button"
      className={className}
      disabled={busy}
      title={error || t('Showing it is written in the audit log')}
      onClick={() => {
        setBusy(true);
        post<{ code: string }>('today/code', { kind, key: id })
          .then((r) => setCode(r.code))
          .catch((e) => setError(e instanceof Error ? e.message : t('That code has expired.')))
          .finally(() => setBusy(false));
      }}
    >
      {error ? t('Expired') : t('Show code')}
    </button>
  );
}
