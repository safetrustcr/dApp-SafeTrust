import { describe, expect, it } from 'vitest';
import { mapAgentActivity, optionalString } from './adapters';

describe('agent activity adapters', () => {
  it('throws for missing required fields', () => {
    expect(() => mapAgentActivity({ amount: '0.0050000' })).toThrow(/id/i);
  });
  it('returns undefined for missing optional fields', () => {
    expect(optionalString(undefined)).toBeUndefined();
  });
});
