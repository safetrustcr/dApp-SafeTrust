import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../middleware/auth.middleware.js';
import { loadRoleState } from '../../services/hasura-claims.js';

export const meHandler = async (
  req: AuthenticatedRequest,
  res: Response,
): Promise<Response> => {
  const { uid } = req.user;

  try {
    const { safetrustRoles } = await loadRoleState(uid);
    const role = safetrustRoles.includes('admin')
      ? 'admin'
      : safetrustRoles.includes('host')
        ? 'host'
        : 'guest';

    return res.status(200).json({ uid, role });
  } catch (error) {
    console.error('[auth/me] failed to load user roles:', error);
    return res.status(500).json({ error: 'Failed to resolve user role' });
  }
};
