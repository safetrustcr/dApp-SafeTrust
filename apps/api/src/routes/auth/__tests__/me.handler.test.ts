import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';
import type { AuthenticatedRequest } from '../../../middleware/auth.middleware.js';

vi.mock('../../../services/hasura-claims.js', () => ({
  loadRoleState: vi.fn(),
}));

import { loadRoleState } from '../../../services/hasura-claims.js';
import { meHandler } from '../me.handler.js';

function mockRes() {
  const res: { statusCode: number; body: unknown } = { statusCode: 0, body: undefined };
  const api = {
    status(code: number) {
      res.statusCode = code;
      return api;
    },
    json(payload: unknown) {
      res.body = payload;
      return api;
    },
  };
  return { res, api };
}

function mockReq(): AuthenticatedRequest {
  return { user: { uid: 'uid-1', email: 'user@example.com', role: 'guest' } } as AuthenticatedRequest;
}

describe('GET /api/auth/me handler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it.each<[string[], string]>([
    [['guest', 'host'], 'host'],
    [['host', 'admin'], 'admin'],
    [['guest'], 'guest'],
    [[], 'guest'],
  ])('returns the highest SafeTrust role', async (roles, expectedRole) => {
    vi.mocked(loadRoleState).mockResolvedValueOnce({
      safetrustRoles: roles,
      hotelRole: null,
    });
    const { res, api } = mockRes();

    await meHandler(mockReq(), api as unknown as Response);

    expect(res.statusCode).toBe(200);
    expect(res.body).toEqual({ uid: 'uid-1', role: expectedRole });
    expect(loadRoleState).toHaveBeenCalledWith('uid-1');
  });

  it('returns an error when the role lookup fails', async () => {
    vi.mocked(loadRoleState).mockRejectedValueOnce(new Error('Hasura unavailable'));
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const { res, api } = mockRes();

    await meHandler(mockReq(), api as unknown as Response);

    expect(res.statusCode).toBe(500);
    expect(res.body).toEqual({ error: 'Failed to resolve user role' });
    log.mockRestore();
  });
});
