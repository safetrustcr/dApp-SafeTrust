import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../../services/agent-approvals.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getApprovalById: vi.fn(),
  transitionApproval: vi.fn(),
  expireLapsedApprovals: vi.fn().mockResolvedValue(0),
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

import { getApprovalById, transitionApproval, type ApprovalRow } from '../../../services/agent-approvals.js';
import { approveApprovalHandler } from '../approve.handler.js';
import { declineApprovalHandler, listApprovalsHandler } from '../approvals.handler.js';
import { putLimitsHandler } from '../limits.handler.js';
import { getActivityHandler } from '../activity.handler.js';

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
    expect(res.body).toMatchObject({ status: 'approved', deposit: '45.0000000' });
  });

  it('refuses to approve another guest\'s request', async () => {
    vi.mocked(getApprovalById).mockResolvedValue({ ...pending, user_id: 'someone-else' });
    const { error } = await invoke(approveApprovalHandler as Handler, guestReq);
    expect(error).toMatchObject({ status: 403 });
  });
});
