import { ZodError } from 'zod';

interface ZodLikeIssue {
  message?: unknown;
}

function extractZodIssueMessage(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed.startsWith('[') || !trimmed.endsWith(']')) {
    return null;
  }
  try {
    const parsed: unknown = JSON.parse(trimmed);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return null;
    }
    const messages = (parsed as ZodLikeIssue[])
      .map((item) =>
        typeof item?.message === 'string' ? item.message.trim() : ''
      )
      .filter((msg) => msg.length > 0);
    if (messages.length === 0) {
      return null;
    }
    return messages[0]!;
  } catch {
    return null;
  }
}

const HTTP_STATUS_REGEX =
  /(?:\(\s*(?:4\d{2}|5\d{2})\s*\)|\b(?:http|status(?:\s+code)?)\s*[:=]?\s*(?:4\d{2}|5\d{2})\b)/i;

const POSTGRES_OR_INTERNAL_CODE_REGEX =
  /\b(?:PGRST\d+|22P02|23505|23503|42501|42P01|ECONNREFUSED|ETIMEDOUT|ENOTFOUND)\b|row-level security|violates .* constraint|syntax error at or near|permission denied for (?:table|relation|function)/i;

const JS_RUNTIME_PREFIX_REGEX =
  /^(?:TypeError|RangeError|SyntaxError|ReferenceError|AbortError|FetchError)\s*:\s*/i;

const NETWORK_ERROR_REGEX =
  /network request failed|failed to fetch|load failed|the internet connection appears to be offline|request timed?\s*out/i;

function mapStatusToHumanMessage(raw: string): string | null {
  if (/\b404\b/.test(raw)) {
    return 'This feature is temporarily unavailable. Please pull to refresh or try again later.';
  }
  if (/\b401\b/.test(raw)) {
    return 'Your session has expired. Please sign in again to continue.';
  }
  if (/\b403\b/.test(raw)) {
    return "You don't have permission to perform this action.";
  }
  if (/\b429\b|rate limit/i.test(raw)) {
    return 'Too many attempts right now. Please wait a moment and try again.';
  }
  if (/\b5\d{2}\b/.test(raw)) {
    return 'We ran into a temporary server issue. Please try again in a moment.';
  }
  if (/\b4\d{2}\b/.test(raw)) {
    return 'We could not process that request. Please check your details and try again.';
  }
  return null;
}

/**
 * Converts unknown runtime, Zod, network, PostgREST, or HTTP errors into
 * human-centered, actionable copy without leaking raw JSON, regexes, or
 * technical status/error codes to the UI.
 */
export function formatUserFacingError(
  err: unknown,
  fallback = 'Something went wrong. Please try again.'
): string {
  if (err instanceof ZodError) {
    const first = err.issues[0]?.message?.trim();
    return first && first.length > 0 ? first : fallback;
  }

  const raw =
    err instanceof Error
      ? err.message
      : typeof err === 'string'
        ? err
        : '';

  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return fallback;
  }

  const zodJsonMessage = extractZodIssueMessage(trimmed);
  if (zodJsonMessage) {
    return zodJsonMessage;
  }

  if (NETWORK_ERROR_REGEX.test(trimmed)) {
    return 'Unable to connect right now. Check your internet connection and try again.';
  }

  if (HTTP_STATUS_REGEX.test(trimmed)) {
    return mapStatusToHumanMessage(trimmed) ?? fallback;
  }

  if (POSTGRES_OR_INTERNAL_CODE_REGEX.test(trimmed)) {
    if (/23505|duplicate key/i.test(trimmed)) {
      return 'This record already exists. Please check your details and try again.';
    }
    if (/42501|row-level security|permission denied/i.test(trimmed)) {
      return "You don't have permission to perform this action.";
    }
    return fallback;
  }

  if (JS_RUNTIME_PREFIX_REGEX.test(trimmed)) {
    return fallback;
  }

  if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
    try {
      const parsed = JSON.parse(trimmed) as { message?: unknown; error?: unknown };
      const nested =
        typeof parsed.message === 'string'
          ? parsed.message
          : typeof parsed.error === 'string'
            ? parsed.error
            : '';
      if (nested.trim().length > 0) {
        return formatUserFacingError(nested, fallback);
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  return trimmed;
}
