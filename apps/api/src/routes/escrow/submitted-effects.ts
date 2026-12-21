/**
 * Effects that run after Trustless Work accepted a signed transaction.
 *
 * ⚠️ ADAPTER — reconcile with your current send-transaction.handler.ts before merging.
 * Move the existing post-submit block (dbInitializeEscrow / dbFundEscrow /
 * transition calls / syncEscrow …) into the switch below, and replace every
 * `req.body.X` with the server-derived value from `pending` / `pending.payload`.
 * The browser no longer sends action, amount, approver, releaseSigner or status.
 *
 * If your reconciliation (escrow-reconcile.ts + stellar-confirm.ts) already moves
 * status forward only after ledger confirmation, call it here instead of writing
 * status directly.
 */
import { ConcurrentTransitionError } from '../../domain/escrow-state.js';
import { hasuraRequest } from '../../services/hasura.js';
import { confirmPaidReservation, syncHotelEscrowTransaction } from '../../services/hotel-reservation-escrow.js';
import type { PendingAction } from '../../services/pending-actions.js';
import { setPendingContractId } from '../../services/pending-actions.js';
import {
  dbApproveMilestone,
  dbDisputeEscrow,
  dbFundEscrow,
  dbInitializeEscrow,
  dbMarkMilestoneCompleted,
  dbReleaseFunds,
  dbResolveDispute,
} from '../../services/escrow-db.js';

/** The reason stored with a dispute action (dispute.handler), if the party gave one. */
function disputeReason(payload: Record<string, unknown>): string | null {
  const record = payload.disputeRecord as { statement?: { reason?: unknown } } | undefined;
  const reason = record?.statement?.reason;
  return typeof reason === 'string' && reason.trim() ? reason : null;
}

export type SubmitContext = {
  txHash: string;
  contractId: string | null;
  twResult: unknown;
};

export async function applySubmittedAction(pending: PendingAction, ctx: SubmitContext): Promise<void> {
  const p = pending.payload as Record<string, unknown>;
  const contractId = ctx.contractId;

  if (contractId && pending.contract_id !== contractId) {
    await setPendingContractId(pending.id, contractId);
  }
  if (!contractId) return; // initialize without a contract id yet: reconciliation picks it up

  switch (pending.action) {
    case 'initialize':
      await dbInitializeEscrow({
        contractId,
        engagementId: pending.engagement_id,
        apartmentId: typeof p.apartmentId === 'string' ? p.apartmentId : undefined,
        tenantId: typeof p.tenantId === 'string' ? p.tenantId : 'safetrust',
        booking: p.booking as import('../../services/hotel-reservation-escrow.js').HotelReservation | undefined,
        senderAddress: pending.signer_address,
        receiverAddress: String(p.receiverAddress),
        releaser: String(p.releaser),
        amount: Number(p.amount),
      });
      break;
    case 'fund':
    case 'agent_deposit':
      await fundEscrowIdempotently(contractId, Number(p.amount), pending.engagement_id, ctx.txHash);
      // Mark hotel reservation as confirmed when escrow is funded
      await confirmPaidReservation(pending.engagement_id);
      break;
    case 'mark_milestone_completed':
      await dbMarkMilestoneCompleted(contractId, String(p.milestoneId), pending.engagement_id, ctx.txHash);
      break;
    case 'approve_milestone':
      await dbApproveMilestone(contractId, String(p.milestoneId), String(p.approver), pending.engagement_id, ctx.txHash);
      break;
    case 'release_funds':
      await dbReleaseFunds(contractId, String(p.releaseSigner), pending.engagement_id, ctx.txHash);
      break;
    case 'dispute':
      await dbDisputeEscrow(contractId, pending.engagement_id, ctx.txHash, disputeReason(p));
      break;
    case 'resolve_dispute':
      await dbResolveDispute(contractId, pending.engagement_id, ctx.txHash);
      break;
  }
  if (pending.engagement_id.startsWith('hotel:')) {
    const status = { initialize: 'created', fund: 'funded', agent_deposit: 'funded', mark_milestone_completed: 'funded', approve_milestone: 'milestone_approved', release_funds: 'completed', dispute: 'disputed', resolve_dispute: 'resolved' }[pending.action];
    await syncHotelEscrowTransaction(pending.engagement_id.slice('hotel:'.length), contractId, pending.signer_address, status);
  }
}

/**
 * Funds the escrow unless a previous attempt already did. Recovery retries
 * (confirm retry, recover-from-txhash) re-run the submitted effects after a
 * partial failure — e.g. funding committed but the hotel confirmation did
 * not — and must complete the remaining effects instead of failing on the
 * already-applied created → funded transition.
 */
async function fundEscrowIdempotently(
  contractId: string,
  amount: number,
  engagementId: string,
  txHash: string,
): Promise<void> {
  if (await escrowAlreadyFunded(contractId)) return;
  try {
    await dbFundEscrow(contractId, amount, engagementId, txHash);
  } catch (err) {
    // A concurrent attempt funded it first; that is the goal state.
    if (err instanceof ConcurrentTransitionError && (await escrowAlreadyFunded(contractId))) return;
    throw err;
  }
}

async function escrowAlreadyFunded(contractId: string): Promise<boolean> {
  const data = await hasuraRequest<{ escrows: { status: string }[] }>(
    `query EscrowFundedState($contractId: String!) {
       escrows(where: { contract_id: { _eq: $contractId } }, limit: 1) { status }
     }`,
    { contractId },
  );
  const status = data.escrows[0]?.status;
  return status !== undefined && !['deploying', 'pending_signature', 'created', 'cancelled'].includes(status);
}
