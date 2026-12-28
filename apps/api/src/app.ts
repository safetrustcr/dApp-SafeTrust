import express from 'express';
import cors from 'cors';
import { apiCorsOptions } from './http/cors-options.js';
import { tenantMiddleware } from './middleware/tenant.middleware.js';
import authRouter from './routes/auth/sync-user.route.js';
import meRouter from './routes/auth/me.route.js';
import promoteToHostRouter from './routes/auth/promote-to-host.route.js';
import activateWalletRouter from './routes/auth/activate-wallet.route.js';
import hotelReservationEscrowRouter from './routes/escrow/hotel-reservation.route.js';
import deployEscrowRouter from './routes/escrow/deploy.route.js';
import approveMilestoneRouter from './routes/escrow/approve-milestone.route.js';
import fundEscrowRouter from './routes/escrow/fund.route.js';
import milestoneStatusRouter from './routes/escrow/milestone-status.route.js';
import releaseFundsRouter from './routes/escrow/release-funds.route.js';
import resolveDisputeRouter from './routes/escrow/resolve-dispute.route.js';
import disputeRouter from './routes/escrow/dispute.route.js';
import recoverFromTxhashRouter from './routes/escrow/recover-from-txhash.route.js';
import sendTransactionRouter from './routes/escrow/send-transaction.route.js';
import statusStreamRouter from './routes/escrow/status-stream.route.js';
import readinessRouter from './routes/escrow/readiness.route.js';
import conversationsRouter from './routes/messages/conversations.route.js';
import messagesRouter from './routes/messages/send.route.js';
import notificationDevicesRouter from './routes/notifications/devices.route.js';
import syncHotelAccountRouter from './routes/auth/sync-hotel-account.route.js';
import syncWalletRouter from './routes/auth/sync-wallet.route.js';
import adminUsersRouter from './routes/admin/users.route.js';
import promoteHotelManagerRouter from './routes/admin/promote-hotel-manager.route.js';
import reconciliationRouter from './routes/reconciliation/sync-escrows.route.js';
import { requestIdMiddleware, errorHandler } from './http/error-middleware.js';
import listingsRouter from './routes/listings/listings.route.js';
import hotelsRouter from './routes/hotels/hotels.route.js';
import hotelReservationsRouter from './routes/hotels/reservations.route.js';
import walletAuthRouter from './routes/auth/wallet-auth.route.js';
import { isTestnet } from './services/wallet-readiness.js';
import bidsRouter from './routes/bids/bids.route.js';
import agentRouter from './routes/agent/agent.route.js';
import agentBookingsRouter from './routes/bookings/agent-bookings.route.js';
import agentApprovalsRouter from './routes/agent/approvals.route.js';
import agentLimitsRouter from './routes/agent/limits.route.js';
import agentActivityRouter from './routes/agent/activity.route.js';

/**
 * Builds the apps/api Express app without binding a port.
 *
 * This is the single place middleware and routers are registered: index.ts owns
 * only the process lifecycle (env, Firebase init, listen), and the contract
 * tests mount this same composition in-process so a response-shape change in a
 * route fails CI instead of only breaking the editor tools.
 */
export function createApp(): express.Express {
  const app = express();

  app.use(cors(apiCorsOptions()));
  app.use('/api/hotels', express.json({ limit: '6mb' }));
  app.use(express.json());
  app.use(tenantMiddleware);
  app.use(requestIdMiddleware); // attach X-Request-Id before all routes

  // Health check
  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      firebase: 'configured',
      stellarNetwork: isTestnet() ? 'TESTNET' : 'PUBLIC',
    });
  });

  app.use('/reconciliation', reconciliationRouter);

  // Auth routes
  app.use('/api/auth/wallet', walletAuthRouter);
  app.use('/api/auth', authRouter);
  app.use('/api/auth', meRouter);
  app.use('/api/auth', syncWalletRouter);
  app.use('/api/auth', syncHotelAccountRouter);
  app.use('/api/auth', promoteToHostRouter);
  app.use('/api/auth', activateWalletRouter);
  app.use('/api/admin', adminUsersRouter);
  app.use('/api/admin', promoteHotelManagerRouter);

  // Escrow routes
  app.use('/api/escrow', deployEscrowRouter);
  app.use('/api/escrow', hotelReservationEscrowRouter);
  app.use('/api/escrow', approveMilestoneRouter);
  app.use('/api/escrow', fundEscrowRouter);
  app.use('/api/escrow', milestoneStatusRouter);
  app.use('/api/escrow', releaseFundsRouter);
  app.use('/api/escrow', resolveDisputeRouter);
  app.use('/api/escrow', disputeRouter);
  app.use('/api/escrow', recoverFromTxhashRouter);
  app.use('/api/escrow', sendTransactionRouter);
  app.use('/api/escrow', statusStreamRouter);
  app.use('/api/escrow', readinessRouter);

  // Messages routes
  app.use('/api/messages', conversationsRouter);
  app.use('/api/messages', messagesRouter);
  app.use('/api/notifications', notificationDevicesRouter);

  // Bid / rental offer routes
  app.use('/api/bids', bidsRouter);

  // Agent routes (#652): approvals, spending limits, activity.
  // The backend mounts these under /api/v1/agent/*; the dApp uses /api/agent/*.
  app.use('/api/agent', agentRouter);
  app.use('/api/agent', agentApprovalsRouter);
  app.use('/api/agent', agentLimitsRouter);
  app.use('/api/agent', agentActivityRouter);
  app.use('/api/v1/bookings', agentBookingsRouter);

  // Hotel routes
  app.use('/api/hotels', hotelsRouter);
  app.use('/api/hotel-reservations', hotelReservationsRouter);
  app.use('/api/listings', listingsRouter);
  app.use('/api/v1/agent', agentRouter);
  app.use('/api/v1/bookings', agentBookingsRouter);

  // Global Problem Details error boundary
  app.use(errorHandler);

  return app;
}
