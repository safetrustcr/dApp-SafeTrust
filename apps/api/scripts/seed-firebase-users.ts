import { config } from 'dotenv';
import { getAuth } from 'firebase-admin/auth';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { initFirebaseAdmin } from '../src/lib/firebase-admin.js';
import { ensureHotelUser } from '../src/services/hotel-provisioning.js';
import { ensureUserRole, syncUserProfile, type SafeTrustRole } from '../src/services/user-provisioning.js';

const scriptDir = dirname(fileURLToPath(import.meta.url));
// scripts/ is nested at apps/api/scripts, so the repository root is three
// levels up. Resolving only two levels up made startup look under /apps/ and
// silently skip the configured Firebase credentials.
const repositoryRoot = resolve(scriptDir, '../../..');

// Backend startup is normally run from infra/backend. Load its local config
// first, while allowing shell variables to take precedence.
for (const envPath of [
  join(repositoryRoot, 'infra/backend/.env'),
  join(repositoryRoot, 'apps/api/.env'),
  join(repositoryRoot, '.env'),
]) {
  config({ path: envPath, override: false, quiet: true });
}

type DemoUser = {
  uid: string;
  email: string;
  displayName: string;
  firstName: string;
  lastName: string;
  phoneNumber: string;
  countryCode: string;
  location: string;
  role: SafeTrustRole;
};

const demoUsers: DemoUser[] = [
  {
    uid: 'demo-tenant-uid-001',
    email: 'john_s@gmail.com',
    displayName: 'John Smith',
    firstName: 'John', lastName: 'Smith', phoneNumber: '88001122',
    countryCode: '+506', location: 'San José, Costa Rica',
    role: 'guest',
  },
  {
    uid: 'demo-owner-uid-002',
    email: 'albertoCasas100@gmail.com',
    displayName: 'Alberto Casas',
    firstName: 'Alberto', lastName: 'Casas', phoneNumber: '88003344',
    countryCode: '+506', location: 'Escazú, Costa Rica',
    role: 'host',
  },
  {
    uid: 'demo-admin-uid-003',
    email: 'admin@safetrust.local',
    displayName: 'Ada Admin',
    firstName: 'Ada', lastName: 'Admin', phoneNumber: '88005566',
    countryCode: '+506', location: 'San José, Costa Rica',
    role: 'admin',
  },
];

function hasServiceAccountConfig(): boolean {
  return Boolean(
    process.env.FIREBASE_PROJECT_ID &&
      process.env.FIREBASE_CLIENT_EMAIL &&
      process.env.FIREBASE_PRIVATE_KEY,
  );
}

async function provisionUser(user: DemoUser, password: string): Promise<'created' | 'updated'> {
  const auth = getAuth();

  try {
    const existing = await auth.getUser(user.uid);
    await auth.updateUser(user.uid, {
      displayName: user.displayName,
      email: user.email,
      emailVerified: true,
    });
    await auth.setCustomUserClaims(user.uid, {
      ...existing.customClaims,
      safetrustRole: user.role,
    });
    return 'updated';
  } catch (error: unknown) {
    if (!(error && typeof error === 'object' && 'code' in error && error.code === 'auth/user-not-found')) {
      throw error;
    }
  }

  try {
    await auth.createUser({
      uid: user.uid,
      email: user.email,
      password,
      displayName: user.displayName,
      emailVerified: true,
    });
  } catch (error: unknown) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'auth/email-already-exists') {
      const existing = await auth.getUserByEmail(user.email);
      throw new Error(
        `Cannot provision ${user.email}: it already belongs to Firebase UID '${existing.uid}', not '${user.uid}'.`,
      );
    }
    throw error;
  }

  await auth.setCustomUserClaims(user.uid, { safetrustRole: user.role });
  return 'created';
}

/**
 * Adds the user to hotel_industry too, unless only safetrust is deployed.
 * Wallets are left out: the seeded ones are placeholders, and a real wallet is
 * copied over when the user links it.
 */
async function provisionHotelAccount(user: DemoUser): Promise<string> {
  try {
    const account = await ensureHotelUser({
      firebaseUid: user.uid,
      email: user.email,
      emailVerified: true,
      firstName: user.firstName,
      lastName: user.lastName,
      phoneNumber: user.phoneNumber,
    });
    return `hotel_industry.users (${account.role})`;
  } catch (error: unknown) {
    if (error instanceof Error && /field 'hotel_users' not found/.test(error.message)) {
      return 'hotel_industry not deployed';
    }
    throw error;
  }
}

async function main(): Promise<void> {
  if (process.env.FIREBASE_SEED_USERS === 'false') {
    console.log('[firebase-seed] Skipped (FIREBASE_SEED_USERS=false).');
    return;
  }

  if (!hasServiceAccountConfig()) {
    console.log('[firebase-seed] Skipped: Firebase Admin credentials are not configured.');
    return;
  }

  const password = process.env.FIREBASE_SEED_PASSWORD;
  if (!password || password.length < 6) {
    throw new Error(
      'FIREBASE_SEED_PASSWORD must be set to a development-only password of at least 6 characters.',
    );
  }

  initFirebaseAdmin();

  for (const user of demoUsers) {
    const action = await provisionUser(user, password);
    await syncUserProfile({
      id: user.uid,
      email: user.email,
      firstName: user.firstName,
      lastName: user.lastName,
      phoneNumber: user.phoneNumber,
      countryCode: user.countryCode,
      location: user.location,
    });
    await ensureUserRole(user.uid, user.role);
    const hotelAccount = await provisionHotelAccount(user);
    console.log(
      `[firebase-seed] ${user.email}: Firebase ${action}; public.users (${user.role}); ${hotelAccount}`,
    );
  }
}

void main().catch((error: unknown) => {
  console.error('[firebase-seed] Failed to provision demo users:', error);
  process.exitCode = 1;
});
