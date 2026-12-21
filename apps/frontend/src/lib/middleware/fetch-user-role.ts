import { getBackendUrl } from '@/lib/config';
import { DEFAULT_ROLE, isUserRole, type UserRole } from './roles';

export async function fetchUserRole(idToken: string): Promise<UserRole | null> {
  if (!idToken) {
    return null;
  }

  try {
    const response = await fetch(`${getBackendUrl().replace(/\/+$/, '')}/api/auth/me`, {
      signal: AbortSignal.timeout(3000),
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
    });

    if (response.status === 401) {
      return null;
    }

    if (!response.ok) {
      console.error(`fetchUserRole: API returned non-ok HTTP status ${response.status}`);
      return DEFAULT_ROLE;
    }

    const body = (await response.json()) as { role?: unknown };

    return typeof body.role === 'string' && isUserRole(body.role)
      ? body.role
      : DEFAULT_ROLE;
  } catch (error) {
    console.error('fetchUserRole: failed to reach API or request failed', error);
    return DEFAULT_ROLE;
  }
}