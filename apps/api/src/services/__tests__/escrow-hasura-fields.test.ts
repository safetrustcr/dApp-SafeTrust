/**
 * Regression guard for the Hasura GraphQL names the escrow services rely on.
 *
 * The mirror table is public.trustless_work_escrows in Postgres, but the
 * checked-in Hasura metadata exposes it as `trustlessWorkEscrows` (custom_name),
 * so `trustless_work_escrows`, `update_trustless_work_escrows` and a nested
 * `trustless_work_escrows` selection under `escrows` are all invalid fields.
 * They made every post-submit update fail while the on-chain transaction had
 * already succeeded.
 */
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Mock } from 'vitest';

vi.mock('../hasura.js', () => ({ hasuraRequest: vi.fn() }));
vi.mock('../stellar-confirm.js', () => ({ confirmTransaction: vi.fn() }));
vi.mock('../conversation-events.js', () => ({
  prepareEscrowLifecycleMessage: vi.fn().mockResolvedValue(null),
  lifecycleMessageInput: vi.fn(),
  messageMutationFields: vi.fn(),
  messageMutationVariable: vi.fn(),
  ensureEscrowConversation: vi.fn(),
  notifyEscrowLifecycleParticipants: vi.fn(),
}));

import { hasuraRequest } from '../hasura.js';
import {
  dbApproveMilestone,
  dbDisputeEscrow,
  dbFundEscrow,
  dbReleaseFunds,
  dbResolveDispute,
} from '../escrow-db.js';
import { syncEscrows } from '../escrow-reconcile.js';

const requestMock = hasuraRequest as unknown as Mock;

const METADATA_TABLES =
  '../../../../../infra/backend/metadata/tenants/safetrust/databases/tables';

/** Legacy root field / mutation / nested relationship that Hasura rejects. */
const LEGACY_REFERENCE = /(?:insert|update|delete)_trustless_work_escrows|\btrustless_work_escrows\s*[({]/;

type Call = { query: string; variables: Record<string, unknown> };

const calls: Call[] = [];

function respond(query: string): unknown {
  if (query.includes('PendingEscrowTransactions')) return { escrow_transactions: [] };
  if (query.includes('GetEscrowId') || query.includes('GetEscrowByContractId')) {
    return { trustlessWorkEscrows: [{ id: 'tw-1' }] };
  }
  if (query.includes('GetMilestoneStatus')) return { escrowMilestones: [{ status: 'completed' }] };
  if (query.includes('CountApprovedMilestones')) {
    return { escrowMilestones_aggregate: { aggregate: { count: 1 } } };
  }
  if (query.includes('EscrowStatus')) {
    return { escrows: [{ status: 'created' }], trustlessWorkEscrows: [] };
  }
  if (query.includes('ReconcileEscrows')) {
    return {
      escrows: [
        { id: 'e-1', contract_id: 'C1', engagement_id: 'eng-1', status: 'created', amount: 10 },
        { id: 'e-2', contract_id: 'C2', engagement_id: 'eng-2', status: 'created', amount: 20 },
        { id: 'e-3', contract_id: null, engagement_id: 'eng-3', status: 'created', amount: 0 },
      ],
    };
  }
  if (query.includes('ReconcileEscrowMirror')) {
    return { trustlessWorkEscrows: [{ contractId: 'C1', status: 'funded' }] };
  }
  if (query.includes('ApplyEscrowTransition')) return { insert_messages_one: null };
  return {
    update_escrowMilestones: { affected_rows: 1, returning: [{ id: 'm-1' }] },
    update_trustlessWorkEscrows: { affected_rows: 1, returning: [{ id: 'tw-1' }] },
    update_escrows: { affected_rows: 1, returning: [{ id: 'e-1' }] },
    insert_escrow_transactions_one: { id: 'tx-1' },
  };
}

describe('escrow Hasura root fields', () => {
  beforeEach(() => {
    calls.length = 0;
    requestMock.mockReset();
    requestMock.mockImplementation(async (query: string, variables: Record<string, unknown> = {}) => {
      calls.push({ query, variables });
      return respond(query);
    });
  });

  it('updates the mirror table with update_trustlessWorkEscrows for every lifecycle action', async () => {
    await dbFundEscrow('C1', 10);
    await dbApproveMilestone('C1', 'check_in', 'GOWNER');
    await dbReleaseFunds('C1', 'GRELEASER');
    await dbDisputeEscrow('C1');
    await dbResolveDispute('C1');

    const mutations = calls
      .map((call) => call.query)
      .filter((query) => query.trimStart().startsWith('mutation'));

    expect(mutations).toHaveLength(5);
    for (const document of mutations) {
      expect(document).toContain('update_trustlessWorkEscrows');
      expect(document).not.toMatch(LEGACY_REFERENCE);
    }
  });

  it('reads the reconciliation snapshot from the root field and joins it on contractId', async () => {
    await expect(syncEscrows()).resolves.toMatchObject({ corrected: 1, errors: 0 });

    const snapshot = calls.find((call) => call.query.includes('ReconcileEscrows'))!;
    expect(snapshot.query).not.toMatch(LEGACY_REFERENCE);

    const mirror = calls.find((call) => call.query.includes('ReconcileEscrowMirror'))!;
    expect(mirror.query).toContain('trustlessWorkEscrows(where: { contractId: { _in: $contractIds } })');
    expect(mirror.variables).toEqual({ contractIds: ['C1', 'C2'] });
    expect(mirror.query).not.toMatch(LEGACY_REFERENCE);

    const transition = calls.find((call) => call.query.includes('ApplyEscrowTransition'))!;
    expect(transition.query).toContain('update_trustlessWorkEscrows');
    expect(transition.query).not.toMatch(LEGACY_REFERENCE);
    // Only the escrow whose contract has a mirror row moves forward.
    expect(transition.variables).toMatchObject({ contractId: 'C1', status: 'funded' });
  });

  it('matches the checked-in Hasura metadata', () => {
    const mirrorMetadata = readFileSync(
      new URL(`${METADATA_TABLES}/public_trustless_work_escrows.yaml`, import.meta.url),
      'utf8',
    );
    expect(mirrorMetadata).toMatch(/custom_name:\s*trustlessWorkEscrows/);
    expect(mirrorMetadata).toMatch(/contract_id:\s*\n\s*custom_name:\s*contractId/);

    const escrowsMetadata = readFileSync(
      new URL(`${METADATA_TABLES}/public_escrows.yaml`, import.meta.url),
      'utf8',
    );
    // `escrows` has no relationship to the mirror table, so no query may nest
    // trustless_work_escrows under it; the reconciler joins on contract_id.
    expect(escrowsMetadata).not.toContain('trustless_work_escrows');
  });
});
