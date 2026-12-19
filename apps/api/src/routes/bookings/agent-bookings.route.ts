import { Router } from 'express';

export const agentBookingsRouter = Router();

agentBookingsRouter.post('/hold', (_req, res) => {
  res.setHeader('PAYMENT-REQUIRED', JSON.stringify({
    x402Version: 2,
    accepts: [{ scheme: 'stellar', amount: '50000', extra: { areFeesSponsored: false } }],
  }));
  res.status(402).json({ error: 'payment_required' });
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
