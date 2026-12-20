import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { Response } from 'express';

vi.mock('../../../services/hasura.js', () => ({
  hasuraRequest: vi.fn(),
}));

vi.mock('../../../services/wallet-link.js', () => ({ provesWalletOwnership: vi.fn() }));

import { provesWalletOwnership } from '../../../services/wallet-link.js';
import { hasuraRequest } from '../../../services/hasura.js';
import { syncWalletHandler } from '../sync-wallet.handler.js';

const WALLET_ADDRESS = `G${'A'.repeat(55)}`;

function mockReq(isPrimary: boolean) {
  return {
    user: { uid: 'uid-1' },
    body: {
      walletAddress: WALLET_ADDRESS,
      chainType: 'STELLAR',
      isPrimary,
      provider: 'freighter',
    },
  } as any;
}

function mockRes() {
  const res = {
    statusCode: 0,
    body: undefined as unknown,
    status(code: number) {
      this.statusCode = code;
      return this;
    },
    json(payload: unknown) {
      this.body = payload;
      return this;
    },
  };
  return res;
}

describe('syncWalletHandler', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(hasuraRequest).mockResolvedValue({
      user_wallets: [{ user_id: 'uid-1', provider: 'freighter' }],
      insert_user_wallets_one: {
        id: 'wallet-1',
        wallet_address: WALLET_ADDRESS,
        chain_type: 'STELLAR',
        is_primary: true,
        provider: 'freighter',
      },
    });
  });

  it('atomically demotes the existing primary before promoting a wallet', async () => {
    const res = mockRes();

    await syncWalletHandler(mockReq(true), res as unknown as Response, vi.fn());

    const [query, variables] = vi.mocked(hasuraRequest).mock.calls[1];
    expect(query.indexOf('update_user_wallets')).toBeLessThan(
      query.indexOf('insert_user_wallets_one'),
    );
    expect(query).toContain('@include(if: $isPrimary)');
    expect(query).toContain('constraint: unique_wallet_address');
    expect(variables).toMatchObject({ userId: 'uid-1', isPrimary: true });
    expect(res.statusCode).toBe(200);
  });

  describe('proof of ownership', () => {
    const link = async (owner: string | null, signedChallenge?: string) => {
      vi.mocked(hasuraRequest).mockResolvedValueOnce({ user_wallets: owner ? [{ user_id: owner, provider: 'external' }] : [] });
      const req = mockReq(true);
      req.body.signedChallenge = signedChallenge;
      const res = mockRes();
      await syncWalletHandler(req, res as unknown as Response, vi.fn());
      return res;
    };

    it('asks for a signature the first time', async () => {
      const res = await link(null);
      expect(res).toMatchObject({ statusCode: 403, body: { code: 'WALLET_PROOF_REQUIRED' } });
      expect(hasuraRequest).toHaveBeenCalledOnce();
    });

    it('refuses a signature that does not prove ownership', async () => {
      vi.mocked(provesWalletOwnership).mockResolvedValueOnce(false);
      expect((await link(null, 'forged')).statusCode).toBe(403);
      expect(hasuraRequest).toHaveBeenCalledOnce();
    });

    it('links a proven wallet', async () => {
      vi.mocked(provesWalletOwnership).mockResolvedValueOnce(true);
      expect((await link(null, 'signed')).statusCode).toBe(200);
    });

    it('never touches a wallet linked to another account', async () => {
      expect(await link('someone-else', 'signed')).toMatchObject({ statusCode: 409, body: { code: 'WALLET_ALREADY_LINKED' } });
      expect(hasuraRequest).toHaveBeenCalledOnce();
    });
  });
});
