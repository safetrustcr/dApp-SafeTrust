import type { Request, Response } from 'express';
import { getAuth } from 'firebase-admin/auth';

import { ensureUserRole, syncUserProfile } from '../../services/user-provisioning.js';
import { isAgentToken } from '../../middleware/require-actor.js';
import { ensureHotelUser } from '../../services/hotel-provisioning.js';

interface SyncUserBody {
  first_name?: string;
  last_name?: string;
  phone_number?: string;
  country_code?: string;
  location?: string;
}

/**
 * POST /api/auth/sync-user
 *
 * Registration calls this after Firebase creates an account. The authenticated
 * token supplies the identity; this endpoint deliberately assigns only the
 * baseline guest role. Elevated roles are seeded or changed by an administrator.
 */
const isFirebaseConfigError = (error: unknown): boolean => {
  if (!error || typeof error !== 'object') return false;

  const code = 'code' in error ? String((error as { code?: unknown }).code ?? '') : '';
  const message = 'message' in error ? String((error as { message?: unknown }).message ?? '') : '';

  return (
    code === 'app/invalid-credential' ||
    code === 'app/no-app' ||
    code === 'auth/configuration-not-found' ||
    code === 'auth/invalid-credential' ||
    /credential|configuration|service account|private key|project id/i.test(message)
  );
};

export const syncUserHandler = async (
  req: Request<unknown, unknown, SyncUserBody>,
  res: Response,
): Promise<Response> => {
  const authHeader = req.headers.authorization;
  if (!authHeader?.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Missing or malformed Bearer token' });
  }

  try {
    const decodedToken = await getAuth().verifyIdToken(authHeader.slice('Bearer '.length));
    if (isAgentToken(decodedToken)) {
      return res.status(403).json({ code: 'AGENT_SESSION_FORBIDDEN', error: 'An agent session cannot use this route' });
    }
    if (!decodedToken.email) {
      return res.status(400).json({ error: 'Token must contain a valid email address' });
    }

    const name = (decodedToken.name as string | undefined) ?? '';
    const [tokenFirstName = '', ...rest] = name.split(' ');
    const firstName = req.body.first_name?.trim() || tokenFirstName;
    const lastName = req.body.last_name?.trim() || rest.join(' ');
    const user = await syncUserProfile({
      id: decodedToken.uid,
      email: decodedToken.email,
      firstName,
      lastName,
      phoneNumber: req.body.phone_number,
      countryCode: req.body.country_code,
      location: req.body.location,
    });
    await ensureUserRole(decodedToken.uid, 'guest');

    // Mirror the identity into the hotel tenant so the new guest can book
    // and pay for hotel reservations. Best-effort: public.users is the source
    // of truth for sign-up, so a hotel-tenant failure must not break it.
    try {
      await ensureHotelUser({
        firebaseUid: decodedToken.uid,
        email: decodedToken.email,
        firstName,
        lastName,
        phoneNumber: req.body.phone_number,
        emailVerified: decodedToken.email_verified === true,
      });
    } catch (hotelError) {
      console.warn(
        '[sync-user] hotel tenant mirror failed — continuing with public user only:',
        hotelError instanceof Error ? hotelError.message : hotelError,
      );
    }

    console.log(`[sync-user] ✅ user synced — uid: ${decodedToken.uid}`);
    return res.status(200).json({ success: true, user });
  } catch (error: unknown) {
    if (isFirebaseConfigError(error)) {
      return res.status(503).json({ code: 'AUTH_NOT_CONFIGURED', error: 'Firebase Admin is not configured' });
    }

    const code = error && typeof error === 'object' && 'code' in error ? error.code : undefined;
    if (typeof code === 'string' && code.startsWith('auth/')) {
      return res.status(401).json({ error: 'Invalid or expired Firebase token' });
    }
    console.error('[sync-user] ❌ error:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
};
