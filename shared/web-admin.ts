import { z } from 'zod';
import {
  normalizeInstitutionalEmail,
  PublicProfileDtoSchema,
  type PublicProfileDto,
  toPublicProfileDto,
} from './auth';
import {
  isSecretSupabaseKeyPrefix,
  isSupabaseServiceRoleJwt,
} from './supabase-key-guard';

const SUPABASE_HOSTED_DOMAIN_REGEX = /^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.supabase\.(?:co|in)$/;

function isValidSupabaseUrl(value: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(value);
  } catch {
    return false;
  }

  if (
    parsed.username !== '' ||
    parsed.password !== '' ||
    parsed.pathname !== '/' ||
    parsed.search !== '' ||
    parsed.hash !== ''
  ) {
    return false;
  }

  if (parsed.protocol === 'https:') {
    return parsed.port === '' && SUPABASE_HOSTED_DOMAIN_REGEX.test(parsed.hostname.toLowerCase());
  }

  return (
    parsed.protocol === 'http:' &&
    (parsed.hostname === 'localhost' || parsed.hostname === '127.0.0.1')
  );
}

export const WebAdminEnvSchema = z.object({
  VITE_SUPABASE_URL: z
    .string()
    .trim()
    .url('VITE_SUPABASE_URL must be a valid URL.')
    .refine(
      isValidSupabaseUrl,
      'VITE_SUPABASE_URL must target a hosted Supabase origin (https://*.supabase.co or https://*.supabase.in) or http://localhost / http://127.0.0.1 for local development.'
    ),
  VITE_SUPABASE_PUBLISHABLE_KEY: z
    .string()
    .trim()
    .min(1, 'VITE_SUPABASE_PUBLISHABLE_KEY is required.')
    .refine(
      (value) => !isSecretSupabaseKeyPrefix(value),
      'Backend secret keys (sb_secret_*) must never be used in web-admin.'
    )
    .refine(
      (value) => !isSupabaseServiceRoleJwt(value),
      'Supabase service_role JWTs must never be used in web-admin.'
    ),
});
export type WebAdminEnv = z.infer<typeof WebAdminEnvSchema>;

export const AdminProfileDtoSchema = PublicProfileDtoSchema.extend({
  role: z.literal('admin'),
}).strict();
export type AdminProfileDto = z.infer<typeof AdminProfileDtoSchema>;

export const PublicLegalRouteSchema = z.enum([
  '/privacy',
  '/terms',
  '/delete-account',
]);
export type PublicLegalRoute = z.infer<typeof PublicLegalRouteSchema>;

export const WebAdminRouteSchema = z.enum([
  '/',
  '/login',
  '/access-denied',
  '/privacy',
  '/terms',
  '/delete-account',
]);
export type WebAdminRoute = z.infer<typeof WebAdminRouteSchema>;

export function resolvePublicLegalRoute(
  pathname: string
): PublicLegalRoute | null {
  const normalized = normalizePathname(pathname);
  const parsed = PublicLegalRouteSchema.safeParse(normalized);
  return parsed.success ? parsed.data : null;
}

export type BlockedAdminRole = 'student' | 'officer' | 'unprovisioned';

export type AdminSessionState =
  | { status: 'loading' }
  | { status: 'unauthenticated'; message?: string; noticeTone?: 'error' | 'info' }
  | {
      status: 'mfa_required';
      email: string;
      factorId: string;
      message?: string;
      noticeTone?: 'error' | 'info';
    }
  | {
      status: 'forbidden';
      email: string;
      role: BlockedAdminRole;
      reason: string;
    }
  | { status: 'authenticated'; profile: AdminProfileDto };

const WEB_ADMIN_HTTP_STATUS_REGEX =
  /(?:\(\s*(?:http\s+)?(?:4\d{2}|5\d{2})\s*\)|\b(?:http|status(?:\s+code)?)\s*[:=]?\s*(?:4\d{2}|5\d{2})\b|\b(?:400|401|403|404|408|409|422|429|500|502|503|504)\s+(?:bad request|unauthorized|forbidden|not found|timeout|conflict|unprocessable|too many requests|internal server error|bad gateway|service unavailable|gateway timeout)\b|edge function returned a non-2xx status code)/i;

const WEB_ADMIN_INTERNAL_DB_REGEX =
  /\b(?:PGRST\d+|22P02|23505|23503|42501|42P01|ECONNREFUSED|ETIMEDOUT|ENOTFOUND)\b|row-level security|violates .* constraint|syntax error at or near|permission denied for (?:table|relation|function)|null value in column|invalid input syntax for/i;

const WEB_ADMIN_NETWORK_REGEX =
  /network request failed|failed to fetch|\bload failed\b|the internet connection appears to be offline|request timed?\s*out/i;

const WEB_ADMIN_RUNTIME_ERROR_REGEX =
  /^(?:TypeError|RangeError|SyntaxError|ReferenceError|AbortError|FetchError)\s*:\s*/i;

const WEB_ADMIN_STACK_TRACE_REGEX = /\n\s+at\s+\S+/i;

function mapWebAdminStatusError(raw: string): string | null {
  if (/\b401\b/.test(raw)) {
    return 'Your admin session has expired. Please sign in again to continue.';
  }
  if (/\b403\b/.test(raw)) {
    return "You don't have permission to perform this admin action.";
  }
  if (/\b404\b/.test(raw)) {
    return 'This service is temporarily unavailable. Refresh the page or try again shortly.';
  }
  if (/\b429\b|rate limit/i.test(raw)) {
    return 'Too many requests right now. Please wait a moment and try again.';
  }
  if (/\b5\d{2}\b|non-2xx/i.test(raw)) {
    return 'We ran into a temporary server issue. Please try again in a moment.';
  }
  if (/\b4\d{2}\b/.test(raw)) {
    return 'We could not process that request. Please verify your entries and try again.';
  }
  return null;
}

