'use client';

import { useState, type CSSProperties } from 'react';
import { Loader2 } from 'lucide-react';
import { composeDisputeReason, DISPUTE_REASONS, MAX_DISPUTE_DESCRIPTION } from '@/lib/dispute-split';

const box: CSSProperties = { marginTop: '1.5rem', padding: '1rem', backgroundColor: '#f9fafb', borderRadius: '0.5rem', border: '1px solid #e5e7eb' };
const field: CSSProperties = { width: '100%', marginTop: '0.3rem', padding: '0.6rem 0.75rem', border: '1px solid #d1d5db', borderRadius: '0.5rem', fontSize: '0.9rem', backgroundColor: '#ffffff', boxSizing: 'border-box' };
const label: CSSProperties = { display: 'block', fontSize: '0.82rem', color: '#374151', fontWeight: 600 };
const primary = (disabled: boolean): CSSProperties => ({
  border: 'none', backgroundColor: disabled ? '#9ca3af' : '#dc2626', color: '#ffffff', borderRadius: '0.5rem',
  padding: '0.75rem 1.5rem', fontWeight: 700, fontSize: '0.9rem', cursor: disabled ? 'not-allowed' : 'pointer',
  display: 'inline-flex', alignItems: 'center', gap: '0.5rem',
});
const secondary: CSSProperties = { border: '1px solid #d1d5db', backgroundColor: '#ffffff', color: '#374151', borderRadius: '0.5rem', padding: '0.75rem 1.25rem', fontWeight: 600, fontSize: '0.9rem', cursor: 'pointer' };

/**
 * Lets the guest or the host open a dispute. Trustless Work only records that a
 * dispute was opened, so the reason and description are sent to apps/api,
 * which stores them with the action and posts them in the escrow conversation.
 */
export function OpenDisputePanel({
  isLoading,
  onSubmit,
}: {
  isLoading: boolean;
  onSubmit: (reason: string) => void;
}) {
  const [reason, setReason] = useState('');
  const [otherReason, setOtherReason] = useState('');
  const [description, setDescription] = useState('');
  const [confirming, setConfirming] = useState(false);

  const composed = composeDisputeReason(reason, otherReason, description);

  if (confirming && composed) {
    return (
      <div style={box} role="group" aria-labelledby="dispute-confirm-title">
        <h3 id="dispute-confirm-title" style={{ margin: '0 0 0.5rem', fontSize: '0.95rem' }}>Open this dispute?</h3>
        <p style={{ margin: '0 0 0.5rem', fontSize: '0.88rem', color: '#374151' }}>
          The deposit stays locked in the escrow until the platform resolves the dispute. Neither side can
          release it in the meantime, and the dispute can&apos;t be withdrawn.
        </p>
        <p style={{ margin: '0 0 0.9rem', fontSize: '0.85rem', color: '#4b5563', whiteSpace: 'pre-wrap' }}>
          <strong>Reason:</strong> {composed}
        </p>
        <div style={{ display: 'flex', gap: '0.6rem', flexWrap: 'wrap' }}>
          <button type="button" style={primary(isLoading)} disabled={isLoading} aria-busy={isLoading} onClick={() => onSubmit(composed)}>
            {isLoading && <Loader2 aria-hidden="true" size={16} className="animate-spin" />}
            Confirm and open dispute
          </button>
          <button type="button" style={secondary} disabled={isLoading} onClick={() => setConfirming(false)}>
            Back
          </button>
        </div>
      </div>
    );
  }

  return (
    <form
      style={box}
      aria-label="Open a dispute"
      onSubmit={(event) => {
        event.preventDefault();
        if (composed) setConfirming(true);
      }}
    >
      <p style={{ margin: '0 0 0.75rem', fontSize: '0.9rem', color: '#374151' }}>
        Something went wrong with this stay? Open a dispute and the platform will review it and decide how the deposit is split.
      </p>
      <div style={{ display: 'grid', gap: '0.75rem', marginBottom: '0.9rem' }}>
        <label style={label}>
          Reason
          <select required value={reason} onChange={(event) => setReason(event.target.value)} style={field}>
            <option value="">Choose a reason</option>
            {DISPUTE_REASONS.map((option) => (
              <option key={option} value={option}>{option}</option>
            ))}
          </select>
        </label>
        {reason === 'Other' && (
          <label style={label}>
            Your reason
            <input required maxLength={120} value={otherReason} onChange={(event) => setOtherReason(event.target.value)} style={field} />
          </label>
        )}
        <label style={label}>
          Description
          <textarea
            maxLength={MAX_DISPUTE_DESCRIPTION}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="What happened? The platform reads this before deciding."
            style={{ ...field, minHeight: '5rem', resize: 'vertical' }}
          />
        </label>
        <span aria-live="polite" style={{ justifySelf: 'end', fontSize: '0.78rem', color: '#6b7280' }}>
          {description.length} of {MAX_DISPUTE_DESCRIPTION} characters
        </span>
      </div>
      <button type="submit" style={primary(!composed || isLoading)} disabled={!composed || isLoading}>
        Open Dispute
      </button>
    </form>
  );
}
