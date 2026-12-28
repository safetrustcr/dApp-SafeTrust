import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/pending-actions.js', () => ({
  claimForSubmission: vi.fn(),
  getPendingActionByHash: vi.fn(),
  markConfirmed: vi.fn(),
  markFailed: vi.fn(),
}));
vi.mock('../../../services/trustlesswork.js', () => ({ updateIndexerFromTxHash: vi.fn() }));
vi.mock('../../../services/escrow-authz.js', () => ({
  assertEscrowParticipant: vi.fn(),
  EscrowAccessError: class EscrowAccessError extends Error {},
}));
vi.mock('../../../services/stellar-confirm.js', () => ({ confirmTransaction: vi.fn() }));
vi.mock('../../../services/agent-approvals.js', () => ({
  finalizeUsedApproval: vi.fn(),
  getApprovalByPendingAction: vi.fn(),
  toApprovalResponse: (row: { deposit_amount: string }) => ({ deposit: row.deposit_amount }),
}));
vi.mock('../../../services/conversation-events.js', () => ({ postAgentEvent: vi.fn() }));
vi.mock('../submitted-effects.js', () => ({ applySubmittedAction: vi.fn() }));

import { claimForSubmission, getPendingActionByHash, markConfirmed } from '../../../services/pending-actions.js';
import { confirmTransaction } from '../../../services/stellar-confirm.js';
import { finalizeUsedApproval, getApprovalByPendingAction } from '../../../services/agent-approvals.js';
import { postAgentEvent } from '../../../services/conversation-events.js';
import { applySubmittedAction } from '../submitted-effects.js';
import { recoverFromTxhashHandler } from '../recover-from-txhash.handler.js';

const TX_HASH = 'a'.repeat(64);

function pendingRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pa-1',
    engagement_id: 'eng-1',
    contract_id: 'CCONTRACT',
    action: 'agent_deposit',
    tx_hash: TX_HASH,
    unsigned_xdr: 'x',
    built_for_uid: 'uid-guest',
    signer_address: 'GUEST',
    payload: { amount: 45 },
    status: 'confirmed',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    submitted_at: null,
    confirmed_at: null,
    ...overrides,
  };
}

function approvalRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'approval-1',
    user_id: 'uid-guest',
    engagement_id: 'eng-1',
    apartment_id: 'apt-1',
    apartment: { name: 'Villa Arenal Vista' },
    deposit_amount: '45.0000000',
    status: 'approved',
    tx_hash: null,
    ...overrides,
  };
}

async function call() {
  const req = { body: { txHash: TX_HASH }, user: { uid: 'uid-guest' } } as never;
  const res: {
    statusCode?: number;
    body?: unknown;
    status: (c: number) => typeof res;
    json: (b: unknown) => typeof res;
  } = {
    status(code) {
      this.statusCode = code;
      return this;
    },
    json(body) {
      this.body = body;
      return this;
    },
  };
  const next = vi.fn();
  await recoverFromTxhashHandler(req, res as never, next);
  await new Promise((r) => setImmediate(r));
  return { res, error: next.mock.calls[0]?.[0] as { status?: number; code?: string } | undefined };
}