function logSanitizedWebAdminError(err: unknown): void {
  if (typeof process === 'undefined') {
    return;
  }
  const nodeEnv = process.env?.NODE_ENV;
  if (nodeEnv === undefined || nodeEnv === 'production' || nodeEnv === 'test') {
    return;
  }
  const record =
    typeof err === 'object' && err !== null
      ? (err as Record<string, unknown>)
      : {};
  const status = record.status;
  console.warn('[MyCCS:WebAdmin]', {
    name: err instanceof Error ? err.name : typeof record.name === 'string' ? record.name : '',
    code: typeof record.code === 'string' ? record.code : '',
    status: typeof status === 'number' || typeof status === 'string' ? status : '',
  });
}

export function formatWebAdminError(err: unknown, fallback: string): string {
  if (err instanceof z.ZodError) {
    return err.issues[0]?.message ?? fallback;
  }

  const raw = err instanceof Error ? err.message : '';
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return fallback;
  }

  if (
    WEB_ADMIN_NETWORK_REGEX.test(trimmed) ||
    WEB_ADMIN_HTTP_STATUS_REGEX.test(trimmed) ||
    WEB_ADMIN_INTERNAL_DB_REGEX.test(trimmed) ||
    WEB_ADMIN_RUNTIME_ERROR_REGEX.test(trimmed) ||
    WEB_ADMIN_STACK_TRACE_REGEX.test(trimmed)
  ) {
    logSanitizedWebAdminError(err);
    if (WEB_ADMIN_NETWORK_REGEX.test(trimmed)) {
      return 'Unable to connect right now. Check your internet connection and try again.';
    }
    if (WEB_ADMIN_HTTP_STATUS_REGEX.test(trimmed)) {
      return mapWebAdminStatusError(trimmed) ?? fallback;
    }
    if (/23505|duplicate key/i.test(trimmed)) {
      return 'This record already exists. Please review your details and try again.';
    }
    if (/42501|row-level security|permission denied/i.test(trimmed)) {
      return "You don't have permission to perform this admin action.";
    }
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
        return formatWebAdminError(new Error(nested), fallback);
      }
      return fallback;
    } catch {
      return fallback;
    }
  }

  return fallback;
}

export type AdminAccessEvaluation =
  | { allowed: true; profile: AdminProfileDto }
  | {
      allowed: false;
      email: string;
      role: BlockedAdminRole;
      reason: string;
    };

export interface WebAdminRouteResolution {
  route: WebAdminRoute;
  redirectTo: WebAdminRoute | null;
}

export function evaluateAdminAccess(
  profile: PublicProfileDto | null,
  fallbackEmail?: string
): AdminAccessEvaluation {
  if (!profile) {
    return {
      allowed: false,
      email: fallbackEmail ? normalizeInstitutionalEmail(fallbackEmail) : '',
      role: 'unprovisioned',
      reason: 'Your institutional account does not have an active MyCCS profile provisioned yet.',
    };
  }

  const safeProfile = toPublicProfileDto(profile);

  if (safeProfile.role === 'admin') {
    return {
      allowed: true,
      profile: AdminProfileDtoSchema.parse(safeProfile),
    };
  }

  if (safeProfile.role === 'officer') {
    return {
      allowed: false,
      email: safeProfile.email,
      role: 'officer',
      reason:
        'MyCCS Web Admin is restricted to CCS Department Admins and Faculty. Organization officers must use the MyCCS mobile app.',
    };
  }

  return {
    allowed: false,
    email: safeProfile.email,
    role: 'student',
    reason:
      'MyCCS Web Admin is restricted to CCS Department Admins and Faculty. Student accounts must use the MyCCS mobile app.',
  };
}

function normalizePathname(rawPathname: string): string {
  const trimmed = rawPathname.trim();
  if (!trimmed || trimmed === '/') {
    return '/';
  }
  const withoutTrailingSlashes = trimmed.replace(/\/+$/, '');
  if (!withoutTrailingSlashes) {
    return '/';
  }
  return withoutTrailingSlashes.startsWith('/')
    ? withoutTrailingSlashes
    : `/${withoutTrailingSlashes}`;
}

export function resolveWebAdminRoute(
  pathname: string,
  state: AdminSessionState
): WebAdminRouteResolution {
  const normalized = normalizePathname(pathname);
  const parsedRoute = WebAdminRouteSchema.safeParse(normalized);
  const knownRoute: WebAdminRoute | null = parsedRoute.success ? parsedRoute.data : null;

  if (
    knownRoute === '/privacy' ||
    knownRoute === '/terms' ||
    knownRoute === '/delete-account'
  ) {
    return { route: knownRoute, redirectTo: null };
  }

  switch (state.status) {
    case 'loading':
      return {
        route: knownRoute ?? '/',
        redirectTo: null,
      };
    case 'unauthenticated':
    case 'mfa_required':
      if (knownRoute === '/login') {
        return { route: '/login', redirectTo: null };
      }
      return { route: '/login', redirectTo: '/login' };
    case 'forbidden':
      if (knownRoute === '/access-denied') {
        return { route: '/access-denied', redirectTo: null };
      }
      return { route: '/access-denied', redirectTo: '/access-denied' };
    case 'authenticated':
      if (knownRoute === '/') {
        return { route: '/', redirectTo: null };
      }
      return { route: '/', redirectTo: '/' };
  }
}
