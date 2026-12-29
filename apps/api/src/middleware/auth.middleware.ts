import type { Request, Response, NextFunction, RequestHandler } from 'express';
import { getAuth } from 'firebase-admin/auth';
import { resolveAgentWalletLink } from '../services/agent-wallet-links.js';
import { isAgentRouteAllowed, isAgentToken } from './require-actor.js';

export type AuthenticatedUser = {
  /** The account being acted on: for an agent session, the guest who linked it. */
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
  /** The agent's own Stellar wallet (agent sessions only), from its verified claim. */
  agentWallet?: string;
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

/**
 * Agent sessions (#650). The token belongs to the agent's own Firebase account
 * and never to the guest's: Hasura and Firebase accept ID tokens directly, so a
 * token with the guest's uid would carry the guest's full rights past this API.
 * The guest is resolved from the active link on every request instead, which is
 * also what makes a revoked link stop working.
 */
async function authenticateAgent(
  req: Request,
  res: Response,
  next: NextFunction,
  wallet: unknown,
): Promise<void> {
  let link: Awaited<ReturnType<typeof resolveAgentWalletLink>> = null;
  if (typeof wallet === 'string' && wallet) {
    try {
      link = await resolveAgentWalletLink(wallet);
    } catch (error) {
      console.error('[auth] agent wallet link lookup failed:', error instanceof Error ? error.message : 'unknown error');
      res.status(503).json({ code: 'AGENT_LINK_UNAVAILABLE', error: 'Unable to verify the agent session' });
      return;
    }
  }
  if (!link) {
    res.status(401).json({ code: 'AGENT_LINK_INACTIVE', error: 'This agent wallet is not linked to an account' });
    return;
  }
  if (!isAgentRouteAllowed(req.method, req.originalUrl)) {
    res.status(403).json({ code: 'AGENT_SESSION_FORBIDDEN', error: 'An agent session cannot use this route' });
    return;
  }
  (req as AuthenticatedRequest).user = {
    uid: link.user_id,
    email: undefined,
    role: 'guest',
    actor: 'agent',
    agentWallet: wallet as string,
  };
  next();
}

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
    if (isAgentToken(decoded)) {
      await authenticateAgent(req, res, next, decoded.wallet);
      return;
    }
    (req as AuthenticatedRequest).user = {
      uid: decoded.uid,
      email: decoded.email,
      email_verified: decoded.email_verified,
      role: 'guest', // placeholder; only requireAdmin upgrades it, after a DB check
      actor: 'user',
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
