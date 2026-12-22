import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { getAgentLimits, upsertAgentLimits } from '../../services/agent-limits.js';
import { requireUid, requireUserSession, type AgentRequest } from './agent-auth.js';

/** GET /api/agent/limits — guest or agent session; defaults when unset. */
export const getLimitsHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUid(req);
  return res.status(200).json(await getAgentLimits(uid));
});

/** PUT /api/agent/limits — guest session only; an agent gets 403. */
export const putLimitsHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const limits = await upsertAgentLimits(uid, req.tenant ?? 'safetrust', {
    max_per_call: req.body?.max_per_call,
    session_budget: req.body?.session_budget,
    max_deposit: req.body?.max_deposit,
  });
  return res.status(200).json(limits);
});
