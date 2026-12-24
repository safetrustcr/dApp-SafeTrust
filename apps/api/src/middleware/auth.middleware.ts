import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { getAuth } from 'firebase-admin/auth';

export type AuthenticatedUser = {
  uid: string;
  email: string | undefined;
  /** Firebase's email_verified claim; required before matching accounts by email. */
  email_verified?: boolean;
  /** Placeholder only; never authorize from this field. Use database-backed authorization middleware. */
  role: string;
  /**
   * Who is acting (#652): 'user' for the guest's own session, 'agent' for an
   * AI assistant session minted with the `actor: 'agent'` custom claim.
   * Agent sessions may request approvals and read limits, but can never
   * approve, decline, confirm a deposit, or change limits.
   */
  actor: 'user' | 'agent';
  /** The agent's own Stellar wallet (agent sessions only), from its claim. */
  agent_wallet?: string;
};

export interface AuthenticatedRequest extends Request {
  user: AuthenticatedUser;
}

/**
 * Verifies the Firebase Bearer token and sets req.user = { uid, email, email_verified, role: 'guest' }.
 * `role` is NOT loaded from the database here and must never be used for authorization.
 * Use requireAdmin or isPlatformAdmin for application-role checks. Escrow authorization
 * separately validates Stellar wallet relationships and does not replace application-role checks.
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
      actor: decoded.actor === 'agent' ? 'agent' : 'user',
      agent_wallet: typeof decoded.agent_wallet === 'string' ? decoded.agent_wallet : undefined,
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
