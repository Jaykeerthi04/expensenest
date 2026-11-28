import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchWithTimeout } from './api';

describe('fetchWithTimeout', () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it('aborts the request and reports a clear timeout error', async () => {
    vi.useFakeTimers();
    vi.mocked(global.fetch).mockImplementation(() => new Promise(() => {}));

    const request = fetchWithTimeout('/slow-profile-request', {}, 50);
    const rejection = expect(request).rejects.toThrow('Request timed out. Please try again.');
    await vi.advanceTimersByTimeAsync(50);
    await rejection;

    const [, options] = vi.mocked(global.fetch).mock.calls[0];
    expect(options?.signal?.aborted).toBe(true);
  });

  it('returns the original response object without changing its semantics', async () => {
    const response = new Response('ok', { status: 200 });
    vi.mocked(global.fetch).mockResolvedValueOnce(response);

    await expect(fetchWithTimeout('/profile', {}, 1000)).resolves.toBe(response);
  });
});
