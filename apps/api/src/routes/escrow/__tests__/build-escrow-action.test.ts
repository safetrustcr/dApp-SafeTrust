import { beforeEach, describe, expect, it, vi } from 'vitest';
import { Account, Asset, Keypair, Networks, Operation, TransactionBuilder } from '@stellar/stellar-sdk';

vi.mock('../../../services/escrow-authz.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../services/escrow-authz.js')>();
  return { ...actual, authorizeEscrowAction: vi.fn() };
});
vi.mock('../../../services/pending-actions.js', () => ({
  expirePendingAction: vi.fn(),
  expireStaleActions: vi.fn(),
  findLiveAction: vi.fn(),
  insertPendingAction: vi.fn(),
  isExpired: (row: { expires_at: string }) => new Date(row.expires_at).getTime() <= Date.now(),
}));
vi.mock('../../../services/trustlesswork.js', () => ({ trustlessWorkRequest: vi.fn() }));

import { authorizeEscrowAction, EscrowAccessError } from '../../../services/escrow-authz.js';
import { expirePendingAction, findLiveAction, insertPendingAction } from '../../../services/pending-actions.js';
import { trustlessWorkRequest } from '../../../services/trustlesswork.js';
import { buildEscrowAction } from '../build-escrow-action.js';
import { transactionHash, NETWORK_PASSPHRASE } from '../../../lib/stellar-xdr.js';

const GUEST = Keypair.random().publicKey();
const escrow = {
  id: 'e1',
  engagement_id: 'eng-1',
  contract_id: 'CCONTRACT',
  sender_address: GUEST,
  receiver_address: Keypair.random().publicKey(),
  amount: 950,
  status: 'funded',
};

function unsignedXdr() {
  return new TransactionBuilder(new Account(GUEST, '1'), { fee: '100', networkPassphrase: Networks.TESTNET })
    .addOperation(Operation.payment({ destination: Keypair.random().publicKey(), asset: Asset.native(), amount: '1' }))
    .setTimeout(300)
    .build()
    .toXDR();
}

const request = vi.fn(({ signer }: { signer: string }) => ({
  path: '/escrow/single-release/release-funds',
  body: { contractId: 'CCONTRACT', releaseSigner: signer },
  payload: { releaseSigner: signer },
}));

beforeEach(() => {
  vi.mocked(authorizeEscrowAction).mockReset();
  vi.mocked(expirePendingAction).mockReset();
  vi.mocked(findLiveAction).mockReset();
  vi.mocked(insertPendingAction).mockReset();
  vi.mocked(trustlessWorkRequest).mockReset();
  request.mockClear();
});

