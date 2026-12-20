import { beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../lib/hasura.js', () => ({ executeGraphQL: vi.fn() }));
vi.mock('../hasura-claims.js', () => ({ syncHasuraClaims: vi.fn() }));

import { executeGraphQL } from '../../lib/hasura.js';
import { syncHasuraClaims } from '../hasura-claims.js';
import {
  ensureHotelUser,
  promoteHotelUserToManager,
  syncHotelAccount,
  syncHotelWallet,
} from '../hotel-provisioning.js';

const USER = {
  id: '00000000-0000-0000-0000-000000000001',
  email: 'guest@example.com',
  first_name: 'Ada',
  last_name: 'Lovelace',
  phone_number: null,
  role: 'GUEST' as const,
  firebase_uid: 'uid-1',
};

const ADDRESS = `G${'A'.repeat(55)}`;

function hotelQueryCalls() {
  return vi.mocked(executeGraphQL).mock.calls.map(([query]) => String(query));
}

describe('ensureHotelUser', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('creates a GUEST row when neither firebase_uid nor email matches', async () => {
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ insert_hotel_users_one: USER } as never);

    const created = await ensureHotelUser({
      firebaseUid: 'uid-1',
      email: 'guest@example.com',
      firstName: 'Ada',
      lastName: 'Lovelace',
    });

    expect(created).toEqual(USER);
    const insertCall = vi.mocked(executeGraphQL).mock.calls.find(([query]) =>
      String(query).includes('insert_hotel_users_one'),
    );
    expect(insertCall?.[1]).toMatchObject({
      object: { firebase_uid: 'uid-1', email: 'guest@example.com', role: 'GUEST' },
    });
  });

  it('matches by firebase_uid and updates without touching the role', async () => {
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: USER } as never);

    await ensureHotelUser({ firebaseUid: 'uid-1', email: 'guest@example.com' });

    const queries = hotelQueryCalls();
    expect(queries.some((q) => q.includes('insert_hotel_users_one'))).toBe(false);
    const update = vi.mocked(executeGraphQL).mock.calls.find(([query]) =>
      String(query).includes('update_hotel_users_by_pk'),
    );
    expect(update?.[1]).toMatchObject({
      set: { firebase_uid: 'uid-1', email: 'guest@example.com' },
    });
    expect(update?.[1]).not.toMatchObject({ set: { role: expect.anything() } });
  });

  it('links a seeded MANAGER row by email on first sign-in, preserving MANAGER', async () => {
    const seeded = { ...USER, id: 'seed-1', role: 'MANAGER' as const, firebase_uid: null };
    const linkedRow = { ...seeded, firebase_uid: 'uid-1' };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ hotel_users: [seeded] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: linkedRow } as never);

    const linked = await ensureHotelUser({
      firebaseUid: 'uid-1',
      email: 'guest@example.com',
      emailVerified: true,
    });

    expect(linked.role).toBe('MANAGER');
    expect(linked.firebase_uid).toBe('uid-1');
    expect(hotelQueryCalls().some((q) => q.includes('insert_hotel_users_one'))).toBe(false);
  });

  it('refuses the email fallback for an unverified email', async () => {
    const seeded = { ...USER, id: 'seed-1', role: 'MANAGER' as const, firebase_uid: null };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ hotel_users: [seeded] } as never);

    await expect(
      ensureHotelUser({ firebaseUid: 'uid-1', email: 'guest@example.com' }),
    ).rejects.toMatchObject({ code: 'HOTEL_EMAIL_NOT_VERIFIED' });
    expect(hotelQueryCalls().some((q) => q.includes('update_hotel_users_by_pk'))).toBe(false);
  });

  it('refuses to replace an existing firebase_uid through an email match', async () => {
    const other = { ...USER, id: 'seed-2', firebase_uid: 'someone-else' };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ hotel_users: [other] } as never);

    await expect(
      ensureHotelUser({ firebaseUid: 'uid-1', email: 'guest@example.com', emailVerified: true }),
    ).rejects.toMatchObject({ code: 'HOTEL_USER_ALREADY_LINKED' });
  });

  it('does not clear stored profile fields when the caller omits them', async () => {
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: USER } as never);

    await ensureHotelUser({ firebaseUid: 'uid-1', email: 'guest@example.com' });

    const update = vi.mocked(executeGraphQL).mock.calls.find(([query]) =>
      String(query).includes('update_hotel_users_by_pk'),
    );
    const set = (update?.[1] as { set: Record<string, unknown> }).set;
    expect(set).not.toHaveProperty('first_name');
    expect(set).not.toHaveProperty('last_name');
    expect(set).not.toHaveProperty('phone_number');
  });

  it('rejects a missing uid and a malformed email', async () => {
    await expect(
      ensureHotelUser({ firebaseUid: '   ', email: 'guest@example.com' }),
    ).rejects.toThrow('requires a Firebase UID');
    await expect(
      ensureHotelUser({ firebaseUid: 'uid-1', email: 'not-an-email' }),
    ).rejects.toThrow('valid email address');
  });
});

