import { Router } from 'express';

export const agentBookingsRouter = Router();

agentBookingsRouter.post('/hold', (_req, res) => {
  // No 402 until settlement exists: a challenge invites an agent to sign a payment.
  res.status(501).json({ error: 'not_implemented', message: 'x402 hold route pending settlement integration' });
});

agentBookingsRouter.post('/', (_req, res) => {
  res.status(501).json({ error: 'not_implemented', message: 'x402 booking route pending settlement integration' });
});

agentBookingsRouter.post('/:id/submit', (req, res) => {
  res.status(501).json({ error: 'not_implemented', id: req.params.id });
});

agentBookingsRouter.post('/internal/holds/expire', (_req, res) => {
  res.status(501).json({ error: 'not_implemented' });
});

export default agentBookingsRouter;
