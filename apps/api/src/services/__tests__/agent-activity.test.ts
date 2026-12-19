import { describe, expect, it } from 'vitest';
import { decodeCursor, encodeCursor, sessionSpent } from '../agent-activity.js';

describe('sessionSpent', () => {
  const row = (amount: string, status: string, created_at: string) => ({ amount, status, created_at });

  it('totals non-failed payments in the latest session (2-hour gap rule)', () => {
    const rows = [
      row('0.01', 'settled', '2026-12-19T12:00:00Z'),
      row('0.10', 'settled', '2026-12-19T11:30:00Z'),
      row('0.01', 'failed', '2026-12-19T11:00:00Z'),
      // Older session: gap over 2 hours from the previous payment.
      row('0.05', 'settled', '2026-12-19T08:00:00Z'),
    ];
    expect(sessionSpent(rows)).toBe('0.1100000');
  });

  it('is zero with no payments', () => {
    expect(sessionSpent([])).toBe('0.0000000');
  });
});

describe('activity cursor', () => {
  it('round-trips and rejects junk', () => {
    const cursor = encodeCursor({ created_at: '2026-12-19T12:00:00Z', id: 'abc' });
    expect(decodeCursor(cursor)).toEqual({ createdAt: '2026-12-19T12:00:00Z', id: 'abc' });
    expect(decodeCursor('not-a-cursor')).toBeNull();
  });
});
