import { describe, expect, it, vi } from 'vitest';
import { getActivity, listAgentWallets } from './agent';

describe('agent API client', () => {
  it('requests activity', async () => {
    const fetchImpl = vi.fn(async () => new Response(JSON.stringify({ activity: [] }), { status: 200 }));
    await getActivity({ fetchImpl });
    expect(fetchImpl).toHaveBeenCalled();
  });
  it('maps 401 to login_required', async () => {
    const fetchImpl = vi.fn(async () => new Response('', { status: 401 }));
    await expect(listAgentWallets({ fetchImpl })).rejects.toThrow('login_required');
  });
});
