import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { fetchUserRole } from './fetch-user-role';

describe('fetchUserRole', () => {
  let consoleSpy: ReturnType<typeof vi.spyOn>;
  let originalBackendUrl: string | undefined;

  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn());
    consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    originalBackendUrl = process.env.NEXT_PUBLIC_BACKEND_URL;
    process.env.NEXT_PUBLIC_BACKEND_URL = 'http://localhost:3002/';
  });

  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    if (originalBackendUrl === undefined) {
      delete process.env.NEXT_PUBLIC_BACKEND_URL;
    } else {
      process.env.NEXT_PUBLIC_BACKEND_URL = originalBackendUrl;
    }
  });

  it('sends the raw Firebase token to the authenticated API endpoint', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ uid: 'uid-1', role: 'host' }), { status: 200 }),
    );

    await expect(fetchUserRole('firebase-id-token')).resolves.toBe('host');
    expect(fetch).toHaveBeenCalledWith(
      'http://localhost:3002/api/auth/me',
      expect.objectContaining({
        headers: { Authorization: 'Bearer firebase-id-token' },
      }),
    );
  });

  it('returns null when the API rejects the token', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('Unauthorized', { status: 401 }));

    await expect(fetchUserRole('forged-token')).resolves.toBeNull();
  });

  it('keeps the fail-closed guest role for other API errors', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(new Response('Unavailable', { status: 503 }));

    await expect(fetchUserRole('firebase-id-token')).resolves.toBe('guest');
  });

  it('keeps the fail-closed guest role when the API request times out', async () => {
    const timeout = new Error('The operation was aborted');
    vi.mocked(fetch).mockRejectedValueOnce(timeout);

    await expect(fetchUserRole('firebase-id-token')).resolves.toBe('guest');
    expect(consoleSpy).toHaveBeenCalledWith(
      'fetchUserRole: failed to reach API or request failed',
      timeout,
    );
  });

  it('returns the guest role for an unknown role response', async () => {
    vi.mocked(fetch).mockResolvedValueOnce(
      new Response(JSON.stringify({ role: 'superuser' }), { status: 200 }),
    );

    await expect(fetchUserRole('firebase-id-token')).resolves.toBe('guest');
  });

  it('does not request the API without a token', async () => {
    await expect(fetchUserRole('')).resolves.toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });
});