describe('syncHotelWallet', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('ensures the hotel user and mirrors a primary wallet, demoting the old primary first', async () => {
    const wallet = {
      id: 'wallet-1',
      user_id: USER.id,
      wallet_address: ADDRESS,
      chain_type: 'STELLAR',
      is_primary: true,
    };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: USER } as never)
      .mockResolvedValueOnce({ users_wallets: [] } as never)
      .mockResolvedValueOnce({ insert_users_wallets_one: wallet } as never);

    const mirrored = await syncHotelWallet(
      { firebaseUid: 'uid-1', email: 'guest@example.com' },
      ADDRESS,
      true,
    );

    expect(mirrored).toEqual(wallet);
    const queries = hotelQueryCalls();
    const insertIndex = queries.findIndex((q) => q.includes('insert_users_wallets_one'));
    // One mutation, so one transaction: demote, then insert.
    expect(queries[insertIndex].indexOf('update_users_wallets')).toBeLessThan(
      queries[insertIndex].indexOf('insert_users_wallets_one'),
    );
    expect(vi.mocked(executeGraphQL).mock.calls[insertIndex]?.[1]).toMatchObject({
      object: { user_id: USER.id, wallet_address: ADDRESS, is_primary: true },
      userId: USER.id,
      isPrimary: true,
    });
  });

  it('skips the demote step for a non-primary wallet', async () => {
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: USER } as never)
      .mockResolvedValueOnce({ users_wallets: [] } as never)
      .mockResolvedValueOnce({
        insert_users_wallets_one: { ...USER, is_primary: false },
      } as never);

    await syncHotelWallet({ firebaseUid: 'uid-1', email: 'guest@example.com' }, ADDRESS, false);

    expect(vi.mocked(executeGraphQL).mock.calls.at(-1)?.[1]).toMatchObject({ isPrimary: false });
  });

  it('re-syncing an already primary wallet is a no-op instead of a duplicate insert', async () => {
    const wallet = {
      id: 'wallet-1',
      user_id: USER.id,
      wallet_address: ADDRESS,
      chain_type: 'STELLAR',
      is_primary: true,
    };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: USER } as never)
      .mockResolvedValueOnce({ users_wallets: [wallet] } as never);

    const mirrored = await syncHotelWallet(
      { firebaseUid: 'uid-1', email: 'guest@example.com' },
      ADDRESS,
      true,
    );

    expect(mirrored).toEqual(wallet);
    const queries = hotelQueryCalls();
    expect(queries.some((q) => q.includes('insert_users_wallets_one'))).toBe(false);
    expect(queries.some((q) => q.includes('PromoteHotelWallet'))).toBe(false);
  });

  it('rejects a non-Stellar address', async () => {
    await expect(
      syncHotelWallet({ firebaseUid: 'uid-1', email: 'guest@example.com' }, '0x1234', true),
    ).rejects.toThrow('Stellar G-address');
  });
});

