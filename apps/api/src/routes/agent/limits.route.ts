import { Router } from 'express';
import { authenticateFirebase } from '../../middleware/auth.middleware.js';
import { getLimitsHandler, putLimitsHandler } from './limits.handler.js';

const router = Router();

router.get('/limits', authenticateFirebase, getLimitsHandler);
router.put('/limits', authenticateFirebase, putLimitsHandler);

export default router;
