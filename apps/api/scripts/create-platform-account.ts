/**
 * Create the platform Stellar account escrows need on TESTNET (#550):
 * a fresh keypair, funded by Friendbot, with a USDC trustline. The platform
 * account receives platform fees and is every escrow's dispute resolver, so
 * the API refuses to deploy escrows until PLATFORM_STELLAR_ADDRESS is set.
 *
 *   pnpm --filter @safetrust/api exec tsx scripts/create-platform-account.ts
 *   pnpm --filter @safetrust/api exec tsx scripts/create-platform-account.ts --write-env
 *
 * --write-env  puts the PUBLIC address in apps/api/.env as PLATFORM_STELLAR_ADDRESS.
 *              It refuses to replace a real address that is already there
 *              unless --force is also given.
 *
 * The secret key is printed once and never written to disk: store it in a
 * password manager. The API only needs the public address.
 *
 * Reads from apps/api/.env: USDC_TRUSTLINE_ADDRESS (required),
 * STELLAR_NETWORK_PASSPHRASE and STELLAR_HORIZON_URL (testnet by default).
 */
import 'dotenv/config';
import { parse } from 'dotenv';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  Asset,
  BASE_FEE,
  Horizon,
  Keypair,
  Networks,
  Operation,
  StrKey,
  TransactionBuilder,
} from '@stellar/stellar-sdk';

declare const process: {
  argv: string[];
  env: Record<string, string | undefined>;
  stdout: { write(text: string): boolean };
  cwd(): string;
  exit(code?: number): never;
};

const FRIENDBOT_URL = 'https://friendbot.stellar.org';
const DEFAULT_HORIZON = 'https://horizon-testnet.stellar.org';
const ENV_KEY = 'PLATFORM_STELLAR_ADDRESS';

const args = new Set(process.argv.slice(2));
const writeEnv = args.has('--write-env');
const force = args.has('--force');

function fail(message: string): never {
  console.error(`\n✖ ${message}`);
  process.exit(1);
}

function readConfig() {
  const passphrase = process.env.STELLAR_NETWORK_PASSPHRASE?.trim() || Networks.TESTNET;
  if (passphrase !== Networks.TESTNET) {
    fail(
      'This script only runs on Stellar TESTNET (Friendbot does not exist on mainnet).\n' +
        `  STELLAR_NETWORK_PASSPHRASE is "${passphrase}".\n` +
        '  For mainnet, create and fund the platform account yourself.',
    );
  }

  const usdcIssuer = process.env.USDC_TRUSTLINE_ADDRESS?.trim();
  if (!usdcIssuer || !StrKey.isValidEd25519PublicKey(usdcIssuer)) {
    fail('USDC_TRUSTLINE_ADDRESS is missing or not a valid G-address in apps/api/.env.');
  }

  const horizonUrl = process.env.STELLAR_HORIZON_URL?.trim() || DEFAULT_HORIZON;
  if (/horizon\.stellar\.org/.test(horizonUrl) && !/testnet/.test(horizonUrl)) {
    fail(`STELLAR_HORIZON_URL points at mainnet (${horizonUrl}); use the testnet Horizon.`);
  }

  return { passphrase, usdcIssuer, horizonUrl };
}

/**
 * Whether .env already holds a real platform address (not empty or a
 * placeholder), read the way dotenv reads it: quotes and inline comments
 * removed, and the last assignment wins.
 */
function existingAddress(envText: string): string | null {
  const value = parse(envText)[ENV_KEY]?.trim() ?? '';
  return StrKey.isValidEd25519PublicKey(value) ? value : null;
}

/**
 * .env with exactly one assignment of the platform address, where the first
 * one was. dotenv keeps the last assignment, so every other one is removed.
 */
function withAddress(envText: string, address: string): string {
  const line = `${ENV_KEY}=${address}`;
  const assignment = new RegExp(`^[ \\t]*(?:export[ \\t]+)?${ENV_KEY}[ \\t]*=.*$`);
  const lines = envText.split(/\r?\n/);
  let written = false;
  const kept = lines.flatMap((current) => {
    if (!assignment.test(current)) return [current];
    if (written) return [];
    written = true;
    return [line];
  });
  if (written) return kept.join('\n');
  return `${envText.replace(/\n?$/, '\n')}${line}\n`;
}

