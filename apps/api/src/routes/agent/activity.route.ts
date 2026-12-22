import { Router } from 'express';
import { authenticateFirebase } from '../../middleware/auth.middleware.js';
import { getActivityHandler } from './activity.handler.js';

const router = Router();

router.get('/activity', authenticateFirebase, getActivityHandler);

export default router;
