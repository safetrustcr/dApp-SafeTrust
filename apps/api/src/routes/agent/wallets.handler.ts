import type { Response } from 'express';
import { StrKey } from '@stellar/stellar-sdk';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import {
  createAgentWalletLink,
  isHumanWallet,
  listAgentWalletLinks,
  revokeAgentWalletLink,
} from '../../services/agent-wallet-links.js';
import { createAgentLinkChallenge, provesAgentWalletOwnership } from '../../services/wallet-link.js';
import { requireUserSession, requireUuid, type AgentRequest } from './agent-auth.js';

const MAX_LABEL_LENGTH = 100;
const MAX_CHALLENGE_LENGTH = 10_000;

function requireAddress(value: unknown): string {
  if (typeof value !== 'string' || !StrKey.isValidEd25519PublicKey(value)) {
    throw new ApiError(400, 'INVALID_WALLET_ADDRESS', 'wallet_address must be a valid Stellar address.');
  }
  return value;
}

function parseLabel(value: unknown): string | null {
  if (value === undefined || value === null) return null;
  if (typeof value !== 'string' || value.trim().length > MAX_LABEL_LENGTH) {
    throw new ApiError(400, 'INVALID_LABEL', `label must be text of at most ${MAX_LABEL_LENGTH} characters.`);
  }
  return value.trim() || null;
}

/** POST /api/agent/wallets/challenge { wallet_address } — the transaction the agent wallet signs. */
export const agentWalletChallengeHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const { transaction, networkPassphrase } = createAgentLinkChallenge(requireAddress(req.body?.wallet_address), uid);
  return res.status(200).json({ transaction, network_passphrase: networkPassphrase });
});

/** POST /api/agent/wallets { wallet_address, signed_transaction, label? } */
export const linkAgentWalletHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const address = requireAddress(req.body?.wallet_address);
  const label = parseLabel(req.body?.label);
  const signed = req.body?.signed_transaction;
  if (typeof signed !== 'string' || signed === '' || signed.length > MAX_CHALLENGE_LENGTH) {
    throw new ApiError(400, 'SIGNED_TRANSACTION_REQUIRED', 'signed_transaction is required.');
  }

  if (!(await provesAgentWalletOwnership(address, signed, uid))) {
    throw new ApiError(403, 'WALLET_PROOF_INVALID', 'The challenge is expired or was not signed by this wallet for this account.');
  }
  if (await isHumanWallet(address)) {
    throw new ApiError(409, 'HUMAN_WALLET_CANNOT_BE_AGENT', "A person's own wallet cannot be linked as an agent wallet.");
  }

  const link = await createAgentWalletLink({ tenantId: req.tenant ?? 'safetrust', userId: uid, address, label });
  console.info('[agent/wallets] linked', { link_id: link.id, user_id: uid });
  return res.status(201).json(link);
});

/** GET /api/agent/wallets — the guest's active links. */
export const listAgentWalletsHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  return res.status(200).json({ wallets: await listAgentWalletLinks(requireUserSession(req)) });
});

/** DELETE /api/agent/wallets/:id */
export const revokeAgentWalletHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const link = await revokeAgentWalletLink(uid, requireUuid(req.params.id, 'INVALID_LINK_ID', 'Agent wallet link id'));
  if (!link) throw new ApiError(404, 'AGENT_WALLET_NOT_FOUND', 'No active agent wallet link with that id.');
  console.info('[agent/wallets] revoked', { link_id: link.id, user_id: uid });
  return res.status(200).json(link);
});
