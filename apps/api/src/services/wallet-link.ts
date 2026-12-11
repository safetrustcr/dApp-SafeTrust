import { Keypair, WebAuth } from '@stellar/stellar-sdk';
import { networkPassphraseFromEnv } from '../lib/stellar-xdr.js';
import { createSep10Challenge, getSep10Config, verifySep10Challenge, type HorizonAccount, type Sep10Config } from './sep10-auth.js';

/**
 * Proof that the person linking a Stellar wallet controls it: they sign a
 * SEP-10 challenge, which is a transaction that can never be submitted.
 */

let devKeypair: Keypair | undefined;

/** Outside production, SEP-10 works without setup using a key that lasts until restart. */
function walletLinkConfig(env: NodeJS.ProcessEnv = process.env): Sep10Config {
  try {
    return getSep10Config(env);
  } catch (error) {
    if (env.NODE_ENV === 'production') throw error;
    devKeypair ??= Keypair.random();
    return {
      serverKeypair: devKeypair,
      homeDomain: 'localhost',
      webAuthDomain: 'localhost',
      networkPassphrase: networkPassphraseFromEnv(env),
      horizonUrl: (env.STELLAR_HORIZON_URL || 'https://horizon-testnet.stellar.org').replace(/\/+$/, ''),
    };
  }
}

export function createWalletLinkChallenge(address: string): { transaction: string; networkPassphrase: string } {
  const config = walletLinkConfig();
  return { transaction: createSep10Challenge(address, config), networkPassphrase: config.networkPassphrase };
}

/** True when `signedChallenge` proves control of `address`. Throws if Horizon cannot answer. */
export async function provesWalletOwnership(address: string, signedChallenge: string): Promise<boolean> {
  const config = walletLinkConfig();
  const server = config.serverKeypair.publicKey();
  try {
    const { clientAccountID } = WebAuth.readChallengeTx(
      signedChallenge, server, config.networkPassphrase, config.homeDomain, config.webAuthDomain,
    );
    if (clientAccountID !== address) return false;
  } catch {
    return false;
  }

  const response = await fetch(`${config.horizonUrl}/accounts/${address}`, { signal: AbortSignal.timeout(15_000) });
  if (!response.ok && response.status !== 404) throw new Error(`Horizon returned ${response.status}`);
  try {
    if (response.status === 404) {
      // A wallet that was never funded has no signers yet: only its own key counts.
      WebAuth.verifyChallengeTxSigners(
        signedChallenge, server, config.networkPassphrase, [address], config.homeDomain, config.webAuthDomain,
      );
    } else {
      verifySep10Challenge(signedChallenge, await response.json() as HorizonAccount, config);
    }
    return true;
  } catch {
    return false;
  }
}
