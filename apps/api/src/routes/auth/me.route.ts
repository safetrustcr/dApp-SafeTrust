import { Router } from 'express';
import type { RequestHandler } from 'express';
import { authenticateFirebase } from '../../middleware/auth.middleware.js';
import { meHandler } from './me.handler.js';

const router: Router = Router();

router.get('/me', authenticateFirebase, meHandler as unknown as RequestHandler);

export default router;
