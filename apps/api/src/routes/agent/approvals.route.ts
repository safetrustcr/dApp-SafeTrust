import { Router } from 'express';
import { authenticateFirebase } from '../../middleware/auth.middleware.js';
import {
  createApprovalHandler,
  declineApprovalHandler,
  getApprovalHandler,
  listApprovalsHandler,
} from './approvals.handler.js';
import { approveApprovalHandler } from './approve.handler.js';

const router = Router();

router.post('/approvals', authenticateFirebase, createApprovalHandler);
router.get('/approvals', authenticateFirebase, listApprovalsHandler);
router.get('/approvals/:id', authenticateFirebase, getApprovalHandler);
router.post('/approvals/:id/approve', authenticateFirebase, approveApprovalHandler);
router.post('/approvals/:id/decline', authenticateFirebase, declineApprovalHandler);

export default router;
