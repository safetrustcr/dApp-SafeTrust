import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { updateIndexerFromTxHash } from '../trustlesswork.js';

describe('updateIndexerFromTxHash', () => {
  const fetchMock = vi.fn();

  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubEnv('TRUSTLESS_WORK_API_URL', 'https://tw.test');
    vi.stubEnv('TRUSTLESS_WORK_API_KEY', 'test-key');
  });

  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  // Trustless Work answers 404 to POST, or to the path spelled "txHash".
  it('sends the hash with PUT to the lowercase path', async () => {
    fetchMock.mockResolvedValue(new Response('{"status":"SUCCESS"}', { status: 200 }));

    await updateIndexerFromTxHash('abc123');

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe('https://tw.test/indexer/update-from-txhash');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ txHash: 'abc123' });
  });

  it('logs a rejected request and does not throw', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    fetchMock.mockResolvedValue(new Response('{"message":"Bad request"}', { status: 400 }));

    await expect(updateIndexerFromTxHash('abc123')).resolves.toBeUndefined();
    expect(log).toHaveBeenCalledOnce();
  });
});
