import type { Request, Response } from 'express';
import { updateIndexerFromTxHash } from '../../services/trustlesswork.js';
import {
  claimForSubmission,
  getPendingActionByHash,
  markConfirmed,
  markFailed,
  type PendingAction,
} from '../../services/pending-actions.js';
import { assertEscrowParticipant, EscrowAccessError } from '../../services/escrow-authz.js';
import { confirmTransaction } from '../../services/stellar-confirm.js';
import { ApiError } from '../../http/api-error.js';
import { asyncHandler } from '../../http/async-handler.js';
import {
  finalizeUsedApproval,
  getApprovalByPendingAction,
  toApprovalResponse,
} from '../../services/agent-approvals.js';
import { postAgentEvent } from '../../services/conversation-events.js';
import { applySubmittedAction } from './submitted-effects.js';

const TX_HASH_REGEX = /^[0-9a-f]{64}$/i;

const FORBIDDEN_FIELDS = [
  'action',
  'status',
  'amount',
  'contractId',
  'signer',
  'engagementId',
  'apartmentId',
  'senderAddress',
  'receiverAddress',
  'releaser',
  'milestoneId',
  'approver',
  'releaseSigner',
  'disputer',
  'resolver',
] as const;

type AuthedRequest = Request & { user?: { uid: string } };

type RecoverRequestBody = {
  txHash?: string;
  [key: string]: unknown;
};

type RecoverResponse = {
  recovered: boolean;
  action: string;
  contractId: string | null;
  txHash: string;
  status: string;
};

type PendingResponse = {
  status: 'PENDING';
  txHash: string;
};

/**
 * POST /api/escrow/recover-from-txhash  { txHash }
 *
 * For a transaction the user signed and submitted, but whose result SafeTrust
 * never recorded (closed tab, dropped connection). The ledger decides whether
 * it happened; the action and parameters come from the pending-action row.
 */