describe('POST /api/escrow/recover-from-txhash agent deposit finalization', () => {
  beforeEach(() => vi.clearAllMocks());

  it('retries approval finalization on the confirmed replay path and posts the event', async () => {
    vi.mocked(getPendingActionByHash).mockResolvedValue(pendingRow() as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(approvalRow() as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue({
      approval: approvalRow({ status: 'used', tx_hash: TX_HASH }),
      transitioned: true,
    } as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(finalizeUsedApproval).toHaveBeenCalledWith('approval-1', TX_HASH);
    expect(postAgentEvent).toHaveBeenCalledWith(
      'agent_deposit_approved',
      expect.objectContaining({ approvalId: 'approval-1', guestId: 'uid-guest', amount: '45.0000000' }),
    );
    // Confirmed replay does not re-apply effects.
    expect(applySubmittedAction).not.toHaveBeenCalled();
  });

  it('does not re-post the event when the approval was already used', async () => {
    vi.mocked(getPendingActionByHash).mockResolvedValue(pendingRow() as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(
      approvalRow({ status: 'used', tx_hash: TX_HASH }) as never,
    );
    vi.mocked(finalizeUsedApproval).mockResolvedValue({
      approval: approvalRow({ status: 'used', tx_hash: TX_HASH }),
      transitioned: false,
    } as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(postAgentEvent).not.toHaveBeenCalled();
  });

  it('409s instead of reporting success when finalization returns null', async () => {
    vi.mocked(getPendingActionByHash).mockResolvedValue(pendingRow() as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(
      approvalRow({ status: 'declined' }) as never,
    );
    vi.mocked(finalizeUsedApproval).mockResolvedValue(null);

    const { error } = await call();

    expect(error).toMatchObject({ status: 409, code: 'APPROVAL_NOT_FINALIZED' });
    expect(postAgentEvent).not.toHaveBeenCalled();
  });

  it('posts the event when recovery itself settles a submitted deposit', async () => {
    vi.mocked(getPendingActionByHash).mockResolvedValue(pendingRow({ status: 'submitted' }) as never);
    vi.mocked(confirmTransaction).mockResolvedValue('success' as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(approvalRow() as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue({
      approval: approvalRow({ status: 'used', tx_hash: TX_HASH }),
      transitioned: true,
    } as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(applySubmittedAction).toHaveBeenCalledTimes(1);
    expect(markConfirmed).toHaveBeenCalledWith('pa-1');
    expect(postAgentEvent).toHaveBeenCalledTimes(1);
  });

  it('keeps the immediate replay response for non-agent actions', async () => {
    vi.mocked(getPendingActionByHash).mockResolvedValue(
      pendingRow({ action: 'fund', status: 'confirmed' }) as never,
    );

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(getApprovalByPendingAction).not.toHaveBeenCalled();
  });

  it('does not post when a concurrent recovery owned the transition', async () => {
    // Both recoveries read `approved`; this one lost the conditional
    // update, so finalization reports transitioned: false and the replay
    // succeeds without a second push.
    vi.mocked(getPendingActionByHash).mockResolvedValue(pendingRow() as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(approvalRow() as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue({
      approval: approvalRow({ status: 'used', tx_hash: TX_HASH }),
      transitioned: false,
    } as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(postAgentEvent).not.toHaveBeenCalled();
  });

  it('finalizes the approval on the claim-loser confirmed response', async () => {
    // Another recovery claimed and confirmed the deposit but its approval
    // finalization failed: the claim loser must finish it, not report
    // success over a still-approved approval.
    vi.mocked(getPendingActionByHash)
      .mockResolvedValueOnce(pendingRow({ status: 'built' }) as never)
      .mockResolvedValueOnce(pendingRow({ status: 'confirmed' }) as never);
    vi.mocked(confirmTransaction).mockResolvedValue('success' as never);
    vi.mocked(claimForSubmission).mockResolvedValue(false as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(approvalRow() as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue({
      approval: approvalRow({ status: 'used', tx_hash: TX_HASH }),
      transitioned: true,
    } as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(finalizeUsedApproval).toHaveBeenCalledWith('approval-1', TX_HASH);
    expect(postAgentEvent).toHaveBeenCalledTimes(1);
    expect(applySubmittedAction).not.toHaveBeenCalled();
  });

  it('409s on the claim-loser path when finalization fails', async () => {
    vi.mocked(getPendingActionByHash)
      .mockResolvedValueOnce(pendingRow({ status: 'built' }) as never)
      .mockResolvedValueOnce(pendingRow({ status: 'confirmed' }) as never);
    vi.mocked(confirmTransaction).mockResolvedValue('success' as never);
    vi.mocked(claimForSubmission).mockResolvedValue(false as never);
    vi.mocked(getApprovalByPendingAction).mockResolvedValue(approvalRow() as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue(null);

    const { error } = await call();

    expect(error).toMatchObject({ status: 409, code: 'APPROVAL_NOT_FINALIZED' });
    expect(postAgentEvent).not.toHaveBeenCalled();
  });

  it('keeps the immediate claim-loser response while the winner is in flight', async () => {
    vi.mocked(getPendingActionByHash)
      .mockResolvedValueOnce(pendingRow({ status: 'built' }) as never)
      .mockResolvedValueOnce(pendingRow({ status: 'submitted' }) as never);
    vi.mocked(confirmTransaction).mockResolvedValue('success' as never);
    vi.mocked(claimForSubmission).mockResolvedValue(false as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(getApprovalByPendingAction).not.toHaveBeenCalled();
  });

  it('keeps the immediate claim-loser response for non-agent actions', async () => {
    vi.mocked(getPendingActionByHash)
      .mockResolvedValueOnce(pendingRow({ action: 'fund', status: 'built' }) as never)
      .mockResolvedValueOnce(pendingRow({ action: 'fund', status: 'confirmed' }) as never);
    vi.mocked(confirmTransaction).mockResolvedValue('success' as never);
    vi.mocked(claimForSubmission).mockResolvedValue(false as never);

    const { res, error } = await call();

    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(getApprovalByPendingAction).not.toHaveBeenCalled();
  });
});
