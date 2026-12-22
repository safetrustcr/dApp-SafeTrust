import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { getAuth } from 'firebase-admin/auth';

export type AuthenticatedUser = {
  uid: string;
  email: string | undefined;
  /** Firebase's email_verified claim; required before matching accounts by email. */
  email_verified?: boolean;
  /** Placeholder only; never authorize from this field. Use database-backed authorization middleware. */
  role: string;
};

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

/**
 * Verifies the Firebase Bearer token and sets req.user = { uid, email, email_verified, role: 'guest' }.
 * `role` is NOT loaded from the database here. Never authorize on it directly: use requireAdmin,
 * isPlatformAdmin or escrow-authz, which read roles from the database.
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

export const authenticateFirebase: RequestHandler = async (
  req: Request,
  res: Response,
  next: NextFunction,
): Promise<void> => {
  const authHeader = req.headers.authorization;

  if (!authHeader?.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing or malformed Bearer token' });
    return;
  }

  const idToken = authHeader.split(' ')[1];

  try {
    const decoded = await getAuth().verifyIdToken(idToken, true);
    (req as AuthenticatedRequest).user = {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified,
      role: 'guest', // placeholder; only requireAdmin upgrades it, after a DB check
    };
    next();
  } catch (error: unknown) {
    if (isFirebaseConfigError(error)) {
      res.status(503).json({ code: 'AUTH_NOT_CONFIGURED', error: 'Firebase Admin is not configured' });
      return;
    }

    res.status(401).json({ error: 'Invalid or expired Firebase token' });
  }
};
