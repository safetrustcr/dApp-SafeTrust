import type { NextFunction, Request, RequestHandler, Response } from 'express';

type Actor = 'user' | 'agent';

/** Only the given kind of session may continue. Runs after authenticateFirebase. */
export function requireActor(actor: Actor): RequestHandler {
  return (req: Request & { user?: { actor?: Actor } }, res: Response, next: NextFunction): void => {
    if (req.user?.actor !== actor) {
      res.status(403).json({ code: 'ACTOR_FORBIDDEN', error: 'This session cannot perform this action.' });
      return;
    }
    next();
  };
}

/**
 * Everything an agent session may call; authenticateFirebase answers 403 for
 * the rest, so a new route is closed to agents until it is added here.
 */
const AGENT_ROUTES: ReadonlyArray<readonly [method: string, path: RegExp]> = [
  ['POST', /^\/api\/agent\/approvals$/],
  ['GET', /^\/api\/agent\/approvals\/[^/]+$/],
  ['GET', /^\/api\/agent\/limits$/],
  ['POST', /^\/api\/v1\/bookings\/hold$/],
  ['POST', /^\/api\/v1\/bookings$/],
  ['POST', /^\/api\/v1\/bookings\/[^/]+\/submit$/],
];

export function isAgentRouteAllowed(method: string, originalUrl: string): boolean {
  const path = originalUrl.split('?')[0];
  return AGENT_ROUTES.some(([allowed, pattern]) => allowed === method && pattern.test(path));
}

/** For the few routes that verify the Firebase token themselves. */
export function isAgentToken(decoded: Record<string, unknown>): boolean {
  return decoded.actor === 'agent';
}
