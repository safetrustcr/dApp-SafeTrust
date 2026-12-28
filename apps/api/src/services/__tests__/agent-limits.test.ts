import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn(), isUniqueViolation: vi.fn(() => false) }));

import { hasuraRequest } from '../hasura.js';
import {
  assertAgentPriceWithinLimit,
  assertDepositWithinLimit,
  getAgentLimits,
  validateLimitsInput,
} from '../agent-limits.js';
import { formatAmount, toStroops } from '../agent-money.js';

const requestMock = vi.mocked(hasuraRequest);

beforeEach(() => vi.clearAllMocks());

describe('agent money', () => {
  it('formats decimal strings with exactly 7 decimals', () => {
    expect(formatAmount('0.1')).toBe('0.1000000');
    expect(formatAmount(45)).toBe('45.0000000');
    expect(toStroops('0.005')).toBe(50_000n);
  });
});

describe('validateLimitsInput', () => {
  it('accepts valid decimal strings', () => {
    expect(
      validateLimitsInput({ max_per_call: '0.005', session_budget: '0.15', max_deposit: '200' }),
    ).toEqual({ max_per_call: '0.0050000', session_budget: '0.1500000', max_deposit: '200.0000000' });
  });

  it('rejects zero, junk and too many decimals, naming the field', () => {
    for (const bad of ['0', '-1', 'abc', '0.12345678', 0.1, undefined]) {
      expect(() =>
        validateLimitsInput({ max_per_call: bad, session_budget: '0.15', max_deposit: '200' }),
      ).toThrow(/max_per_call/);
    }
  });

  it('rejects limits too large for JSON-number numeric reads to preserve', () => {
    expect(() =>
      validateLimitsInput({ max_per_call: '0.005', session_budget: '0.15', max_deposit: '1073741824.0000001' }),
    ).toThrow(/max_deposit/);
    // The cap boundary itself round-trips exactly through a JSON number.
    expect(formatAmount(Number('99999999.9999999'))).toBe('99999999.9999999');
    expect(
      validateLimitsInput({ max_per_call: '0.005', session_budget: '0.15', max_deposit: '100000000' }).max_deposit,
    ).toBe('100000000.0000000');
  });

  it('rejects max_per_call above session_budget', () => {
    expect(() =>
      validateLimitsInput({ max_per_call: '0.20', session_budget: '0.15', max_deposit: '200' }),
    ).toThrow(/max_per_call/);
  });
});

describe('getAgentLimits', () => {
  it('returns defaults when the user has no row', async () => {
    requestMock.mockResolvedValueOnce({ agent_spending_limits: [] });
    await expect(getAgentLimits('guest-1')).resolves.toEqual({
      max_per_call: '0.1000000',
      session_budget: '0.1500000',
      max_deposit: '200.0000000',
      currency: 'USDC',
      updated_at: null,
    });
  });
});

describe('limit enforcement', () => {
  it('refuses a price above max_per_call before any challenge', async () => {
    requestMock.mockResolvedValueOnce({
      agent_spending_limits: [
        { max_per_call: '0.005', session_budget: '0.15', max_deposit: '200', asset_code: 'USDC', updated_at: 'x' },
      ],
    });
    await expect(assertAgentPriceWithinLimit('guest-1', '0.01')).rejects.toMatchObject({ status: 403 });
  });

  it('allows a price at max_per_call', async () => {
    requestMock.mockResolvedValueOnce({
      agent_spending_limits: [
        { max_per_call: '0.005', session_budget: '0.15', max_deposit: '200', asset_code: 'USDC', updated_at: 'x' },
      ],
    });
    await expect(assertAgentPriceWithinLimit('guest-1', '0.005')).resolves.toBeUndefined();
  });

  it('refuses a deposit above max_deposit', async () => {
    requestMock.mockResolvedValueOnce({ agent_spending_limits: [] });
    await expect(assertDepositWithinLimit('guest-1', '250')).rejects.toMatchObject({ status: 403 });
  });
});
