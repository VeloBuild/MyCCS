import { createClient } from '@supabase/supabase-js';
import { getAllowedOriginsFromEnv, withCorsJson } from '../_shared/cors.ts';
import { createEdgeSessionVerifier } from '../_shared/edge-auth.ts';
import {
  handleDeleteMyAccountRequest,
  type DeleteAccountPreparationSummary,
  type DeleteMyAccountDeps,
} from './core.ts';

function readEnv(key: string): string | undefined {
  return Deno.env.get(key);
}

interface RuntimeEnv {
  supabaseUrl: string;
  publishableKey: string;
  serviceRoleKey: string;
  expectedJwtIssuer?: string;
}

function resolveRuntimeEnv(): RuntimeEnv | null {
  const supabaseUrl = (readEnv('SUPABASE_URL') ?? '').trim();
  const publishableKey = (
    readEnv('SUPABASE_PUBLISHABLE_KEY') ||
    readEnv('SUPABASE_ANON_KEY') ||
    ''
  ).trim();
  const serviceRoleKey = (readEnv('SUPABASE_SERVICE_ROLE_KEY') ?? '').trim();
  const expectedJwtIssuer = (readEnv('SUPABASE_JWT_ISSUER') ?? '').trim() || undefined;

  if (!supabaseUrl || !publishableKey || !serviceRoleKey) {
    return null;
  }
  return { supabaseUrl, publishableKey, serviceRoleKey, expectedJwtIssuer };
}

let cachedDeps: DeleteMyAccountDeps | null = null;

function getDeps():
  | { ok: true; deps: DeleteMyAccountDeps }
  | { ok: false; error: string; allowedOrigins: string[] } {
  if (cachedDeps) {
    return { ok: true, deps: cachedDeps };
  }

  let allowedOrigins: string[];
  try {
    allowedOrigins = getAllowedOriginsFromEnv();
  } catch {
    return { ok: false, error: 'Invalid CORS configuration.', allowedOrigins: [] };
  }

  const runtimeEnv = resolveRuntimeEnv();
  if (!runtimeEnv) {
    return { ok: false, error: 'Server configuration error.', allowedOrigins };
  }

  const authClient = createClient(runtimeEnv.supabaseUrl, runtimeEnv.publishableKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
  const serviceClient = createClient(runtimeEnv.supabaseUrl, runtimeEnv.serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  cachedDeps = {
    supabaseUrl: runtimeEnv.supabaseUrl,
    expectedJwtIssuer: runtimeEnv.expectedJwtIssuer,
    allowedOrigins,
    verifyUser: async (accessToken: string) => {
      const { data, error } = await authClient.auth.getUser(accessToken);
      if (error || !data.user) {
        return null;
      }
      return { id: data.user.id, email: data.user.email ?? undefined };
    },
    verifyActiveSession: createEdgeSessionVerifier(serviceClient),
    prepareAccountDeletion: async (
      userId: string
    ): Promise<DeleteAccountPreparationSummary> => {
      const { data, error } = await serviceClient.rpc('prepare_account_deletion', {
        p_profile_id: userId,
      });
      if (error || !data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Failed to prepare account deletion.');
      }
      const row = data as Record<string, unknown>;
      return {
        profileId: String(row.profileId ?? userId),
        anonymizedAttendanceScans: Number(row.anonymizedAttendanceScans ?? 0),
        anonymizedAttendanceRecords: Number(row.anonymizedAttendanceRecords ?? 0),
        anonymizedKeyBatches: Number(row.anonymizedKeyBatches ?? 0),
      };
    },
    deleteAuthUser: async (userId: string) => {
      const { error } = await serviceClient.auth.admin.deleteUser(userId);
      if (error) {
        throw new Error(error.message);
      }
    },
  };

  return { ok: true, deps: cachedDeps };
}

Deno.serve(async (req: Request) => {
  const resolved = getDeps();
  if (!resolved.ok) {
    return withCorsJson(
      { error: resolved.error },
      500,
      req,
      resolved.allowedOrigins,
      { 'Cache-Control': 'no-store' }
    );
  }
  return handleDeleteMyAccountRequest(req, resolved.deps);
});