export const recoverFromTxhashHandler = asyncHandler(async (
  req: AuthedRequest,
  res: Response<RecoverResponse | PendingResponse>,
) => {
  const uid = req.user?.uid;
  if (!uid) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first.');

  const body = (req.body || {}) as RecoverRequestBody;

  // 1. Reject any client-supplied transition input.
  for (const field of FORBIDDEN_FIELDS) {
    if (Object.prototype.hasOwnProperty.call(body, field)) {
      throw new ApiError(400, 'FORBIDDEN_FIELD', `Field '${field}' is not allowed; send only txHash`);
    }
  }

  const txHash = typeof body.txHash === 'string' ? body.txHash.trim() : '';
  if (!TX_HASH_REGEX.test(txHash)) {
    throw new ApiError(400, 'INVALID_TX_HASH', 'txHash must be 64 hex characters');
  }

  // 2. Load the pending action SafeTrust built for this hash.
  const pendingAction = await getPendingActionByHash(txHash);
  if (!pendingAction) {
    throw new ApiError(404, 'UNKNOWN_TRANSACTION', 'No pending action found for this transaction hash');
  }

  // 3. Authorize: built_for_uid OR this escrow's participant. Return 404
  // (not 403) so callers can't probe which hashes exist.
  if (pendingAction.built_for_uid !== uid) {
    try {
      await assertEscrowParticipant(uid, pendingAction.engagement_id);
    } catch (err) {
      if (err instanceof EscrowAccessError) {
        throw new ApiError(404, 'UNKNOWN_TRANSACTION', 'No pending action found for this transaction hash');
      }
      throw err;
    }
  }

  // 4. Idempotent: effects were already applied at submit time. The one
  // exception is an agent deposit whose claim was kept after Trustless Work
  // accepted it but the local effects failed: recovery must complete the
  // remaining effects and finalize the approval, not just report the claim.
  if (pendingAction.status === 'confirmed') {
    // An agent deposit can be confirmed while its approval finalization
    // failed afterwards; replaying recovery must retry that step instead of
    // reporting success over a still-approved/expired approval.
    if (pendingAction.action === 'agent_deposit') {
      await finalizeAgentApproval(pendingAction, txHash);
    }
    return res.status(200).json(recoveredBody(pendingAction, txHash));
  }
  if (pendingAction.status === 'submitted' && pendingAction.action !== 'agent_deposit') {
    return res.status(200).json(recoveredBody(pendingAction, txHash));
  }
  if (pendingAction.status === 'failed') {
    throw new ApiError(409, 'TRANSACTION_FAILED', 'Transaction failed on the ledger');
  }

  // 5. Confirm on the ledger. A submit that timed out or dropped may still have
  // landed; confirmation is decided by the ledger, not by the client's report.

  const confirmation = await confirmTransaction(txHash);

  if (confirmation === 'unknown') {
    // Not on the ledger yet (or Horizon unreachable). Client retries.
    return res.status(202).json({ status: 'PENDING', txHash });
  }

  if (confirmation === 'failed') {
    await markFailed(pendingAction.id);
    throw new ApiError(409, 'TRANSACTION_FAILED', 'Transaction failed on the ledger');
  }

  // 6. Claim so a concurrent send-transaction can't apply the same effects
  // twice. An agent deposit that is already claimed keeps its claim — the
  // effects below are idempotent for that action.
  if (pendingAction.status !== 'submitted') {
    const claimed = await claimForSubmission(pendingAction.id);
    if (!claimed) {
      const latest = await getPendingActionByHash(txHash);
      // The claim winner may have confirmed the agent deposit while its
      // approval finalization failed; reporting success here would leave
      // the approval approved/expired. Route a confirmed agent deposit
      // through the same finalization (retryable 409 on failure). A winner
      // still in flight, and non-agent actions, keep the immediate response.
      if (latest?.action === 'agent_deposit' && latest.status === 'confirmed') {
        await finalizeAgentApproval(latest, txHash);
      }
      return res.status(200).json(recoveredBody(latest ?? pendingAction, txHash));
    }
  }

  await applySubmittedAction(pendingAction, { txHash, contractId: pendingAction.contract_id, twResult: null });
  await markConfirmed(pendingAction.id);

  // An agent deposit recovered here must also consume its approval, exactly
  // as /confirm would have.
  if (pendingAction.action === 'agent_deposit') {
    await finalizeAgentApproval(pendingAction, txHash);
  }

  // 7. Best-effort: tell Trustless Work's indexer about the transaction.
  await updateIndexerFromTxHash(txHash);

  return res.status(200).json({ ...recoveredBody(pendingAction, txHash), status: 'confirmed' });
});

/**
 * Consumes the approval behind a recovered agent deposit and posts the same
 * approval event direct confirmation posts. A null finalization (approval in
 * a state that cannot become used) is a retryable conflict carrying the
 * hash, never a silent success. The event fires only when this call made
 * the transition, so replays do not re-notify the guest.
 */
async function finalizeAgentApproval(pendingAction: PendingAction, txHash: string): Promise<void> {
  const approval = await getApprovalByPendingAction(pendingAction.id);
  if (!approval) return;
  const finalized = await finalizeUsedApproval(approval.id, txHash);
  if (!finalized) {
    const error = new ApiError(
      409,
      'APPROVAL_NOT_FINALIZED',
      'The deposit was submitted but the approval could not be marked used. Recover it by hash.',
      { retryable: true },
    );
    error.problemDetails.txHash = txHash;
    throw error;
  }
  // Only the call that actually transitioned the approval notifies: two
  // concurrent recoveries can both read `approved`, but exactly one wins
  // the conditional update; the same-hash replay still succeeds silently.
  if (finalized.transitioned) {
    const used = finalized.approval;
    void postAgentEvent('agent_deposit_approved', {
      approvalId: used.id,
      engagementId: used.engagement_id,
      apartmentId: used.apartment_id,
      apartmentName: used.apartment?.name,
      guestId: used.user_id,
      amount: toApprovalResponse(used).deposit,
    });
  }
}

function recoveredBody(row: Pick<PendingAction, 'action' | 'contract_id' | 'status'>, txHash: string): RecoverResponse {
  // Caller-facing shape is unchanged; the ledger result determines status.
  return {
    recovered: true,
    action: row.action,
    contractId: row.contract_id,
    txHash,
    status: row.status,
  };
}
