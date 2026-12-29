/**
 * Agent wallet links and sessions (#650) through the composed app: the guest
 * links a wallet, the agent signs in, acts within its allow list, and is cut
 * off on revoke. Firebase, Hasura and Horizon are in-memory; SEP-10 is real.
 */
import type { AddressInfo } from 'node:net';
import { Keypair, TransactionBuilder } from '@stellar/stellar-sdk';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { id: string; user_id: string; wallet_address: string; label: string | null; status: string };
const db = vi.hoisted(() => ({
  links: [] as Row[],
  humanWallets: [] as string[],
  lookups: 0,
  down: false,
  beforeLookupReturns: null as null | (() => Promise<void>),
}));

// A "token" is its own claims as JSON, so the claims the API mints are the ones it later reads.
vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({
    verifyIdToken: async (token: string) => JSON.parse(token),
    createCustomToken: async (uid: string, claims: object) => JSON.stringify({ uid, ...claims }),
  }),
}));
vi.mock('../src/services/hasura.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../src/services/hasura.js')>();
  return {
    ...actual,
    hasuraRequest: vi.fn(async (query: string, vars: Record<string, never>) => {
      if (query.includes('query ActiveAgentWalletLink')) {
        db.lookups += 1;
        if (db.down) throw new Error('hasura down');
        const rows = db.links.filter((l) => l.wallet_address === vars.address && l.status === 'active');
        const result = rows.map(({ id, user_id }) => ({ id, user_id }));
        await db.beforeLookupReturns?.();
        return { agent_wallet_links: result };
      }
      if (query.includes('query HumanWallet')) {
        return { user_wallets: db.humanWallets.includes(vars.address) ? [{ id: 'w' }] : [] };
      }
      if (query.includes('query WalletOwner')) {
        return {
          user_wallets: [],
          agent_wallet_links: db.links.filter((l) => l.wallet_address === vars.address && l.status === 'active'),
        };
      }
      if (query.includes('mutation LinkAgentWallet')) {
        const object = vars.object as Omit<Row, 'id' | 'status'>;
        if (db.links.some((l) => l.wallet_address === object.wallet_address && l.status === 'active')) {
          throw new actual.HasuraRequestError('dup', [
            { message: 'Uniqueness violation. duplicate key value', extensions: { code: 'constraint-violation' } },
          ]);
        }
        const row = { ...object, id: crypto.randomUUID(), status: 'active' };
        db.links.push(row);
        return { insert_agent_wallet_links_one: row };
      }
      if (query.includes('query AgentWalletLinks')) {
        return { agent_wallet_links: db.links.filter((l) => l.user_id === vars.userId && l.status === 'active') };
      }
      if (query.includes('mutation RevokeAgentWallet')) {
        const row = db.links.find((l) => l.id === vars.id && l.user_id === vars.userId && l.status === 'active');
        if (row) row.status = 'revoked';
        return { update_agent_wallet_links: { returning: row ? [row] : [] } };
      }
      if (query.includes('query AgentLimits')) return { agent_spending_limits: [] };
      throw new Error(`unexpected Hasura query: ${query}`);
    }),
  };
});

import { createApp } from '../src/app.js';
import { clearAgentLinkCache, LINK_CACHE_TTL_MS } from '../src/services/agent-wallet-links.js';

const ID = '11111111-1111-4111-8111-111111111111';
const realFetch = globalThis.fetch;
const logs: string[] = [];
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let baseUrl: string;
let agent: Keypair;
let guest: string;

