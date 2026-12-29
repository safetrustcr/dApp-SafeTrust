import { beforeEach, describe, expect, it, vi } from 'vitest';

const { auth } = vi.hoisted(() => ({
  auth: { currentUser: null as { getIdToken: () => Promise<string> } | null },
}));
vi.mock('@/lib/firebase', () => ({ auth }));

import { getActivity, getLimits, listApprovals, putLimits } from './agent';
import { API_BASE_URL } from './client';

const fetchMock = vi.fn();

beforeEach(() => {
  fetchMock.mockReset().mockImplementation(async () => new Response('{}', { status: 200 }));
  vi.stubGlobal('fetch', fetchMock);
  auth.currentUser = { getIdToken: async () => 'id-token' };
});

describe('agent API client', () => {
  it.each([
    ['activity', getActivity],
    ['approvals', listApprovals],
    ['limits', getLimits],
  ])('reads %s from apps/api with the session token', async (path, read) => {
    await read();
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/api/agent/${path}`);
    expect(init.headers.Authorization).toBe('Bearer id-token');
  });

  it('saves limits with PUT', async () => {
    const limits = { max_per_call: '0.1', session_budget: '0.2', max_deposit: '10' };
    await putLimits(limits);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe(`${API_BASE_URL}/api/agent/limits`);
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual(limits);
  });

  it('asks for sign-in without sending a request when signed out', async () => {
    auth.currentUser = null;
    await expect(getActivity()).rejects.toMatchObject({ status: 401 });
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
