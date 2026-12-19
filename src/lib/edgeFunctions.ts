declare const __DEV__: boolean | undefined;

export const EDGE_FUNCTION_TIMEOUT_MS = 20_000;

type FetchLike = typeof fetch;

const LOCAL_DEV_HOSTS = new Set(['localhost', '127.0.0.1', '10.0.2.2']);

function isDevRuntime(): boolean {
  return typeof __DEV__ !== 'undefined' && __DEV__ === true;
}

/**
 * Normalizes a Supabase base URL and enforces transport security: `https:`
 * everywhere, `http:` only for dev builds or loopback/emulator hosts.
 */
export function assertHttpBaseUrl(rawUrl: string, label = 'Supabase URL'): string {
  const normalized = rawUrl.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`${label} must use http or https protocol.`);
  }
  if (parsed.protocol === 'https:') {
    return normalized;
  }
  if (
    parsed.protocol === 'http:' &&
    (isDevRuntime() || LOCAL_DEV_HOSTS.has(parsed.hostname))
  ) {
    return normalized;
  }
  throw new Error(
    parsed.protocol === 'http:'
      ? `${label} must use https outside local development.`
      : `${label} must use http or https protocol.`
  );
}

export class FetchTimeoutError extends Error {
  constructor(timeoutMs: number) {
    super(`Request timed out after ${timeoutMs}ms.`);
    this.name = 'FetchTimeoutError';
  }
}

/**
 * Runs `fetchFn` with an AbortController deadline. The timer is always
 * cleared, and an upstream `init.signal` abort is propagated.
 */
export async function fetchWithTimeout(
  fetchFn: FetchLike,
  url: string,
  init: RequestInit = {},
  timeoutMs: number = EDGE_FUNCTION_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const upstream = init.signal ?? null;
  let timedOut = false;

  const onUpstreamAbort = () => controller.abort();
  if (upstream) {
    if (upstream.aborted) {
      controller.abort();
    } else {
      upstream.addEventListener('abort', onUpstreamAbort, { once: true });
    }
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      timedOut = true;
      controller.abort();
      reject(new FetchTimeoutError(timeoutMs));
    }, timeoutMs);
  });

  try {
    // Race the deadline so fetch implementations that ignore `signal` still settle.
    const call = fetchFn(url, { ...init, signal: controller.signal });
    // Swallow the late rejection of a call that lost the race (avoids unhandled rejections).
    call.catch(() => undefined);
    return await Promise.race([call, deadline]);
  } catch (err) {
    if (timedOut) {
      throw new FetchTimeoutError(timeoutMs);
    }
    throw err;
  } finally {
    if (timer !== undefined) {
      clearTimeout(timer);
    }
    upstream?.removeEventListener('abort', onUpstreamAbort);
  }
}
