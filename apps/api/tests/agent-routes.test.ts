/**
 * Agent routes through the composed app: a placeholder router mounted ahead of
 * the real ones once answered approvals, limits and activity without auth.
 */
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

vi.mock('firebase-admin/auth', () => ({
  getAuth: () => ({ verifyIdToken: async () => ({ uid: 'guest-1' }) }),
}));
vi.mock('../src/services/hasura.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  hasuraRequest: vi.fn(async (query: string) => {
    if (query.includes('query AgentLimits')) {
      return {
        agent_spending_limits: [
          { max_per_call: '0.5', session_budget: '1', max_deposit: '50', asset_code: 'USDC', updated_at: '2026-01-01T00:00:00Z' },
        ],
      };
    }
    throw new Error(`unexpected Hasura query: ${query}`);
  }),
}));

import { createApp } from '../src/app.js';

const ID = '550e8400-e29b-41d4-a716-446655440000';
const headers = { Authorization: 'Bearer token' };
let server: ReturnType<ReturnType<typeof createApp>['listen']>;
let baseUrl: string;

beforeAll(async () => {
  server = createApp().listen(0);
  await new Promise<void>((resolve) => server.once('listening', resolve));
  baseUrl = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
afterAll(async () => {
  await new Promise<void>((resolve) => server.close(() => resolve()));
});

describe('agent routes', () => {
  it.each([
    ['GET', '/approvals'],
    ['GET', `/approvals/${ID}`],
    ['POST', `/approvals/${ID}/decline`],
    ['GET', '/limits'],
    ['PUT', '/limits'],
    ['GET', '/activity'],
    ['GET', '/wallets'],
    ['DELETE', `/wallets/${ID}`],
  ])('%s /api/agent%s requires sign-in', async (method, path) => {
    const res = await fetch(`${baseUrl}/api/agent${path}`, { method });
    expect(res.status).toBe(401);
  });

  it('serves the stored spending limits', async () => {
    const res = await fetch(`${baseUrl}/api/agent/limits`, { headers });
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ max_per_call: '0.5000000', max_deposit: '50.0000000' });
  });

  it('never reports a wallet as revoked while revoking is not implemented', async () => {
    const res = await fetch(`${baseUrl}/api/agent/wallets/${ID}`, { method: 'DELETE', headers });
    expect(res.status).toBe(501);
  });

  it('does not issue an x402 challenge the API cannot settle', async () => {
    const res = await fetch(`${baseUrl}/api/v1/bookings/hold`, { method: 'POST' });
    expect(res.status).toBe(501);
    expect(res.headers.get('payment-required')).toBeNull();
  });
});
