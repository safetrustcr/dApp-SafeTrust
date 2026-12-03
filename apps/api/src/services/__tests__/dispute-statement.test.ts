import { describe, expect, it } from 'vitest';
import { ApiError } from '../../http/api-error.js';
import {
  buildDisputeRecord,
  canonicalJson,
  DISPUTE_RECORD_VERSION,
  MAX_EVIDENCE_ITEMS,
  parseDisputeStatement,
  sha256Hex,
} from '../dispute-statement.js';

const HASH = 'a'.repeat(64);

describe('parseDisputeStatement', () => {
  it('returns undefined when there is no reason and no evidence', () => {
    expect(parseDisputeStatement({ engagementId: 'e1' })).toBeUndefined();
    expect(parseDisputeStatement({ evidence: [] })).toBeUndefined();
    expect(parseDisputeStatement(undefined)).toBeUndefined();
  });

  it('trims the reason and keeps evidence uri and sha256', () => {
    expect(
      parseDisputeStatement({ reason: '  Room was not as listed  ', evidence: [{ uri: 'https://x.test/a.jpg', sha256: HASH }, { uri: 'ipfs://QmX' }] }),
    ).toEqual({ reason: 'Room was not as listed', evidence: [{ uri: 'https://x.test/a.jpg', sha256: HASH }, { uri: 'ipfs://QmX' }] });
  });

  it.each([
    [{ reason: '' }, 'INVALID_REASON'],
    [{ reason: 'x'.repeat(2001) }, 'INVALID_REASON'],
    [{ reason: 42 }, 'INVALID_REASON'],
    [{ evidence: 'nope' }, 'INVALID_EVIDENCE'],
    [{ evidence: [{ uri: 'http://plain.test' }] }, 'INVALID_EVIDENCE'],
    [{ evidence: [{ uri: 'javascript:alert(1)' }] }, 'INVALID_EVIDENCE'],
    [{ evidence: [{ uri: 'https://x.test', sha256: 'ABC' }] }, 'INVALID_EVIDENCE'],
    [{ evidence: Array.from({ length: MAX_EVIDENCE_ITEMS + 1 }, () => ({ uri: 'https://x.test' })) }, 'INVALID_EVIDENCE'],
  ])('rejects %j with %s', (body, code) => {
    expect(() => parseDisputeStatement(body)).toThrow(ApiError);
    try {
      parseDisputeStatement(body);
    } catch (err) {
      expect(err).toMatchObject({ status: 400, code });
    }
  });
});

describe('buildDisputeRecord', () => {
  it('hashes the canonical record, independent of key order', () => {
    const a = buildDisputeRecord({ kind: 'dispute', engagementId: 'e1', contractId: 'C1', signer: 'G1', statement: { reason: 'r' } });
    expect(a.record.version).toBe(DISPUTE_RECORD_VERSION);
    expect(a.recordHash).toBe(sha256Hex(canonicalJson(a.record)));
    expect(canonicalJson({ b: 1, a: { d: 2, c: 3 } })).toBe('{"a":{"c":3,"d":2},"b":1}');
  });

  it('changes the hash when the statement changes', () => {
    const base = { kind: 'dispute' as const, engagementId: 'e1', contractId: 'C1', signer: 'G1' };
    const one = buildDisputeRecord({ ...base, statement: { reason: 'r1' } });
    const two = buildDisputeRecord({ ...base, statement: { reason: 'r2' } });
    expect(one.recordHash).not.toBe(two.recordHash);
  });
});
