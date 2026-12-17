import {
  EDGE_FUNCTION_TIMEOUT_MS,
  FetchTimeoutError,
  assertHttpBaseUrl,
  fetchWithTimeout,
} from '../../src/lib/edgeFunctions';
import { fetchMyDecryptedCertificationKeys } from '../../src/services/certifications';

describe('fetchWithTimeout', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  it('defaults to a 20s deadline', () => {
    expect(EDGE_FUNCTION_TIMEOUT_MS).toBe(20_000);
  });

  it('passes through the response and clears its timer', async () => {
    jest.useFakeTimers();
    const response = { ok: true } as Response;
    const fetchFn = jest.fn(async () => response) as unknown as typeof fetch;

    await expect(
      fetchWithTimeout(fetchFn, 'https://x.test/fn', { method: 'POST' })
    ).resolves.toBe(response);

    expect(jest.getTimerCount()).toBe(0);
    const init = (fetchFn as unknown as jest.Mock).mock.calls[0][1] as RequestInit;
    expect(init.method).toBe('POST');
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('clears the timer when the request rejects', async () => {
    jest.useFakeTimers();
    const fetchFn = jest.fn(async () => {
      throw new Error('network down');
    }) as unknown as typeof fetch;

    await expect(fetchWithTimeout(fetchFn, 'https://x.test/fn')).rejects.toThrow(
      'network down'
    );
    expect(jest.getTimerCount()).toBe(0);
  });

  it('aborts and rejects with FetchTimeoutError even when fetch ignores the signal', async () => {
    jest.useFakeTimers();
    let seenSignal: AbortSignal | undefined;
    const fetchFn = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>(() => {
          seenSignal = init?.signal ?? undefined;
        })
    ) as unknown as typeof fetch;

    const pending = fetchWithTimeout(fetchFn, 'https://x.test/fn', {}, 5_000);
    const assertion = expect(pending).rejects.toBeInstanceOf(FetchTimeoutError);
    await jest.advanceTimersByTimeAsync(5_000);
    await assertion;

    expect(seenSignal?.aborted).toBe(true);
    expect(jest.getTimerCount()).toBe(0);
  });

  it('honors an upstream abort signal', async () => {
    const upstream = new AbortController();
    let seenSignal: AbortSignal | undefined;
    const fetchFn = jest.fn(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          seenSignal = init?.signal ?? undefined;
          seenSignal?.addEventListener('abort', () =>
            reject(new Error('aborted by caller'))
          );
        })
    ) as unknown as typeof fetch;

    const pending = fetchWithTimeout(fetchFn, 'https://x.test/fn', {
      signal: upstream.signal,
    });
    upstream.abort();

    await expect(pending).rejects.toThrow('aborted by caller');
    expect(seenSignal?.aborted).toBe(true);
  });

  it('applies the timeout to certification key fetches through an injected fetchFn', async () => {
    jest.useFakeTimers();
    const fetchFn = jest.fn(
      () => new Promise<Response>(() => undefined)
    ) as unknown as typeof fetch;

    const pending = fetchMyDecryptedCertificationKeys({
      accessToken: 'jwt-valid-student',
      supabaseUrl: 'https://myccs.supabase.co',
      publishableKey: 'sb_publishable_test_key_001',
      fetchFn,
    });
    const assertion = expect(pending).rejects.toBeInstanceOf(FetchTimeoutError);
    await jest.advanceTimersByTimeAsync(EDGE_FUNCTION_TIMEOUT_MS);
    await assertion;
  });
});

describe('assertHttpBaseUrl', () => {
  it('normalizes https URLs', () => {
    expect(assertHttpBaseUrl('  https://myccs.supabase.co//  ', 'Supabase URL')).toBe(
      'https://myccs.supabase.co'
    );
  });

  it('allows http for localhost, 127.0.0.1 and the Android emulator host', () => {
    for (const host of ['localhost:54321', '127.0.0.1:54321', '10.0.2.2:54321']) {
      expect(assertHttpBaseUrl(`http://${host}`, 'Supabase URL')).toBe(
        `http://${host}`
      );
    }
  });

  it('rejects non-http protocols and malformed URLs with a protocol message', () => {
    expect(() => assertHttpBaseUrl('ftp://x.test', 'Supabase URL')).toThrow(
      /http or https/
    );
    expect(() => assertHttpBaseUrl('not a url', 'Supabase URL')).toThrow(
      /http or https/
    );
  });
});
