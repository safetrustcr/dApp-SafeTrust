import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { fetchUserRole } from '@/lib/middleware/fetch-user-role';
import {
  DEFAULT_ROLE,
  ROLE_COOKIE,
  ROLE_COOKIE_MAX_AGE,
  dashboardHomeForRole,
  isUserRole,
  type UserRole,
} from '@/lib/middleware/roles';
import { routes, safeNextPath } from '@/lib/routes';

/**
 * Routes reserved for hosts and admins.
 * Guests hitting one are bounced back to /dashboard/guest?blocked=true.
 */
const HOST_ONLY_ROUTES = [
  '/dashboard/apartments',
  '/dashboard/escrow-dashboard',
  '/dashboard/manager',
];

/** The controller workspace is limited to the system administrator. */
const ADMIN_ONLY_ROUTES = ['/dashboard/users'];

/**
 * Routes reserved for guests.
 * Hosts hitting one are redirected to /dashboard/escrow-dashboard.
 */
const GUEST_ONLY_ROUTES = [
  '/dashboard/guest',
];

const GUEST_HOME = '/dashboard/guest';

/** Suggestions moved out of the dashboard; old links stay public. */
const LEGACY_SUGGESTIONS = '/dashboard/guest/suggestions';

export async function middleware(request: NextRequest): Promise<NextResponse> {
  const { pathname, search } = request.nextUrl;

  // Before any auth or role check: this page is public now, for every role.
  if (pathname === LEGACY_SUGGESTIONS || pathname === `${LEGACY_SUGGESTIONS}/`) {
    const destination = new URL(
      routes.suggestions(request.nextUrl.searchParams),
      request.url,
    );
    return NextResponse.redirect(destination);
  }

  const token = request.cookies.get("firebase-token")?.value;

  const isProtectedRoute = pathname.startsWith('/dashboard');
  const isAuthRoute      = pathname === '/login' || pathname === '/register';

  // ── Unauthenticated user hitting a protected route ─────────────────────────
  if (isProtectedRoute && !token) {
    const loginUrl = new URL('/login', request.url);
    // Keep the query too, so e.g. a selected listing survives sign-in.
    loginUrl.searchParams.set('redirect', `${pathname}${search}`);
    loginUrl.searchParams.set('reason', 'unauthenticated');
    return NextResponse.redirect(loginUrl);
  }

  // ── Already authenticated user hitting login/register ──────────────────────
  if (isAuthRoute && token) {
    const { searchParams } = request.nextUrl;
    const next = safeNextPath(
      searchParams.get('next') ?? searchParams.get('redirect') ?? undefined,
    );
    return NextResponse.redirect(new URL(next, request.url));
  }

  // ── Authenticated user on a dashboard route ────────────────────────────────
  if (isProtectedRoute && token) {
    // Cookie cache first: a hit costs nothing, a miss costs one API request.
    // Unrecognised values are treated as a miss, not trusted.
    const cachedRole = request.cookies.get(ROLE_COOKIE)?.value;
    let role: UserRole;
    let roleFetched = false;

    if (isUserRole(cachedRole)) {
      role = cachedRole;
    } else {
      try {
        const resolvedRole = await fetchUserRole(token);
        if (resolvedRole === null) {
          const loginUrl = new URL('/login', request.url);
          loginUrl.searchParams.set('redirect', `${pathname}${search}`);
          loginUrl.searchParams.set('reason', 'unauthenticated');
          const response = NextResponse.redirect(loginUrl);
          response.cookies.delete('firebase-token');
          response.cookies.delete(ROLE_COOKIE);
          return response;
        }
        role = resolvedRole;
      } catch (error) {
        console.error(
          'middleware: failed to resolve user role, defaulting to guest',
          error,
        );
        role = DEFAULT_ROLE;
      }
      roleFetched = true;
    }

    // Only write cookie on a cache miss — TTL measures age since the lookup,
    // not sliding forward on every navigation.
    const setRoleCookie = (res: NextResponse): NextResponse => {
      if (roleFetched) {
        res.cookies.set(ROLE_COOKIE, role, {
          httpOnly: true,
          sameSite: 'lax',
          maxAge:   ROLE_COOKIE_MAX_AGE,
          path:     '/',
          secure:   process.env.NODE_ENV === 'production',
        });
      }
      return res;
    };

    // /dashboard → redirect to role-appropriate home
    if (pathname === '/dashboard') {
      return setRoleCookie(
        NextResponse.redirect(
          new URL(dashboardHomeForRole(role), request.url),
        ),
      );
    }

    // Guest hitting host-only route → bounce to guest home with blocked flag
    if (HOST_ONLY_ROUTES.some((p) => pathname.startsWith(p)) && role === 'guest') {
      const blockedUrl = new URL(GUEST_HOME, request.url);
      blockedUrl.searchParams.set('blocked', 'true');
      return setRoleCookie(NextResponse.redirect(blockedUrl));
    }

    // User provisioning and role assignment are controller-only operations.
    if (ADMIN_ONLY_ROUTES.some((p) => pathname.startsWith(p)) && role !== 'admin') {
      if (role === 'guest') {
        const blockedUrl = new URL(GUEST_HOME, request.url);
        blockedUrl.searchParams.set('blocked', 'true');
        return setRoleCookie(NextResponse.redirect(blockedUrl));
      }
      return setRoleCookie(
        NextResponse.redirect(new URL(dashboardHomeForRole(role), request.url)),
      );
    }

    // Host hitting guest-only route → redirect to escrow dashboard
    if (GUEST_ONLY_ROUTES.some((p) => pathname.startsWith(p)) && role === 'host') {
      return setRoleCookie(
        NextResponse.redirect(
          new URL('/dashboard/escrow-dashboard', request.url),
        ),
      );
    }

    return setRoleCookie(NextResponse.next());
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/dashboard/:path*', '/login', '/register'],
};
