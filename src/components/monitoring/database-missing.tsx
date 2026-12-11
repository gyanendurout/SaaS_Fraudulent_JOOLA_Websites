import { NOTICE } from './styles';

export function DatabaseMissing() {
  return (
    <p className={NOTICE} role="note">
      <strong className="font-semibold text-[var(--color-warn)]">Brand monitoring is not connected.</strong>{' '}
      This module needs the database. Set <span className="mono">NEXT_PUBLIC_SUPABASE_URL</span> and{' '}
      <span className="mono">SUPABASE_SECRET_KEY</span>, then reload.
    </p>
  );
}
