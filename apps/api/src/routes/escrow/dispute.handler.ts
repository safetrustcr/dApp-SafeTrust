import type { Request, Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { buildEscrowAction, requireEngagementId } from './build-escrow-action.js';
import { buildDisputeRecord, canonicalJson, parseDisputeStatement, sha256Hex } from '../../services/dispute-statement.js';

type AuthedRequest = Request & { user?: { uid: string } };

/**
 * POST /api/escrow/dispute  { engagementId, reason?, evidence?: [{ uri, sha256? }] }
 * Either party (guest/approver or host/service provider) may open a dispute.
 * The dispute resolver (platform) may not; the contract forbids it.
 * Only while the escrow is funded or milestone_approved (enforced by the
 * Trustless Work contract and dbDisputeEscrow's conditional update).
 */
export const disputeHandler = asyncHandler(async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first.');
  const engagementId = requireEngagementId(req.body?.engagementId);
  // Optional: why the party disputes and links to its evidence. Stored with the
  // action as a canonical record; a different statement builds a new action.
  const statement = parseDisputeStatement(req.body);
  const statementHash = statement ? sha256Hex(canonicalJson(statement)) : undefined;

  const result = await buildEscrowAction({
    uid,
    engagementId,
    action: 'dispute',
    ...(statementHash !== undefined && { requestHash: statementHash }),
    request: ({ signer, escrow }) => {
      const path = '/escrow/single-release/dispute-escrow';
      const body = { contractId: escrow.contract_id, signer };
      if (!statement) return { path, body, payload: { signer } };
      const { record, recordHash } = buildDisputeRecord({
        kind: 'dispute',
        engagementId,
        contractId: escrow.contract_id,
        signer,
        statement,
      });
      return { path, body, payload: { signer, disputeRecord: record, disputeRecordHash: recordHash } };
    },
  });

  return res.status(200).json(statementHash !== undefined ? { ...result, statementHash } : result);
});
