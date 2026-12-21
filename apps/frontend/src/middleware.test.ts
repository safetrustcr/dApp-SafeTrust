import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.stubGlobal('fetch', vi.fn());

vi.mock('@/lib/middleware/fetch-user-role', () => ({
  fetchUserRole: vi.fn(),
}));

import { NextResponse } from 'next/server';
import { middleware } from './middleware';
import { fetchUserRole } from '@/lib/middleware/fetch-user-role';

const mockFetchUserRole = vi.mocked(fetchUserRole);

function makeRequest(url: string, cookies: Record<string, string> = {}) {
  const cookieHeader = Object.entries(cookies)
    .map(([k, v]) => `${k}=${v}`)
    .join('; ');
  return {
    url,
    nextUrl: {
      pathname: new URL(url).pathname,
      search: new URL(url).search,
      searchParams: new URL(url).searchParams,
    },
    cookies: {
      get: (name: string) => {
        const value = cookies[name];
        return value ? { name, value } : undefined;
      },
    },
    headers: cookieHeader ? { cookie: cookieHeader } : {},
  } as unknown as Parameters<typeof middleware>[0];
}

const FAKE_JWT =
  'header.' + btoa(JSON.stringify({ uid: 'test-uid-123' })).replace(/\+/g, '-').replace(/\//g, '_').replace(/=/g, '') + '.sig';

beforeEach(() => {
  vi.clearAllMocks();
  mockFetchUserRole.mockResolvedValue('guest');
});

describe('middleware', () => {
  it('sends legacy suggestions links to the public page, signed out, keeping the query', async () => {
    const response = await middleware(
      makeRequest('http://localhost/dashboard/guest/suggestions?selected=second-uuid'),
    );
    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('Location')!);
    expect(url.pathname).toBe('/suggestions');
    expect(url.searchParams.get('selected')).toBe('second-uuid');
  });

  it('sends hosts on legacy suggestions links to the public page too', async () => {
    const response = await middleware(
      makeRequest('http://localhost/dashboard/guest/suggestions?selected=a', {
        'firebase-token': FAKE_JWT,
        'user-role': 'host',
      }),
    );
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/suggestions');
    expect(mockFetchUserRole).not.toHaveBeenCalled();
  });

  it('keeps the query of a protected page through login', async () => {
    const response = await middleware(
      makeRequest('http://localhost/dashboard/escrow?tab=open'),
    );
    const url = new URL(response.headers.get('Location')!);
    expect(url.searchParams.get('redirect')).toBe('/dashboard/escrow?tab=open');
  });

  it('sends a signed-in user on /login to a same-site next page', async () => {
    const response = await middleware(
      makeRequest('http://localhost/login?next=%2Fapartment%2Fa%2Fescrow%2Fcreate', {
        'firebase-token': FAKE_JWT,
      }),
    );
    const url = new URL(response.headers.get('Location')!);
    expect(url.origin).toBe('http://localhost');
    expect(url.pathname).toBe('/apartment/a/escrow/create');
  });

  it.each(['%2F%09%2Fevil.example', '%2F%0A%2Fevil.example', '%2F%0D%2Fevil.example'])(
    'never follows a next page hidden behind a control character (%s)',
    async (next) => {
      const response = await middleware(
        makeRequest(`http://localhost/login?next=${next}`, { 'firebase-token': FAKE_JWT }),
      );
      const url = new URL(response.headers.get('Location')!);
      expect(url.origin).toBe('http://localhost');
      expect(url.pathname).toBe('/dashboard');
    },
  );

  it('never follows a next page on another origin', async () => {
    const response = await middleware(
      makeRequest('http://localhost/login?next=%2F%2Fevil.example', {
        'firebase-token': FAKE_JWT,
      }),
    );
    const url = new URL(response.headers.get('Location')!);
    expect(url.origin).toBe('http://localhost');
    expect(url.pathname).toBe('/dashboard');
  });

  it('unauthenticated user on /dashboard redirects to /login', async () => {
    const request = makeRequest('http://localhost/dashboard');
    const response = await middleware(request);
    expect(response.status).toBe(307);
    const redirectUrl = response.headers.get('Location');
    expect(redirectUrl).toContain('/login');
    const url = new URL(redirectUrl!);
    expect(url.searchParams.get('redirect')).toBe('/dashboard');
    expect(url.searchParams.get('reason')).toBe('unauthenticated');
  });

  it('authenticated user on /login redirects to /dashboard', async () => {
    const request = makeRequest('http://localhost/login', {
      'firebase-token': FAKE_JWT,
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard');
  });

  it('authenticated on /dashboard with user-role cookie guest redirects to /dashboard/guest', async () => {
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/guest');
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
  });

  it('authenticated on /dashboard with user-role cookie host redirects to /dashboard/escrow-dashboard', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
      'user-role': 'host',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/escrow-dashboard');
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
  });

  it('authenticated on /dashboard with no role cookie and fetchUserRole returns guest redirects to /dashboard/guest and sets cookie', async () => {
    mockFetchUserRole.mockResolvedValueOnce('guest');
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/guest');
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toContain('user-role=guest');
  });

  it('authenticated on /dashboard with no role cookie and fetchUserRole returns host redirects to /dashboard/escrow-dashboard and sets cookie', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/escrow-dashboard');
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
    const setCookie = response.headers.get('set-cookie');
    expect(setCookie).toContain('user-role=host');
  });

  it('authenticated on /dashboard with user-role cookie admin redirects to /dashboard/users', async () => {
    mockFetchUserRole.mockResolvedValueOnce('admin');
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
      'user-role': 'admin',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/users');
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
  });

  it('unrecognised user-role cookie is ignored and the role is re-fetched', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
      'user-role': 'superuser',
    });
    const response = await middleware(request);
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/escrow-dashboard');
  });

  it('authenticated on /dashboard/apartments/new with user-role cookie guest redirects to /dashboard/guest?blocked=true', async () => {
    const request = makeRequest('http://localhost/dashboard/apartments/new', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('Location')!);
    expect(url.pathname).toBe('/dashboard/guest');
    expect(url.searchParams.get('blocked')).toBe('true');
  });

  it('guest is blocked from /dashboard/escrow-dashboard', async () => {
    const request = makeRequest('http://localhost/dashboard/escrow-dashboard', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('Location')!);
    expect(url.pathname).toBe('/dashboard/guest');
    expect(url.searchParams.get('blocked')).toBe('true');
  });

  it('guest is blocked from /dashboard/users', async () => {
    const request = makeRequest('http://localhost/dashboard/users', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('Location')!);
    expect(url.pathname).toBe('/dashboard/guest');
    expect(url.searchParams.get('blocked')).toBe('true');
  });

  it('guest is blocked from /dashboard/apartments', async () => {
    const request = makeRequest('http://localhost/dashboard/apartments', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('Location')!);
    expect(url.pathname).toBe('/dashboard/guest');
    expect(url.searchParams.get('blocked')).toBe('true');
  });

  it('authenticated on /dashboard/guest with user-role cookie host redirects to /dashboard/escrow-dashboard', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard/guest', {
      'firebase-token': FAKE_JWT,
      'user-role': 'host',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/escrow-dashboard');
  });

  it('authenticated on /dashboard/guest subpath with user-role cookie host redirects to /dashboard/escrow-dashboard', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard/guest/bookings', {
      'firebase-token': FAKE_JWT,
      'user-role': 'host',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/escrow-dashboard');
  });

  it('authenticated on /dashboard/manager with user-role cookie host allows through', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard/manager', {
      'firebase-token': FAKE_JWT,
      'user-role': 'host',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });

  it('authenticated on /dashboard/apartments with user-role cookie host allows through', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard/apartments', {
      'firebase-token': FAKE_JWT,
      'user-role': 'host',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });

  it('guest is blocked from /dashboard/manager', async () => {
    const request = makeRequest('http://localhost/dashboard/manager', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    const url = new URL(response.headers.get('Location')!);
    expect(url.pathname).toBe('/dashboard/guest');
    expect(url.searchParams.get('blocked')).toBe('true');
  });

  it('admin is allowed through host-only routes', async () => {
    mockFetchUserRole.mockResolvedValueOnce('admin');
    const request = makeRequest('http://localhost/dashboard/apartments/new', {
      'firebase-token': FAKE_JWT,
      'user-role': 'admin',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });

  it('guest is allowed on non-host-only dashboard routes', async () => {
    const request = makeRequest('http://localhost/dashboard/favorites', {
      'firebase-token': FAKE_JWT,
      'user-role': 'guest',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });

  it('does not cache the guest fallback when role lookup is unavailable', async () => {
    mockFetchUserRole.mockResolvedValueOnce(undefined);
    const request = makeRequest('http://localhost/dashboard', {
      'firebase-token': FAKE_JWT,
    });
    const response = await middleware(request);
    expect(response.status).toBe(307);
    expect(new URL(response.headers.get('Location')!).pathname).toBe('/dashboard/guest');
    expect(response.headers.get('set-cookie') ?? '').not.toContain('user-role=guest');
  });

  it('redirects rejected tokens to login and clears both authentication cookies', async () => {
    mockFetchUserRole.mockResolvedValueOnce(null);
    const request = makeRequest('http://localhost/dashboard/users?tab=active', {
      'firebase-token': FAKE_JWT,
      'user-role': 'admin',
    });

    const response = await middleware(request);
    const location = new URL(response.headers.get('Location')!);
    const cookies = response.headers.get('set-cookie')!;

    expect(response.status).toBe(307);
    expect(location.pathname).toBe('/login');
    expect(location.searchParams.get('reason')).toBe('unauthenticated');
    expect(location.searchParams.get('redirect')).toBe('/dashboard/users?tab=active');
    expect(cookies).toContain('firebase-token=;');
    expect(cookies).toContain('user-role=;');
    expect(mockFetchUserRole).toHaveBeenCalledWith(FAKE_JWT);
  });

  it('authenticated on /dashboard/apartments/new with user-role cookie host allows through', async () => {
    mockFetchUserRole.mockResolvedValueOnce('host');
    const request = makeRequest('http://localhost/dashboard/apartments/new', {
      'firebase-token': FAKE_JWT,
      'user-role': 'host',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });

  it('admin is allowed on /dashboard/users', async () => {
    mockFetchUserRole.mockResolvedValueOnce('admin');
    const request = makeRequest('http://localhost/dashboard/users', {
      'firebase-token': FAKE_JWT,
      'user-role': 'admin',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });

  it('admin is allowed on /dashboard/guest', async () => {
    mockFetchUserRole.mockResolvedValueOnce('admin');
    const request = makeRequest('http://localhost/dashboard/guest', {
      'firebase-token': FAKE_JWT,
      'user-role': 'admin',
    });
    const response = await middleware(request);
    expect(response.status).toBe(200);
  });
});