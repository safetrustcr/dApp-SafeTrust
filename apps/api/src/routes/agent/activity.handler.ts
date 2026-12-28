import type { Response } from 'express';
import { asyncHandler } from '../../http/async-handler.js';
import { ApiError } from '../../http/api-error.js';
import { getAgentActivity } from '../../services/agent-activity.js';
import { requireUserSession, type AgentRequest } from './agent-auth.js';

/** GET /api/agent/activity — guest session only; an agent gets 403. */
export const getActivityHandler = asyncHandler(async (req: AgentRequest, res: Response) => {
  const uid = requireUserSession(req);
  const limitRaw = typeof req.query.limit === 'string' ? Number(req.query.limit) : undefined;
  if (limitRaw !== undefined && (!Number.isInteger(limitRaw) || limitRaw < 1)) {
    throw new ApiError(400, 'INVALID_LIMIT', 'limit must be a positive integer.');
  }
  const activity = await getAgentActivity(uid, {
    limit: limitRaw,
    cursor: typeof req.query.cursor === 'string' ? req.query.cursor : undefined,
    status: typeof req.query.status === 'string' ? req.query.status : undefined,
  });
  return res.status(200).json(activity);
});
