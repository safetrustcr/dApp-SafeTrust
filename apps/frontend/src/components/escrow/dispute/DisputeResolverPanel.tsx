'use client';

import type { CSSProperties } from 'react';
import { Loader2 } from 'lucide-react';
import type { SplitCheck } from '@/lib/dispute-split';

const box: CSSProperties = { marginTop: '1.5rem', padding: '1rem', backgroundColor: '#f9fafb', borderRadius: '0.5rem', border: '1px solid #e5e7eb' };
const field: CSSProperties = { width: '100%', marginTop: '0.3rem', padding: '0.6rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '0.5rem', fontSize: '0.9rem', backgroundColor: '#ffffff', boxSizing: 'border-box' };
const label: CSSProperties = { display: 'block', fontSize: '0.82rem', color: '#374151', fontWeight: 600 };

/**
 * The platform's dispute resolution: split the escrow balance between the guest
 * (approver) and the host (service provider). Submitting is blocked until the
 * two amounts add up exactly to the balance the contract holds.
 */
export function DisputeResolverPanel({
  balance,
  balanceSource,
  guestAmount,
  hostAmount,
  onGuestAmountChange,
  onHostAmountChange,
  split,
  isLoading,
  onSubmit,
}: {
  balance: string | null;
  balanceSource: 'on-chain' | 'stored' | null;
  guestAmount: string;
  hostAmount: string;
  onGuestAmountChange: (value: string) => void;
  onHostAmountChange: (value: string) => void;
  split: SplitCheck;
  isLoading: boolean;
  onSubmit: () => void;
}) {
  const disabled = isLoading || !split.valid;
  return (
    <form
      style={box}
      aria-label="Resolve the dispute"
      onSubmit={(event) => {
        event.preventDefault();
        if (!disabled) onSubmit();
      }}
    >
      <p style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#374151' }}>
        Split the escrow balance between the guest and the host. The two amounts must add up exactly to the balance.
      </p>
      <p style={{ margin: '0 0 0.75rem', fontSize: '0.88rem' }}>
        <strong>Balance to split:</strong>{' '}
        <span data-testid="split-balance">{balance === null ? 'Loading…' : `${balance} USDC`}</span>
        {balanceSource === 'stored' && (
          <span style={{ display: 'block', fontSize: '0.78rem', color: '#92400e' }}>
            The on-chain balance couldn&apos;t be read; using the stored escrow amount.
          </span>
        )}
      </p>
      <div style={{ display: 'grid', gap: '0.6rem', gridTemplateColumns: 'repeat(auto-fit, minmax(12rem, 1fr))', marginBottom: '0.75rem' }}>
        <label style={label}>
          Guest (approver)
          <input inputMode="decimal" placeholder="0.00" value={guestAmount} onChange={(event) => onGuestAmountChange(event.target.value)} style={field} />
        </label>
        <label style={label}>
          Host (service provider)
          <input inputMode="decimal" placeholder="0.00" value={hostAmount} onChange={(event) => onHostAmountChange(event.target.value)} style={field} />
        </label>
      </div>
      <div aria-live="polite" style={{ fontSize: '0.85rem', color: '#374151', marginBottom: '0.9rem' }}>
        <div>Total: <strong data-testid="split-total">{split.total} USDC</strong></div>
        {split.remaining !== null && (
          <div>Remaining: <strong data-testid="split-remaining">{split.remaining} USDC</strong></div>
        )}
        {split.problem && <div style={{ color: '#b91c1c' }}>{split.problem}</div>}
      </div>
      <button
        type="submit"
        disabled={disabled}
        aria-busy={isLoading}
        style={{
          border: 'none', backgroundColor: disabled ? '#9ca3af' : '#dc2626', color: '#ffffff', borderRadius: '0.5rem',
          padding: '0.75rem 1.5rem', fontWeight: 700, fontSize: '0.9rem', cursor: disabled ? 'not-allowed' : 'pointer',
          display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
        }}
      >
        {isLoading && <Loader2 aria-hidden="true" size={16} className="animate-spin" />}
        Resolve Dispute
      </button>
    </form>
  );
}

/** The reason the guest or host gave when opening the dispute. */
export function DisputeReasonCard({
  reason,
  openedByLabel,
  openedAt,
}: {
  reason: string | null;
  openedByLabel: string | null;
  openedAt: string | null;
}) {
  return (
    <div style={{ marginTop: '1rem', padding: '0.9rem', backgroundColor: '#fff7ed', borderRadius: '0.5rem', border: '1px solid #fed7aa' }}>
      <p style={{ margin: '0 0 0.35rem', fontSize: '0.8rem', fontWeight: 700, color: '#9a3412' }}>
        Dispute reason{openedByLabel ? ` (opened by the ${openedByLabel})` : ''}
        {openedAt ? ` · ${new Date(openedAt).toLocaleString()}` : ''}
      </p>
      <p style={{ margin: 0, fontSize: '0.88rem', color: '#431407', whiteSpace: 'pre-wrap' }}>
        {reason ?? 'No reason was given.'}
      </p>
    </div>
  );
}
