/**
 * Optional statement attached to a dispute or to its resolution: why the
 * party disputed (or how the resolver decided) and links to the evidence.
 *
 * The Trustless Work contract only records that a dispute was opened and how
 * the funds were split. This keeps the reason next to the action, as a
 * canonical record with a SHA-256 hash, so both sides can later check it was
 * not changed. Nothing is required: without a reason or evidence the request
 * behaves exactly as before.
 */
import { createHash } from 'node:crypto';
import { ApiError } from '../http/api-error.js';

export const DISPUTE_RECORD_VERSION = 'safetrust-dispute-record-v1';
export const MAX_REASON_LENGTH = 2000;
export const MAX_EVIDENCE_ITEMS = 10;

const SHA256_HEX = /^[0-9a-f]{64}$/;

export type EvidenceItem = { uri: string; sha256?: string };
export type DisputeStatement = { reason?: string; evidence?: EvidenceItem[] };

function parseEvidence(value: unknown): EvidenceItem[] | undefined {
  if (value === undefined || value === null) return undefined;
  if (!Array.isArray(value) || value.length > MAX_EVIDENCE_ITEMS) {
    throw new ApiError(400, 'INVALID_EVIDENCE', `evidence must be a list of at most ${MAX_EVIDENCE_ITEMS} items.`);
  }
  return value.map((item) => {
    const uri = (item as EvidenceItem)?.uri;
    const sha256 = (item as EvidenceItem)?.sha256;
    let parsed: URL;
    try {
      parsed = new URL(String(uri));
    } catch {
      throw new ApiError(400, 'INVALID_EVIDENCE', 'Each evidence item needs an https or ipfs uri.');
    }
    if (typeof uri !== 'string' || uri.length > 2048 || !['https:', 'ipfs:'].includes(parsed.protocol)) {
      throw new ApiError(400, 'INVALID_EVIDENCE', 'Each evidence item needs an https or ipfs uri.');
    }
    if (sha256 !== undefined && (typeof sha256 !== 'string' || !SHA256_HEX.test(sha256))) {
      throw new ApiError(400, 'INVALID_EVIDENCE', 'evidence sha256 must be 64 lowercase hex characters.');
    }
    return sha256 === undefined ? { uri } : { uri, sha256 };
  });
}

/** Reads the optional `reason` and `evidence` fields. Returns undefined when neither is present. */
export function parseDisputeStatement(body: unknown): DisputeStatement | undefined {
  const raw = (body ?? {}) as { reason?: unknown; evidence?: unknown };
  let reason: string | undefined;
  if (raw.reason !== undefined && raw.reason !== null) {
    if (typeof raw.reason !== 'string' || raw.reason.trim() === '' || raw.reason.length > MAX_REASON_LENGTH) {
      throw new ApiError(400, 'INVALID_REASON', `reason must be a non-empty string of at most ${MAX_REASON_LENGTH} characters.`);
    }
    reason = raw.reason.trim();
  }
  const evidence = parseEvidence(raw.evidence);
  if (reason === undefined && (evidence === undefined || evidence.length === 0)) return undefined;
  return { ...(reason !== undefined && { reason }), ...(evidence?.length && { evidence }) };
}

/** JSON with object keys sorted at every level, so the same record always hashes the same. */
export function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (value !== null && typeof value === 'object') {
    const entries = Object.keys(value as Record<string, unknown>)
      .filter((k) => (value as Record<string, unknown>)[k] !== undefined)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonicalJson((value as Record<string, unknown>)[k])}`);
    return `{${entries.join(',')}}`;
  }
  return JSON.stringify(value);
}

export function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export type DisputeRecord = {
  version: typeof DISPUTE_RECORD_VERSION;
  kind: 'dispute' | 'resolution';
  engagementId: string;
  contractId: string | null;
  signer: string;
  statement: DisputeStatement;
  distributions?: Array<{ address: string; amount: number }>;
};

/** The record stored with the pending action, and its hash. */
export function buildDisputeRecord(record: Omit<DisputeRecord, 'version'>): { record: DisputeRecord; recordHash: string } {
  const full: DisputeRecord = { version: DISPUTE_RECORD_VERSION, ...record };
  return { record: full, recordHash: sha256Hex(canonicalJson(full)) };
}