describe('buildEscrowAction', () => {
  it('records the built XDR under its hash with server-derived signer and payload', async () => {
    const xdr = unsignedXdr();
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue(null);
    vi.mocked(trustlessWorkRequest).mockResolvedValue({ unsignedTransaction: xdr });
    vi.mocked(insertPendingAction).mockImplementation(async (row) => ({
      ...row,
      id: 'pa-1',
      status: 'built',
      created_at: '',
      expires_at: row.expires_at.toISOString(),
      submitted_at: null,
      confirmed_at: null,
    }) as never);

    const result = await buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'release_funds', request });

    expect(result).toMatchObject({
      pendingActionId: 'pa-1',
      unsignedXdr: xdr,
      networkPassphrase: NETWORK_PASSPHRASE,
      txHash: transactionHash(xdr),
      reused: false,
    });
    expect(insertPendingAction).toHaveBeenCalledWith(
      expect.objectContaining({
        tx_hash: transactionHash(xdr),
        built_for_uid: 'uid-guest',
        signer_address: GUEST,
        action: 'release_funds',
        payload: { releaseSigner: GUEST },
      }),
    );
  });

  it('returns the existing unexpired XDR instead of building again', async () => {
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue({
      id: 'pa-1',
      engagement_id: 'eng-1',
      contract_id: 'CCONTRACT',
      unsigned_xdr: 'EXISTING',
      tx_hash: 'h',
      built_for_uid: 'uid-guest',
      status: 'built',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    } as never);

    const result = await buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'release_funds', request });

    expect(result).toMatchObject({ unsignedXdr: 'EXISTING', reused: true, networkPassphrase: NETWORK_PASSPHRASE });
    expect(trustlessWorkRequest).not.toHaveBeenCalled();
  });

  it('reports the verifier network for a replay even when the browser uses another network', async () => {
    vi.resetModules();
    vi.stubEnv('STELLAR_NETWORK_PASSPHRASE', 'Custom server signing network');
    try {
      const { buildEscrowAction: build } = await import('../build-escrow-action.js');
      vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
      vi.mocked(findLiveAction).mockResolvedValue({
        id: 'pa-network', unsigned_xdr: 'EXISTING', tx_hash: 'h',
        engagement_id: 'eng-1', built_for_uid: 'uid-guest', status: 'built',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      } as never);
      const result = await build({ uid: 'uid-guest', engagementId: 'eng-1', action: 'release_funds', request });
      expect(result.networkPassphrase).toBe('Custom server signing network');
      expect(trustlessWorkRequest).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllEnvs();
      vi.resetModules();
    }
  });

  it('409 while the same action is submitted and awaiting confirmation', async () => {
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue({
      built_for_uid: 'uid-guest',
      status: 'submitted',
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    } as never);
    await expect(
      buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'release_funds', request }),
    ).rejects.toMatchObject({ status: 409 });
  });

  it('authorization failure maps to the same HTTP status and never calls Trustless Work', async () => {
    vi.mocked(authorizeEscrowAction).mockRejectedValue(new EscrowAccessError(403, 'WALLET_NOT_AUTHORIZED', 'no'));
    await expect(
      buildEscrowAction({ uid: 'uid-host', engagementId: 'eng-1', action: 'release_funds', request }),
    ).rejects.toMatchObject({ status: 403, code: 'WALLET_NOT_AUTHORIZED' });
    expect(trustlessWorkRequest).not.toHaveBeenCalled();
    expect(request).not.toHaveBeenCalled();
  });

  it('409 when the escrow has no contract yet', async () => {
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow: { ...escrow, contract_id: null }, roles: {} as never });
    await expect(
      buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'fund', request }),
    ).rejects.toMatchObject({ status: 409, code: 'ESCROW_NOT_DEPLOYED' });
  });

  it('502 retryable when Trustless Work returns no XDR', async () => {
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue(null);
    vi.mocked(trustlessWorkRequest).mockResolvedValue({});
    await expect(
      buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'release_funds', request }),
    ).rejects.toMatchObject({ status: 502 });
    expect(insertPendingAction).not.toHaveBeenCalled();
  });

  it('invalidates and rebuilds a built action when requestHash differs (e.g. changed newEvidence)', async () => {
    const xdr = unsignedXdr();
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue({
      id: 'pa-old',
      engagement_id: 'eng-1',
      contract_id: 'CCONTRACT',
      unsigned_xdr: 'OLD_XDR',
      tx_hash: 'old-hash',
      built_for_uid: 'uid-guest',
      status: 'built',
      payload: { milestoneIndex: 0, _requestHash: 'hash-note-1' },
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    } as never);
    vi.mocked(trustlessWorkRequest).mockResolvedValue({ unsignedTransaction: xdr });
    vi.mocked(insertPendingAction).mockImplementation(async (row) => ({
      ...row,
      id: 'pa-new',
      status: 'built',
      created_at: '',
      expires_at: row.expires_at.toISOString(),
      submitted_at: null,
      confirmed_at: null,
    }) as never);

    const result = await buildEscrowAction({
      uid: 'uid-guest',
      engagementId: 'eng-1',
      action: 'mark_milestone_completed',
      requestHash: 'hash-note-2',
      request,
    });

    expect(expirePendingAction).toHaveBeenCalledWith('pa-old');
    expect(trustlessWorkRequest).toHaveBeenCalledTimes(1);
    expect(insertPendingAction).toHaveBeenCalledWith(
      expect.objectContaining({
        payload: expect.objectContaining({ _requestHash: 'hash-note-2' }),
      }),
    );
    expect(result).toMatchObject({ pendingActionId: 'pa-new', unsignedXdr: xdr, reused: false });
  });

  it('reuses a built action when requestHash matches (identical retry)', async () => {
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue({
      id: 'pa-same',
      engagement_id: 'eng-1',
      contract_id: 'CCONTRACT',
      unsigned_xdr: 'SAME_XDR',
      tx_hash: 'same-hash',
      built_for_uid: 'uid-guest',
      status: 'built',
      payload: { milestoneIndex: 0, _requestHash: 'hash-note-1' },
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    } as never);

    const result = await buildEscrowAction({
      uid: 'uid-guest',
      engagementId: 'eng-1',
      action: 'mark_milestone_completed',
      requestHash: 'hash-note-1',
      request,
    });

    expect(expirePendingAction).not.toHaveBeenCalled();
    expect(trustlessWorkRequest).not.toHaveBeenCalled();
    expect(result).toMatchObject({ pendingActionId: 'pa-same', unsignedXdr: 'SAME_XDR', reused: true });
  });

  it('rebuilds when a request without a statement finds an action that stored one', async () => {
    const xdr = unsignedXdr();
    vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
    vi.mocked(findLiveAction).mockResolvedValue({
      id: 'pa-with-statement',
      engagement_id: 'eng-1',
      contract_id: 'CCONTRACT',
      unsigned_xdr: 'OLD_XDR',
      tx_hash: 'old-hash',
      built_for_uid: 'uid-guest',
      status: 'built',
      payload: { signer: GUEST, _requestHash: 'statement-hash' },
      expires_at: new Date(Date.now() + 60_000).toISOString(),
    } as never);
    vi.mocked(trustlessWorkRequest).mockResolvedValue({ unsignedTransaction: xdr });
    vi.mocked(insertPendingAction).mockImplementation(async (row) => ({
      ...row,
      id: 'pa-plain',
      status: 'built',
      created_at: '',
      expires_at: row.expires_at.toISOString(),
      submitted_at: null,
      confirmed_at: null,
    }) as never);

    const result = await buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'dispute', request });

    expect(expirePendingAction).toHaveBeenCalledWith('pa-with-statement');
    expect(result).toMatchObject({ pendingActionId: 'pa-plain', reused: false });
  });

  describe('concurrent build that loses the insert race', () => {
    const winner = (hash?: string) =>
      ({
        id: 'pa-winner',
        engagement_id: 'eng-1',
        contract_id: 'CCONTRACT',
        unsigned_xdr: 'WINNER_XDR',
        tx_hash: 'winner-hash',
        built_for_uid: 'uid-guest',
        status: 'built',
        payload: hash === undefined ? { signer: GUEST } : { signer: GUEST, _requestHash: hash },
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      }) as never;

    beforeEach(() => {
      vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
      vi.mocked(trustlessWorkRequest).mockResolvedValue({ unsignedTransaction: unsignedXdr() });
      vi.mocked(insertPendingAction).mockRejectedValue(new Error('duplicate key value violates unique constraint'));
    });

    it('409 instead of returning a winner built from a different statement', async () => {
      vi.mocked(findLiveAction).mockResolvedValueOnce(null).mockResolvedValueOnce(winner('statement-hash'));
      await expect(
        buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'dispute', request }),
      ).rejects.toMatchObject({ status: 409, code: 'ACTION_IN_FLIGHT' });
    });

    it('reuses the winner when both requests carry the same hash', async () => {
      vi.mocked(findLiveAction).mockResolvedValueOnce(null).mockResolvedValueOnce(winner('statement-hash'));
      const result = await buildEscrowAction({
        uid: 'uid-guest',
        engagementId: 'eng-1',
        action: 'dispute',
        request,
        requestHash: 'statement-hash',
      });
      expect(result).toMatchObject({ unsignedXdr: 'WINNER_XDR', reused: true });
    });

    it('reuses the winner when neither request carries a hash', async () => {
      vi.mocked(findLiveAction).mockResolvedValueOnce(null).mockResolvedValueOnce(winner());
      const result = await buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action: 'release_funds', request });
      expect(result).toMatchObject({ unsignedXdr: 'WINNER_XDR', reused: true });
    });
  });

  it.each(['fund', 'release_funds', 'dispute'] as const)(
    'keeps existing reuse behaviour unchanged for %s without requestHash',
    async (action) => {
      vi.mocked(authorizeEscrowAction).mockResolvedValue({ signer: GUEST, escrow, roles: {} as never });
      vi.mocked(findLiveAction).mockResolvedValue({
        id: `pa-${action}`,
        engagement_id: 'eng-1',
        contract_id: 'CCONTRACT',
        unsigned_xdr: `EXISTING_${action}`,
        tx_hash: `hash-${action}`,
        built_for_uid: 'uid-guest',
        status: 'built',
        payload: {},
        expires_at: new Date(Date.now() + 60_000).toISOString(),
      } as never);

      const result = await buildEscrowAction({ uid: 'uid-guest', engagementId: 'eng-1', action, request });

      expect(expirePendingAction).not.toHaveBeenCalled();
      expect(trustlessWorkRequest).not.toHaveBeenCalled();
      expect(result).toMatchObject({ unsignedXdr: `EXISTING_${action}`, reused: true });
    },
  );
});
