import type { Request, Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { requireEngagementId, toApiError } from './build-escrow-action.js';
import { assertEscrowParticipant } from '../../services/escrow-authz.js';
import { getOnChainBalance, getOpenedDispute } from '../../services/dispute-details.js';

type AuthedRequest = Request & { user?: { uid: string } };

/**
 * GET /api/escrow/dispute?engagementId=…
 * For the guest, the host and the platform resolver: the reason given when the
 * dispute was opened, and (while disputed) the on-chain balance a resolution
 * must split exactly.
 */
export const disputeDetailsHandler = asyncHandler(async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first.');
  const engagementId = requireEngagementId(req.query?.engagementId);

  const escrow = await assertEscrowParticipant(uid, engagementId).catch(toApiError);
  const disputed = escrow.status === 'disputed';
  const [dispute, onChainBalance] = await Promise.all([
    getOpenedDispute(engagementId),
    disputed && escrow.contract_id ? getOnChainBalance(escrow.contract_id) : Promise.resolve(null),
  ]);

  res.status(200).json({
    engagementId,
    status: escrow.status,
    amount: Number(escrow.amount),
    onChainBalance,
    dispute,
  });
});
