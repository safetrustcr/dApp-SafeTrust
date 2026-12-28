import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/agent-approvals.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getApprovalById: vi.fn(),
  transitionApproval: vi.fn(),
  expireLapsedApprovals: vi.fn().mockResolvedValue(0),
  setApprovalPendingAction: vi.fn().mockResolvedValue(true),
  finalizeUsedApproval: vi.fn(),
  listApprovalsForUser: vi.fn().mockResolvedValue([]),
}));
vi.mock('../../../services/agent-limits.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAgentLimits: vi.fn(),
  upsertAgentLimits: vi.fn(),
}));
vi.mock('../../../services/agent-activity.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAgentActivity: vi.fn(),
}));
vi.mock('../../../services/conversation-events.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  postAgentEvent: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../escrow/build-escrow-action.js', () => ({
  buildEscrowAction: vi.fn().mockResolvedValue({
    pendingActionId: 'pending-1',
    unsignedXdr: 'UNSIGNED',
    networkPassphrase: 'Test SDF Network ; September 2015',
    txHash: 'hash-1',
    engagementId: 'eng-1',
    contractId: 'C1',
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    reused: false,
  }),
}));
vi.mock('../../../services/pending-actions.js', () => ({
  expirePendingAction: vi.fn().mockResolvedValue(undefined),
  capPendingActionExpiry: vi.fn().mockResolvedValue(undefined),
  getPendingActionByHash: vi.fn(),
  claimForSubmission: vi.fn().mockResolvedValue(true),
  releaseClaim: vi.fn().mockResolvedValue(undefined),
  markConfirmed: vi.fn().mockResolvedValue(undefined),
  markFailed: vi.fn().mockResolvedValue(undefined),
  isExpired: vi.fn(() => false),
}));
vi.mock('../../../services/hotel-reservation-escrow.js', () => ({
  assertHotelEngagementPayable: vi.fn().mockResolvedValue(undefined),
  holdRoomForSubmission: vi.fn().mockResolvedValue(undefined),
}));
vi.mock('../../../services/stellar-confirm.js', () => ({
  confirmTransaction: vi.fn().mockResolvedValue('unknown'),
}));
vi.mock('../../../lib/stellar-xdr.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  transactionHash: vi.fn(() => 'hash-1'),
  isSignedBy: vi.fn(() => true),
}));
vi.mock('../../../services/trustlesswork.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  trustlessWorkRequest: vi.fn().mockResolvedValue({ status: 'SUCCESS' }),
}));
vi.mock('../../escrow/submitted-effects.js', () => ({
  applySubmittedAction: vi.fn().mockResolvedValue(undefined),
}));

import { finalizeUsedApproval, getApprovalById, setApprovalPendingAction, transitionApproval, type ApprovalRow } from '../../../services/agent-approvals.js';
import { approveApprovalHandler } from '../approve.handler.js';
import { declineApprovalHandler, listApprovalsHandler } from '../approvals.handler.js';
import { putLimitsHandler } from '../limits.handler.js';
import { getActivityHandler } from '../activity.handler.js';
import { confirmApprovalHandler } from '../confirm.handler.js';
import { expirePendingAction, getPendingActionByHash, releaseClaim } from '../../../services/pending-actions.js';
import { holdRoomForSubmission } from '../../../services/hotel-reservation-escrow.js';
import { confirmTransaction } from '../../../services/stellar-confirm.js';
import { TrustlessWorkRequestError, trustlessWorkRequest } from '../../../services/trustlesswork.js';
import { applySubmittedAction } from '../../escrow/submitted-effects.js';

const ID = '11111111-1111-4111-8111-111111111111';
const pending: ApprovalRow = {
  id: ID,
  tenant_id: 'safetrust',
  user_id: 'guest-1',
  escrow_id: 'escrow-1',
  engagement_id: 'eng-1',
  apartment_id: 'apt-1',
  agent_wallet: 'GAGENT',
  deposit_amount: '45',
  remaining_amount: '105',
  total_amount: '150',
  asset_code: 'USDC',
  status: 'pending',
  pending_action_id: null,
  tx_hash: null,
  expires_at: new Date(Date.now() + 60_000).toISOString(),
  decided_at: null,
  created_at: new Date().toISOString(),
  apartment: null,
};

type Handler = (req: unknown, res: unknown, next: (err?: unknown) => void) => void;

