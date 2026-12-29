import { Router } from 'express';
import { authenticateFirebase } from '../../middleware/auth.middleware.js';

/**
 * Agent wallet links — not implemented yet, so every route answers 501.
 *
 * Never answer 200 here before the work is real: a revoke that reports success
 * without revoking anything would leave a guest believing an agent lost access.
 * Approvals, limits and activity have their own routers in this folder.
 */
const router = Router();

const notImplemented = {
  error: 'not_implemented',
  message: 'Agent wallet links are not available yet.',
};

router.post('/wallets/challenge', authenticateFirebase, (_req, res) => {
  res.status(501).json(notImplemented);
});
router.post('/wallets', authenticateFirebase, (_req, res) => {
  res.status(501).json(notImplemented);
});
router.get('/wallets', authenticateFirebase, (_req, res) => {
  res.status(501).json(notImplemented);
});
router.delete('/wallets/:id', authenticateFirebase, (_req, res) => {
  res.status(501).json(notImplemented);
});

export default router;
