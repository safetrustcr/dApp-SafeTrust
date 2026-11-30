import { signTransaction } from '@stellar/freighter-api';
import type { PollarClient } from '@pollar/core';
import { getWalletKit } from '@/components/auth/wallet/constants/wallet-kit.constant';
import { WalletRejectedError } from './errors';

export type WalletProvider = 'freighter' | 'wallets-kit' | 'pollar';

export interface WalletSigner {
  sign(unsignedXdr: string, opts: { address: string; networkPassphrase: string }): Promise<string>;
}

export type PollarSignClient = Pick<PollarClient, 'signTx'>;

const REJECTION_MESSAGE_PATTERN = /cancel|declin|reject|denied|user refused/i;
const REJECTION_CODE_PATTERN = /user_?reject|user_?cancel|cancel|declin|reject|denied/i;

let activePollarClient: PollarSignClient | null = null;

/** Register the authenticated PollarClient instance from PollarProvider. */
export function setPollarClient(client: PollarSignClient | null): void {
  activePollarClient = client;
}

function isRejectionMessage(message: string): boolean {
  return REJECTION_MESSAGE_PATTERN.test(message);
}

/** Normalize SDK cancellation while preserving other signing failures for callers. */
async function signedXdr(call: () => Promise<{ signedTxXdr?: string; error?: unknown }>): Promise<string> {
  try {
    const result = await call();
    if (result.error) throw result.error;
    if (!result.signedTxXdr) throw new WalletRejectedError();
    return result.signedTxXdr;
  } catch (error) {
    if (error instanceof WalletRejectedError) throw error;
    const message = error instanceof Error
      ? error.message
      : typeof error === 'object' && error !== null && 'message' in error
        ? String(error.message)
        : String(error);
    if (isRejectionMessage(message)) {
      throw new WalletRejectedError();
    }
    throw error;
  }
}

export const freighterSigner: WalletSigner = {
  sign: (xdr, opts) => signedXdr(() => signTransaction(xdr, opts)),
};

export const walletsKitSigner: WalletSigner = {
  sign: (xdr, opts) => signedXdr(() => getWalletKit().signTransaction(xdr, opts)),
};

export const pollarSigner: WalletSigner = {
  sign: async (xdr) => {
    if (!activePollarClient) {
      throw new Error('Pollar wallet is not configured or connected');
    }
    try {
      // apps/api/src/lib/stellar-xdr.ts (parseTransaction) accepts and unwraps
      // fee-bump envelopes, so signTx is called without skipSponsorship to keep
      // fee sponsorship enabled by default.
      const outcome = await activePollarClient.signTx(xdr);
      if (outcome.status === 'signed') {
        if (!outcome.signedXdr) throw new WalletRejectedError();
        return outcome.signedXdr;
      }
      if (outcome.status === 'cosign_pending') {
        throw new Error('Pollar transaction cosign approval is pending');
      }
      const isRejected =
        (typeof outcome.code === 'string' && REJECTION_CODE_PATTERN.test(outcome.code)) ||
        (typeof outcome.details === 'string' && isRejectionMessage(outcome.details)) ||
        (typeof outcome.message === 'string' && isRejectionMessage(outcome.message));
      if (isRejected) {
        throw new WalletRejectedError();
      }
      const message = outcome.message || outcome.details || outcome.code || 'Pollar signing failed';
      throw new Error(message);
    } catch (error) {
      if (error instanceof WalletRejectedError) throw error;
      const message = error instanceof Error
        ? error.message
        : typeof error === 'object' && error !== null && 'message' in error
          ? String(error.message)
          : String(error);
      if (isRejectionMessage(message)) {
        throw new WalletRejectedError();
      }
      throw error;
    }
  },
};

const signers: Record<WalletProvider, WalletSigner> = {
  freighter: freighterSigner,
  'wallets-kit': walletsKitSigner,
  pollar: pollarSigner,
};

/** Return the requested adapter; unsupported providers never invoke a different SDK. */
export function signerFor(provider: WalletProvider): WalletSigner {
  const signer = signers[provider];
  if (!signer) throw new Error('No supported wallet connected to sign transaction');
  return signer;
}