async function invoke(handler: Handler, req: Record<string, unknown>) {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(body: unknown) {
      this.body = body;
      return this;
    },
  };
  const error = await new Promise<unknown>((resolve) => {
    handler({ params: {}, query: {}, body: {}, ip: '127.0.0.1', ...req }, res, resolve);
    setTimeout(() => resolve(undefined), 50);
  });
  return { res, error };
}

const agentReq = { user: { uid: 'guest-1', actor: 'agent' as const, agent_wallet: 'GAGENT' }, params: { id: ID } };
const guestReq = { user: { uid: 'guest-1', actor: 'user' as const }, params: { id: ID } };

beforeEach(() => vi.clearAllMocks());

describe('agent session restrictions (#652 acceptance)', () => {
  it('403s an agent session on approve', async () => {
    const { error } = await invoke(approveApprovalHandler as Handler, agentReq);
    expect(error).toMatchObject({ status: 403 });
  });

  it('403s an agent session on decline', async () => {
    const { error } = await invoke(declineApprovalHandler as Handler, agentReq);
    expect(error).toMatchObject({ status: 403 });
  });

  it('403s an agent session on PUT /limits', async () => {
    const { error } = await invoke(putLimitsHandler as Handler, agentReq);
    expect(error).toMatchObject({ status: 403 });
  });

  it('403s an agent session on GET /activity and the approvals list', async () => {
    expect((await invoke(getActivityHandler as Handler, agentReq)).error).toMatchObject({ status: 403 });
    expect((await invoke(listApprovalsHandler as Handler, agentReq)).error).toMatchObject({ status: 403 });
  });
});

describe('guest decisions', () => {
  it('approves a pending request', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(pending);
    vi.mocked(transitionApproval).mockResolvedValue({ ...pending, status: 'approved' });
    const { res, error } = await invoke(approveApprovalHandler as Handler, guestReq);
    expect(error).toBeUndefined();
    expect(res.statusCode).toBe(200);
    expect(res.body).toMatchObject({
      unsigned_xdr: 'UNSIGNED',
      pending_action_id: 'pending-1',
      approval: { status: 'approved', deposit: '45.0000000' },
    });
  });

  it('refuses to approve another guest\'s request', async () => {
    vi.mocked(getApprovalById).mockResolvedValue({ ...pending, user_id: 'someone-else' });
    const { error } = await invoke(approveApprovalHandler as Handler, guestReq);
    expect(error).toMatchObject({ status: 403 });
  });
});

describe('guest-signed deposit confirm (#655)', () => {
  const approved = { ...pending, status: 'approved' as const, pending_action_id: 'pending-1' };
  const livePending = {
    id: 'pending-1',
    engagement_id: 'eng-1',
    contract_id: 'C1',
    action: 'agent_deposit',
    tx_hash: 'hash-1',
    unsigned_xdr: 'UNSIGNED',
    built_for_uid: 'guest-1',
    signer_address: 'GGUEST',
    payload: { amount: 45 },
    status: 'built',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    submitted_at: null,
    confirmed_at: null,
  };

  it('403s an agent session on confirm', async () => {
    const { error } = await invoke(confirmApprovalHandler as Handler, {
      ...agentReq,
      body: { signed_xdr: 'SIGNED' },
    });
    expect(error).toMatchObject({ status: 403 });
  });

  it('refuses a signed XDR whose hash does not match the pending action', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue({ ...livePending, id: 'other' } as never);
    const { error } = await invoke(confirmApprovalHandler as Handler, {
      ...guestReq,
      body: { signed_xdr: 'SIGNED' },
    });
    expect(error).toMatchObject({ status: 400, code: 'HASH_MISMATCH' });
  });

  it('submits the guest-signed deposit and marks the approval used', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue(livePending as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue({ approval: { ...approved, status: 'used', tx_hash: 'hash-1' }, transitioned: true } as never);
    const { res, error } = await invoke(confirmApprovalHandler as Handler, {
      ...guestReq,
      body: { signed_xdr: 'SIGNED' },
    });
    expect(error).toBeUndefined();
    expect(res.body).toMatchObject({ status: 'used', tx_hash: 'hash-1' });
  });
});

