import { Router } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { authenticateFirebase } from '../../middleware/auth.middleware.js';
import { rateLimit } from '../../middleware/rate-limit.middleware.js';
import { requireActor } from '../../middleware/require-actor.js';
import {
  agentWalletChallengeHandler,
  linkAgentWalletHandler,
  listAgentWalletsHandler,
  revokeAgentWalletHandler,
} from './wallets.handler.js';

const router = Router();
const guestOnly = [authenticateFirebase, requireActor('user')];
// Linking calls Horizon, so cap how often one account can trigger it.
const linkRateLimit = rateLimit({
  windowMs: 60_000,
  max: 20,
  keyGenerator: (req) => (req as AuthenticatedRequest).user.uid,
});

router.post('/wallets/challenge', guestOnly, linkRateLimit, agentWalletChallengeHandler);
router.post('/wallets', guestOnly, linkRateLimit, linkAgentWalletHandler);
router.get('/wallets', guestOnly, listAgentWalletsHandler);
router.delete('/wallets/:id', guestOnly, revokeAgentWalletHandler);

export default router;
