import { Router } from 'express';
import { ApiError } from '../../http/api-error.js';
import { asyncHandler } from '../../http/async-handler.js';
import { authenticateFirebase, type AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { syncHotelAccount } from '../../services/hotel-provisioning.js';

const router: Router = Router();

/** Errors the hotel sync raises on purpose, with a message safe to show. */
const CONFLICTS = ['HOTEL_USER_ALREADY_LINKED', 'HOTEL_EMAIL_NOT_VERIFIED', 'HOTEL_WALLET_ALREADY_LINKED'];

/**
 * POST /api/auth/sync-hotel-account
 *
 * Called after sign-in. Unlike sync-user it never writes the public profile,
 * so signing in cannot clear details the user registered with.
 * Returns the hotel role, or null if there is no account to mirror.
 */
export const syncHotelAccountHandler = asyncHandler(async (req: AuthenticatedRequest, res) => {
  const { uid, email, email_verified } = req.user;
  if (!email) return res.json({ role: null });
  try {
    const user = await syncHotelAccount({ firebaseUid: uid, email, emailVerified: email_verified === true });
    return res.json({ role: user?.role ?? null });
  } catch (error) {
    const { code, status } = error as { code?: string; status?: number };
    if (code && CONFLICTS.includes(code)) throw new ApiError(status ?? 409, code, (error as Error).message);
    throw error;
  }
});

router.post('/sync-hotel-account', authenticateFirebase, syncHotelAccountHandler);

export default router;