describe('review-fix regressions', () => {
  const approved = { ...pending, status: 'approved' as const, pending_action_id: 'pending-1' };
  const livePending = {
    id: 'pending-1',
    engagement_id: 'eng-1',
    contract_id: 'C1',
    action: 'agent_deposit',
    tx_hash: 'hash-1',
    unsigned_xdr: 'UNSIGNED',
    built_for_uid: 'guest-1',
    signer_address: 'GGUEST',
    payload: { amount: 45 },
    status: 'built',
    created_at: new Date().toISOString(),
    expires_at: new Date(Date.now() + 60_000).toISOString(),
    submitted_at: null,
    confirmed_at: null,
  };
  const confirmReq = { ...guestReq, body: { signed_xdr: 'SIGNED' } };

  it('refuses approve when the approval expired during the build', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(pending);
    vi.mocked(transitionApproval).mockResolvedValue({ ...pending, status: 'approved' });
    vi.mocked(setApprovalPendingAction).mockResolvedValue(false);
    const { error } = await invoke(approveApprovalHandler as Handler, guestReq);
    expect(error).toMatchObject({ status: 409, code: 'APPROVAL_EXPIRED' });
    expect(expirePendingAction).toHaveBeenCalledWith('pending-1');
  });

  it('checks the hotel hold before claiming the deposit', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue(livePending as never);
    vi.mocked(finalizeUsedApproval).mockResolvedValue({ approval: { ...approved, status: 'used', tx_hash: 'hash-1' }, transitioned: true } as never);
    const { error } = await invoke(confirmApprovalHandler as Handler, confirmReq);
    expect(error).toBeUndefined();
    expect(holdRoomForSubmission).toHaveBeenCalledWith('eng-1');
  });

  it('returns ACTION_IN_FLIGHT for an active claim instead of marking used', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue({ ...livePending, status: 'submitted' } as never);
    vi.mocked(confirmTransaction).mockResolvedValue('unknown');
    const { error } = await invoke(confirmApprovalHandler as Handler, confirmReq);
    expect(error).toMatchObject({ status: 409, code: 'ACTION_IN_FLIGHT' });
    expect(finalizeUsedApproval).not.toHaveBeenCalled();
  });

  it('settles a ledger-confirmed claim on confirm retry', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue({ ...livePending, status: 'submitted' } as never);
    vi.mocked(confirmTransaction).mockResolvedValue('success');
    vi.mocked(finalizeUsedApproval).mockResolvedValue({ approval: { ...approved, status: 'used', tx_hash: 'hash-1' }, transitioned: true } as never);
    const { res, error } = await invoke(confirmApprovalHandler as Handler, confirmReq);
    expect(error).toBeUndefined();
    expect(res.body).toMatchObject({ status: 'used', replay: true });
    expect(applySubmittedAction).toHaveBeenCalled();
  });

  it('keeps the claim when effects fail after Trustless Work accepted', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue(livePending as never);
    vi.mocked(applySubmittedAction).mockRejectedValueOnce(new Error('db down'));
    const { error } = await invoke(confirmApprovalHandler as Handler, confirmReq);
    expect(error).toMatchObject({ status: 502, code: 'ESCROW_SYNC_FAILED' });
    expect(releaseClaim).not.toHaveBeenCalled();
    expect(finalizeUsedApproval).not.toHaveBeenCalled();
  });

  it('releases the claim when Trustless Work definitively rejects the submission', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue(livePending as never);
    // Upstream 4xx rejection, mapped to 422 by trustlessWorkRequest.
    vi.mocked(trustlessWorkRequest).mockRejectedValueOnce(
      new TrustlessWorkRequestError('rejected', 422, ['rejected'], {}),
    );
    const { error } = await invoke(confirmApprovalHandler as Handler, confirmReq);
    expect(error).toMatchObject({ status: 502, code: 'TRUSTLESS_WORK_SUBMIT_FAILED' });
    expect(releaseClaim).toHaveBeenCalledWith('pending-1');
  });

  it('keeps the claim when the Trustless Work outcome is unknown', async () => {
    vi.mocked(getApprovalById).mockResolvedValue(approved);
    vi.mocked(getPendingActionByHash).mockResolvedValue(livePending as never);
    // Timeout after possible broadcast: the deposit may have landed, so the
    // claim stays `submitted` for ledger reconciliation on retry.
    vi.mocked(trustlessWorkRequest).mockRejectedValueOnce(
      new TrustlessWorkRequestError('timed out', 504, ['timed out']),
    );
    const { error } = await invoke(confirmApprovalHandler as Handler, confirmReq);
    expect(error).toMatchObject({ status: 502, code: 'TRUSTLESS_WORK_SUBMIT_FAILED' });
    expect(releaseClaim).not.toHaveBeenCalled();
    expect(finalizeUsedApproval).not.toHaveBeenCalled();
  });
});