async function api(method: string, path: string, token?: string, body?: unknown) {
  const res = await realFetch(`${baseUrl}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, body: (await res.json()) as Record<string, never> };
}
function sign(transaction: string, passphrase: string, signer: Keypair) {
  const tx = TransactionBuilder.fromXDR(transaction, passphrase);
  tx.sign(signer);
  return tx.toXDR();
}
async function linkProof(token: string, signer = agent) {
  const { body } = await api('POST', '/api/agent/wallets/challenge', token, { wallet_address: agent.publicKey() });
  return sign(body.transaction, body.network_passphrase, signer);
}
async function link(token: string, signed_transaction: string) {
  return api('POST', '/api/agent/wallets', token, { wallet_address: agent.publicKey(), signed_transaction, label: ' Bot ' });
}
async function signInProof() {
  const { body } = await api('POST', '/api/auth/wallet/challenge', undefined, { address: agent.publicKey() });
  return sign(body.transaction, body.networkPassphrase, agent);
}
async function signIn(): Promise<string> {
  const res = await api('POST', '/api/auth/wallet/verify', undefined, { signedTransaction: await signInProof() });
  expect(res.status).toBe(200);
  return res.body.customToken;
}
const linkAndSignIn = async () => {
  const linked = await link(guest, await linkProof(guest));
  expect(linked.status).toBe(201);
  return { linkId: linked.body.id as string, token: await signIn() };
};

beforeAll(async () => {
  vi.stubEnv('SEP10_SIGNING_SEED', Keypair.random().secret());
  vi.stubEnv('SEP10_HOME_DOMAIN', 'safetrust.test');
  vi.stubEnv('SEP10_WEB_AUTH_DOMAIN', 'auth.safetrust.test');
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  vi.unstubAllEnvs();
  await new Promise<void>((resolve) => server.close(() => resolve()));
});
beforeEach(() => {
  agent = Keypair.random();
  // A fresh uid per test keeps the per-guest rate limit out of the way.
  guest = JSON.stringify({ uid: `guest-${crypto.randomUUID()}` });
  Object.assign(db, { links: [], humanWallets: [], lookups: 0, down: false, beforeLookupReturns: null });
  clearAgentLinkCache();
  logs.length = 0;
  for (const level of ['log', 'info', 'warn', 'error'] as const) {
    vi.spyOn(console, level).mockImplementation((...args) => void logs.push(JSON.stringify(args)));
  }
  vi.stubGlobal('fetch', vi.fn(async (url: string) => {
    const address = url.split('/accounts/')[1];
    return Response.json({
      account_id: address,
      thresholds: { low_threshold: 1 },
      signers: [{ key: address, weight: 1, type: 'ed25519_public_key' }],
    });
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('linking', () => {
  it('links, lists and revokes the guest\'s agent wallet', async () => {
    const linked = await link(guest, await linkProof(guest));
    expect(linked.status).toBe(201);
    expect(linked.body).toMatchObject({ wallet_address: agent.publicKey(), label: 'Bot', status: 'active' });
    expect((await api('GET', '/api/agent/wallets', guest)).body.wallets).toHaveLength(1);
    expect((await api('DELETE', `/api/agent/wallets/${linked.body.id}`, guest)).status).toBe(200);
    expect((await api('GET', '/api/agent/wallets', guest)).body.wallets).toHaveLength(0);
  });

  it('refuses a sign-in signature for linking, and a link signature for sign-in', async () => {
    expect((await link(guest, await signInProof())).status).toBe(403);
    const signedTransaction = await linkProof(guest);
    expect((await api('POST', '/api/auth/wallet/verify', undefined, { signedTransaction })).status).toBe(401);
  });

  it('refuses a proof issued to another guest or signed by another wallet', async () => {
    const other = JSON.stringify({ uid: 'other-guest' });
    expect((await link(other, await linkProof(guest))).status).toBe(403);
    expect((await link(guest, await linkProof(guest, Keypair.random()))).status).toBe(403);
    expect(db.links).toHaveLength(0);
  });

  it("refuses a person's own wallet, and one that is already linked", async () => {
    db.humanWallets = [agent.publicKey()];
    expect((await link(guest, await linkProof(guest))).status).toBe(409);
    db.humanWallets = [];
    expect((await link(guest, await linkProof(guest))).status).toBe(201);
    expect((await link(guest, await linkProof(guest))).status).toBe(409);
  });

  it('refuses to register a linked agent wallet as a personal wallet', async () => {
    await link(guest, await linkProof(guest));
    const res = await api('POST', '/api/auth/sync-wallet', guest, { walletAddress: agent.publicKey(), chainType: 'STELLAR' });
    expect(res).toMatchObject({ status: 409, body: { code: 'WALLET_IS_AGENT_WALLET' } });
  });

  it('does not revoke another guest\'s link', async () => {
    const { linkId, token } = await linkAndSignIn();
    const other = JSON.stringify({ uid: 'other-guest' });
    expect((await api('DELETE', `/api/agent/wallets/${linkId}`, other)).status).toBe(404);
    expect((await api('GET', '/api/agent/limits', token)).status).toBe(200);
  });
});

describe('agent sessions', () => {
  it('signs an unlinked wallet in as its own user, as before', async () => {
    const claims = JSON.parse(await signIn());
    expect(claims).toMatchObject({ walletAddress: agent.publicKey(), authProvider: 'stellar' });
    expect(claims.actor).toBeUndefined();
  });

  it('never mints a token carrying the guest uid', async () => {
    const claims = JSON.parse((await linkAndSignIn()).token);
    expect(claims).toMatchObject({ actor: 'agent', wallet: agent.publicKey() });
    expect(claims.uid).toMatch(/^stellar_/);
    expect(JSON.stringify(claims)).not.toContain(JSON.parse(guest).uid);
  });

  it.each([
    ['POST', `/api/agent/approvals/${ID}/approve`],
    ['POST', `/api/agent/approvals/${ID}/decline`],
    ['POST', `/api/agent/approvals/${ID}/confirm`],
    ['PUT', '/api/agent/limits'],
    ['GET', '/api/agent/activity'],
    ['GET', '/api/agent/wallets'],
    ['POST', '/api/agent/wallets/challenge'],
    ['DELETE', `/api/agent/wallets/${ID}`],
    ['POST', '/api/escrow/fund'],
    ['POST', '/api/escrow/send-transaction'],
    ['POST', '/api/auth/sync-wallet'],
    ['POST', '/api/auth/sync-user'],
    ['GET', '/api/escrow/status-stream?contractId=C1'],
  ])('refuses %s %s', async (method, path) => {
    const { token } = await linkAndSignIn();
    expect((await api(method, path, token, method === 'GET' ? undefined : {})).status).toBe(403);
  });

  it('returns 401 on the next request after revoking, even when cached', async () => {
    const { linkId, token } = await linkAndSignIn();
    expect((await api('GET', '/api/agent/limits', token)).status).toBe(200);
    await api('DELETE', `/api/agent/wallets/${linkId}`, guest);
    expect((await api('GET', '/api/agent/limits', token)).status).toBe(401);
  });

  it('does not cache a link revoked while its lookup was in flight', async () => {
    const { linkId, token } = await linkAndSignIn();
    db.beforeLookupReturns = async () => {
      db.beforeLookupReturns = null;
      await api('DELETE', `/api/agent/wallets/${linkId}`, guest);
    };
    await api('GET', '/api/agent/limits', token);
    expect((await api('GET', '/api/agent/limits', token)).status).toBe(401);
  });

  it('notices a revoke made elsewhere within 60 seconds', async () => {
    const { token } = await linkAndSignIn();
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(LINK_CACHE_TTL_MS).toBeLessThanOrEqual(60_000);
    db.lookups = 0;
    await api('GET', '/api/agent/limits', token);
    await api('GET', '/api/agent/limits', token);
    expect(db.lookups).toBe(1);
    db.links[0].status = 'revoked';
    vi.setSystemTime(Date.now() + 60_000);
    expect((await api('GET', '/api/agent/limits', token)).status).toBe(401);
  });

  it('fails closed when the link cannot be checked', async () => {
    const { token } = await linkAndSignIn();
    db.down = true;
    expect((await api('GET', '/api/agent/limits', token)).status).toBe(503);
    const res = await api('POST', '/api/auth/wallet/verify', undefined, { signedTransaction: await signInProof() });
    expect(res.status).toBe(500);
  });

  it('keeps tokens and signatures out of the logs', async () => {
    const proof = await linkProof(guest);
    await link(guest, proof);
    const token = await signIn();
    await api('GET', '/api/agent/limits', token);
    await link(guest, 'not-a-transaction');
    const all = logs.join('\n');
    expect(all).toContain('[agent/wallets] linked');
    expect(all).not.toContain(proof);
    expect(all).not.toContain(JSON.stringify(token).slice(1, -1));
  });
});
