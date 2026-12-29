import { createHash } from 'node:crypto';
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
  return provesOwnership(address, signedChallenge, walletLinkConfig(), null);
}

/**
 * Agent links (#650) use their own SEP-10 home domain, which is part of what the
 * wallet signs: a sign-in or sync-wallet signature cannot link an agent, and an
 * agent-link signature cannot sign in.
 */
function agentLinkConfig(): Sep10Config {
  const config = walletLinkConfig();
  return { ...config, homeDomain: `agent-link.${config.homeDomain}` };
}

/** Ties a challenge to one guest, so no other account can use the signature. */
function guestMemo(uid: string): string {
  return createHash('sha256').update(uid).digest().readBigUInt64BE().toString();
}

export function createAgentLinkChallenge(address: string, uid: string): { transaction: string; networkPassphrase: string } {
  const config = agentLinkConfig();
  return {
    transaction: createSep10Challenge(address, config, guestMemo(uid)),
    networkPassphrase: config.networkPassphrase,
  };
}

/** True when `address` signed an agent-link challenge issued for this guest. Throws if Horizon cannot answer. */
export async function provesAgentWalletOwnership(address: string, signedChallenge: string, uid: string): Promise<boolean> {
  return provesOwnership(address, signedChallenge, agentLinkConfig(), guestMemo(uid));
}

async function provesOwnership(
  address: string,
  signedChallenge: string,
  config: Sep10Config,
  expectedMemo: string | null,
): Promise<boolean> {
  const server = config.serverKeypair.publicKey();
  try {
    const { clientAccountID, memo } = WebAuth.readChallengeTx(
      signedChallenge, server, config.networkPassphrase, config.homeDomain, config.webAuthDomain,
    );
    if (clientAccountID !== address) return false;
    if (expectedMemo !== null && memo !== expectedMemo) return false;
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