function envPath() {
  return resolve(process.cwd(), '.env');
}

async function fundWithFriendbot(address: string) {
  const response = await fetch(`${FRIENDBOT_URL}?addr=${encodeURIComponent(address)}`);
  if (!response.ok) {
    fail(`Friendbot could not fund the account (HTTP ${response.status}). Try again in a minute.`);
  }
}

async function addUsdcTrustline(
  server: Horizon.Server,
  keypair: Keypair,
  usdcIssuer: string,
  passphrase: string,
) {
  const account = await server.loadAccount(keypair.publicKey());
  const transaction = new TransactionBuilder(account, {
    fee: BASE_FEE,
    networkPassphrase: passphrase,
  })
    .addOperation(Operation.changeTrust({ asset: new Asset('USDC', usdcIssuer) }))
    .setTimeout(60)
    .build();
  transaction.sign(keypair);
  await server.submitTransaction(transaction);
}

async function hasUsdcTrustline(server: Horizon.Server, address: string, usdcIssuer: string) {
  const account = await server.loadAccount(address);
  return account.balances.some(
    (balance) =>
      'asset_code' in balance &&
      balance.asset_code === 'USDC' &&
      'asset_issuer' in balance &&
      balance.asset_issuer === usdcIssuer,
  );
}

async function main() {
  const { passphrase, usdcIssuer, horizonUrl } = readConfig();

  // Check before creating anything, so a refused --write-env wastes no account.
  let envText = '';
  if (writeEnv) {
    try {
      envText = readFileSync(envPath(), 'utf8');
    } catch {
      fail(`--write-env: no .env found at ${envPath()}. Run from apps/api.`);
    }
    const current = existingAddress(envText);
    if (current && !force) {
      fail(
        `${ENV_KEY} is already set to ${current}.\n` +
          '  Re-run with --write-env --force to replace it.',
      );
    }
  }

  const server = new Horizon.Server(horizonUrl);
  const keypair = Keypair.random();
  const address = keypair.publicKey();

  console.log('Creating the SafeTrust platform account on Stellar TESTNET');
  console.log(`  Horizon:     ${horizonUrl}`);
  console.log(`  USDC issuer: ${usdcIssuer}\n`);

  // Shown before any network call: if a later step fails, the funded account
  // stays reachable. Running again would create a different account.
  console.log('Public address (safe to share):');
  console.log(`  ${address}`);
  console.log('\nSecret key: shown ONCE, never saved. Store it in a password manager now.');
  console.log('Do not put it in .env, commit it, or paste it anywhere public.');
  console.log(`  ${keypair.secret()}\n`);

  process.stdout.write('1/3 Funding with Friendbot… ');
  await fundWithFriendbot(address);
  console.log('done');

  process.stdout.write('2/3 Adding the USDC trustline… ');
  await addUsdcTrustline(server, keypair, usdcIssuer, passphrase);
  console.log('done');

  process.stdout.write('3/3 Verifying on Horizon… ');
  if (!(await hasUsdcTrustline(server, address, usdcIssuer))) {
    fail('The account exists but Horizon shows no USDC trustline yet. Check the issuer.');
  }
  console.log('done\n');

  if (writeEnv) {
    writeFileSync(envPath(), withAddress(envText, address));
    console.log(`✔ Wrote ${ENV_KEY} to ${envPath()} (public address only).`);
  } else {
    console.log(`Add this to apps/api/.env:\n\n  ${ENV_KEY}=${address}\n`);
  }

  console.log('\nThen restart the API so it picks up the new address.');
}

main().catch((error: unknown) => {
  const detail =
    (error as { response?: { data?: { extras?: { result_codes?: unknown } } } })?.response?.data
      ?.extras?.result_codes ?? error;
  console.error('\n✖ Failed:', detail);
  process.exit(1);
});
