import { Router } from 'express';

export const agentRouter = Router();

agentRouter.post('/wallets/challenge', (_req, res) => {
  res.status(501).json({
    error: 'not_implemented',
    message: 'Agent wallet challenge signing must be completed by the authenticated wallet.',
  });
});

agentRouter.post('/wallets', (_req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

agentRouter.get('/wallets', (_req, res) => {
  res.status(200).json({ wallets: [] });
});

agentRouter.delete('/wallets/:id', (req, res) => {
  res.status(200).json({ id: req.params.id, status: 'revoked' });
});

agentRouter.get('/activity', (_req, res) => {
  res.status(200).json({ items: [] });
});

agentRouter.get('/approvals', (_req, res) => {
  res.status(200).json({ items: [] });
});

agentRouter.get('/approvals/:id', (req, res) => {
  res.status(404).json({ error: 'approval_not_found', id: req.params.id });
});

agentRouter.post('/approvals/:id/decline', (req, res) => {
  res.status(404).json({ error: 'approval_not_found', id: req.params.id });
});

agentRouter.get('/limits', (_req, res) => {
  res.status(200).json({ limits: null });
});

agentRouter.put('/limits', (_req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

export default agentRouter;
