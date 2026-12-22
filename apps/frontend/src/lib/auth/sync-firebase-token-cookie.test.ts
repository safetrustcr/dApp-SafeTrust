import { describe, expect, it, vi } from 'vitest';

import { syncFirebaseTokenCookie } from './sync-firebase-token-cookie';

describe('syncFirebaseTokenCookie', () => {
  it('writes the current Firebase ID token', async () => {
    const setToken = vi.fn();
    const user = { getIdToken: vi.fn().mockResolvedValue('rotated-id-token') };

    await syncFirebaseTokenCookie(user, setToken);

    expect(user.getIdToken).toHaveBeenCalledOnce();
    expect(setToken).toHaveBeenCalledWith('rotated-id-token');
  });

  it('clears the cookie when Firebase signs out', async () => {
    const setToken = vi.fn();

    await syncFirebaseTokenCookie(null, setToken);

    expect(setToken).toHaveBeenCalledWith(null);
  });
});
