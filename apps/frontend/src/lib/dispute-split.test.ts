import { describe, expect, it } from 'vitest';
import { checkDisputeSplit, composeDisputeReason } from './dispute-split';
import { fromStroops, toStroops } from './stroops';

describe('checkDisputeSplit', () => {
  it('accepts a split that equals the balance exactly', () => {
    const split = checkDisputeSplit('60', '40', 100);
    expect(split).toMatchObject({ valid: true, total: '100', remaining: '0', problem: null });
    expect(split.distributions).toEqual([
      { role: 'approver', amount: 60 },
      { role: 'serviceProvider', amount: 40 },
    ]);
  });

  it('adds 0.1 + 0.2 to exactly 0.3 (a float comparison would fail)', () => {
    expect(0.1 + 0.2 === 0.3).toBe(false);
    expect(checkDisputeSplit('0.1', '0.2', 0.3).valid).toBe(true);
  });

  it.each([
    ['1.0000001', '0.9999999', 2, true],
    ['50', '49.9999999', 99.9999999, true],
    ['50', '50', 99.9999999, false],
    ['33.3333333', '33.3333333', 66.6666667, false],
    ['33.3333334', '33.3333333', 66.6666667, true],
  ])('7-decimal split %s + %s of %s → valid %s', (guest, host, balance, valid) => {
    expect(checkDisputeSplit(guest, host, balance).valid).toBe(valid);
  });

  it('reports what is left to allocate or how much it is over, to the stroop', () => {
    expect(checkDisputeSplit('60', '39.9999999', 100)).toMatchObject({ valid: false, remaining: '0.0000001', problem: 'Allocate 0.0000001 USDC more.' });
    expect(checkDisputeSplit('60', '40.0000001', 100)).toMatchObject({ valid: false, remaining: '-0.0000001', problem: 'The split is 0.0000001 USDC over the balance.' });
  });

  it('rejects more than 7 decimals, negatives and text', () => {
    for (const bad of ['1.00000001', '-1', 'abc', '1e2']) {
      expect(checkDisputeSplit(bad, '0', 1)).toMatchObject({ valid: false, total: '—' });
    }
  });

  it('allows giving everything to one side and leaves the zero share out', () => {
    const split = checkDisputeSplit('', '100', 100);
    expect(split.valid).toBe(true);
    expect(split.distributions).toEqual([{ role: 'serviceProvider', amount: 100 }]);
  });

  it('is never valid without a balance, or with an empty escrow', () => {
    expect(checkDisputeSplit('1', '1', null).valid).toBe(false);
    expect(checkDisputeSplit('0', '0', 0)).toMatchObject({ valid: false, problem: 'The escrow holds no funds to split.' });
  });
});

describe('stroops', () => {
  it('round-trips 7-decimal amounts', () => {
    expect(fromStroops(toStroops('12.5')!)).toBe('12.5');
    expect(fromStroops(toStroops(0.0000001)!)).toBe('0.0000001');
    expect(toStroops(0.00000001)).toBeNull();
  });
});

describe('composeDisputeReason', () => {
  it('joins the chosen reason and the description', () => {
    expect(composeDisputeReason('Stay cancelled', '', ' Host cancelled the day before ')).toBe('Stay cancelled: Host cancelled the day before');
    expect(composeDisputeReason('Stay cancelled', '', '')).toBe('Stay cancelled');
  });

  it('uses the typed text for "Other", and needs one', () => {
    expect(composeDisputeReason('Other', 'Noise', '')).toBe('Noise');
    expect(composeDisputeReason('Other', '  ', 'details')).toBeNull();
    expect(composeDisputeReason('', '', 'details')).toBeNull();
  });
});
