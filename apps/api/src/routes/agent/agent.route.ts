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

export default agentRouter;
