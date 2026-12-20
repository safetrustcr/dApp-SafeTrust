import { afterEach, describe, expect, it, vi } from 'vitest';
import { Keypair, Networks, TransactionBuilder } from '@stellar/stellar-sdk';
import { createWalletLinkChallenge, provesWalletOwnership } from '../wallet-link.js';

const wallet = Keypair.random();
const other = Keypair.random();

function signed(address: string, signer: Keypair) {
  const { transaction, networkPassphrase } = createWalletLinkChallenge(address);
  const tx = TransactionBuilder.fromXDR(transaction, networkPassphrase);
  tx.sign(signer);
  return tx.toXDR();
}
const horizon = (status: number, body: unknown = {}) =>
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: status === 200, status, json: async () => body })));
const account = (key: string) => ({ account_id: wallet.publicKey(), thresholds: { low_threshold: 1 }, signers: [{ key, weight: 1, type: 'ed25519_public_key' }] });

describe('provesWalletOwnership', () => {
  afterEach(() => { vi.unstubAllGlobals(); });

  it('uses a testnet challenge', () => {
    expect(createWalletLinkChallenge(wallet.publicKey()).networkPassphrase).toBe(Networks.TESTNET);
  });

  it('accepts the wallet, funded or not', async () => {
    horizon(200, account(wallet.publicKey()));
    expect(await provesWalletOwnership(wallet.publicKey(), signed(wallet.publicKey(), wallet))).toBe(true);
    horizon(404);
    expect(await provesWalletOwnership(wallet.publicKey(), signed(wallet.publicKey(), wallet))).toBe(true);
  });

  it('refuses another signer, funded or not', async () => {
    horizon(200, account(wallet.publicKey()));
    expect(await provesWalletOwnership(wallet.publicKey(), signed(wallet.publicKey(), other))).toBe(false);
    horizon(404);
    expect(await provesWalletOwnership(wallet.publicKey(), signed(wallet.publicKey(), other))).toBe(false);
  });

  it('refuses a challenge for a different wallet, or no challenge at all', async () => {
    horizon(404);
    expect(await provesWalletOwnership(wallet.publicKey(), signed(other.publicKey(), other))).toBe(false);
    expect(await provesWalletOwnership(wallet.publicKey(), createWalletLinkChallenge(wallet.publicKey()).transaction)).toBe(false);
    expect(await provesWalletOwnership(wallet.publicKey(), 'garbage')).toBe(false);
  });

  it('does not decide when Horizon is down', async () => {
    horizon(503);
    await expect(provesWalletOwnership(wallet.publicKey(), signed(wallet.publicKey(), wallet))).rejects.toThrow('503');
  });
});
