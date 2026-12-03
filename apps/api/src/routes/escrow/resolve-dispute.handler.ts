import type { Request, Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { buildEscrowAction, requireEngagementId } from './build-escrow-action.js';
import { buildDisputeRecord, canonicalJson, parseDisputeStatement, sha256Hex } from '../../services/dispute-statement.js';

type AuthedRequest = Request & { user?: { uid: string } };

type Share = { role: 'approver' | 'serviceProvider'; amount: number };

function parseShares(value: unknown, total: number): Share[] {
  if (!Array.isArray(value) || value.length === 0) {
    throw new ApiError(400, 'INVALID_DISTRIBUTIONS', 'distributions must be a non-empty list.');
  }
  const shares = value.map((item) => {
    const role = (item as Share)?.role;
    const amount = Number((item as Share)?.amount);
    if ((role !== 'approver' && role !== 'serviceProvider') || !Number.isFinite(amount) || amount <= 0) {
      throw new ApiError(400, 'INVALID_DISTRIBUTIONS', 'Each distribution needs role "approver" or "serviceProvider" and a positive amount.');
    }
    return { role, amount };
  });
  const sum = shares.reduce((acc, s) => acc + s.amount, 0);
  if (Math.abs(sum - total) > 1e-7) {
    throw new ApiError(400, 'DISTRIBUTION_MISMATCH', `Distributions must add up to the escrow amount (${total}).`);
  }
  return shares;
}

/**
 * POST /api/escrow/resolve-dispute  { engagementId, distributions: [{ role, amount }], reason?, evidence? }
 * Requires the admin role (route) and the platform dispute-resolver wallet (authz).
 * Recipient addresses come from the escrow roles — the browser can't redirect funds.
 */
export const resolveDisputeHandler = asyncHandler(async (req: AuthedRequest, res: Response) => {
  const uid = req.user?.uid;
  if (!uid) throw new ApiError(401, 'UNAUTHENTICATED', 'Sign in first.');
  const engagementId = requireEngagementId(req.body?.engagementId);
  // Optional: the resolver's reason for this split, stored with the action.
  const statement = parseDisputeStatement(req.body);
  const statementHash = statement ? sha256Hex(canonicalJson(statement)) : undefined;
  const requestHash = statement
    ? sha256Hex(canonicalJson({ distributions: req.body?.distributions, statement }))
    : undefined;

  const result = await buildEscrowAction({
    uid,
    engagementId,
    action: 'resolve_dispute',
    ...(requestHash !== undefined && { requestHash }),
    request: ({ signer, escrow, roles }) => {
      const shares = parseShares(req.body?.distributions, Number(escrow.amount));
      const distributions = shares.map((s) => ({ address: roles[s.role], amount: s.amount }));
      const path = '/escrow/single-release/resolve-dispute';
      const body = { contractId: escrow.contract_id, disputeResolver: signer, distributions };
      if (!statement) return { path, body, payload: { distributions } };
      const { record, recordHash } = buildDisputeRecord({
        kind: 'resolution',
        engagementId,
        contractId: escrow.contract_id,
        signer,
        statement,
        distributions,
      });
      return { path, body, payload: { distributions, disputeRecord: record, disputeRecordHash: recordHash } };
    },
  });

  return res.status(200).json(statementHash !== undefined ? { ...result, statementHash } : result);
});