describe('syncHotelAccount', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });
  const identity = { firebaseUid: 'uid-1', email: 'guest@example.com', emailVerified: true };
  const publicUser = { first_name: 'Ada', last_name: 'Lovelace', phone_number: null };

  it('waits for registration to create the public account', async () => {
    vi.mocked(executeGraphQL).mockResolvedValueOnce({ users_by_pk: null, user_wallets: [] } as never);

    expect(await syncHotelAccount(identity)).toBeNull();
    expect(executeGraphQL).toHaveBeenCalledOnce();
  });

  it('creates the hotel user and mirrors an already linked primary wallet', async () => {
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ users_by_pk: publicUser, user_wallets: [{ wallet_address: ADDRESS }] } as never)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ hotel_users: [] } as never)
      .mockResolvedValueOnce({ insert_hotel_users_one: USER } as never)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: USER } as never)
      .mockResolvedValueOnce({ users_wallets: [] } as never)
      .mockResolvedValueOnce({ insert_users_wallets_one: { id: 'w' } } as never);

    expect(await syncHotelAccount(identity)).toEqual(USER);
    expect(vi.mocked(executeGraphQL).mock.calls[3][1]).toMatchObject({
      object: { first_name: 'Ada', role: 'GUEST', firebase_uid: 'uid-1' },
    });
    expect(vi.mocked(executeGraphQL).mock.calls[7][1]).toMatchObject({
      object: { wallet_address: ADDRESS, is_primary: true },
    });
    expect(syncHasuraClaims).not.toHaveBeenCalled();
  });

  it('refreshes the token claims of a manager', async () => {
    const manager = { ...USER, role: 'MANAGER' };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ users_by_pk: publicUser, user_wallets: [] } as never)
      .mockResolvedValueOnce({ hotel_users: [manager] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: manager } as never);

    await syncHotelAccount(identity);
    expect(syncHasuraClaims).toHaveBeenCalledWith('uid-1');
  });
});

describe('promoteHotelUserToManager', () => {
  beforeEach(() => {
    vi.resetAllMocks();
  });

  it('promotes an existing hotel user and refreshes claims', async () => {
    const manager = { ...USER, role: 'MANAGER' as const };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: manager } as never);
    vi.mocked(syncHasuraClaims).mockResolvedValue(undefined as never);

    const promoted = await promoteHotelUserToManager('uid-1', 'admin-uid');

    expect(promoted.role).toBe('MANAGER');
    const update = vi.mocked(executeGraphQL).mock.calls.find(([query]) =>
      String(query).includes('update_hotel_users_by_pk'),
    );
    expect(update?.[1]).toMatchObject({ set: { role: 'MANAGER' } });
    expect(syncHasuraClaims).toHaveBeenCalledWith('uid-1');
  });

  it('still promotes when the claims refresh fails', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const manager = { ...USER, role: 'MANAGER' as const };
    vi.mocked(executeGraphQL)
      .mockResolvedValueOnce({ hotel_users: [USER] } as never)
      .mockResolvedValueOnce({ update_hotel_users_by_pk: manager } as never);
    vi.mocked(syncHasuraClaims).mockRejectedValueOnce(new Error('firebase unavailable'));

    await expect(promoteHotelUserToManager('uid-1', 'admin-uid')).resolves.toMatchObject({
      role: 'MANAGER',
    });
  });

  it('rejects a firebase uid that has no hotel user row', async () => {
    vi.mocked(executeGraphQL).mockResolvedValueOnce({ hotel_users: [] } as never);

    await expect(promoteHotelUserToManager('uid-missing', 'admin-uid')).rejects.toMatchObject({
      code: 'HOTEL_USER_NOT_FOUND',
    });
    expect(syncHasuraClaims).not.toHaveBeenCalled();
  });
});
