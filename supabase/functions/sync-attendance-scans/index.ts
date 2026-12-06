import { createClient } from '@supabase/supabase-js';
import type { EventModality, EventStatus } from '../_shared/attendance-engine.ts';
import { getAllowedOriginsFromEnv, withCorsJson } from '../_shared/cors.ts';
import { createEdgeSessionVerifier } from '../_shared/edge-auth.ts';
import {
  createQrSecretResolver,
  createSyncRpcDatabaseAdapter,
  handleSyncAttendanceScansRequest,
  resolveSupabaseRuntimeEnv,
  type EventSyncAuthContext,
  type SupabaseEdgeRuntimeEnv,
  type SyncAttendanceScansDeps,
} from './core.ts';

function readEnv(key: string): string | undefined {
  return Deno.env.get(key);
}

function parseProfileRole(
  value: unknown
): EventSyncAuthContext['callerRole'] {
  if (value === 'student' || value === 'officer' || value === 'admin') {
    return value;
  }
  return null;
}

function parseEventModality(value: unknown): EventModality | null {
  if (value === 'onsite' || value === 'online') {
    return value;
  }
  return null;
}

function parseEventStatus(value: unknown): EventStatus | null {
  if (
    value === 'draft' ||
    value === 'published' ||
    value === 'ongoing' ||
    value === 'completed' ||
    value === 'archived'
  ) {
    return value;
  }
  return null;
}

interface CachedRuntime {
  allowedOrigins: string[];
  runtimeEnv: SupabaseEdgeRuntimeEnv;
  deps: SyncAttendanceScansDeps;
}

type RuntimeInitResult =
  | { ok: true; runtime: CachedRuntime }
  | { ok: false; error: string; allowedOrigins: string[] };

let cachedRuntime: CachedRuntime | null = null;

function getOrCreateRuntime(): RuntimeInitResult {
  if (cachedRuntime) {
    return { ok: true, runtime: cachedRuntime };
  }

  let allowedOrigins: string[];
  try {
    allowedOrigins = getAllowedOriginsFromEnv();
  } catch {
    cachedRuntime = null;
    return { ok: false, error: 'Invalid CORS configuration.', allowedOrigins: [] };
  }

  const runtimeEnv = resolveSupabaseRuntimeEnv(readEnv);
  if (!runtimeEnv) {
    cachedRuntime = null;
    return { ok: false, error: 'Server configuration error.', allowedOrigins };
  }

  try {
    const authClient = createClient(
      runtimeEnv.supabaseUrl,
      runtimeEnv.publishableKey,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );
    const serviceClient = createClient(
      runtimeEnv.supabaseUrl,
      runtimeEnv.serviceRoleKey,
      {
        auth: { autoRefreshToken: false, persistSession: false },
      }
    );

    const dbAdapter = createSyncRpcDatabaseAdapter(serviceClient);
    const loadQrSecret = createQrSecretResolver({
      readEnv,
      fetchQrSecret: dbAdapter.fetchQrSecret,
    });

    const deps: SyncAttendanceScansDeps = {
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
      loadAuthorizationContext: async (
        userId: string,
        eventId: string
      ): Promise<EventSyncAuthContext> => {
        const [profileRes, eventRes] = await Promise.all([
          serviceClient
            .from('profiles')
            .select('role, deleted_at')
            .eq('id', userId)
            .maybeSingle(),
          serviceClient
            .from('events')
            .select('id, organization_id, modality, status, deleted_at')
            .eq('id', eventId)
            .maybeSingle(),
        ]);

        if (profileRes.error) {
          throw new Error('Failed to load caller profile.');
        }
        if (eventRes.error) {
          throw new Error('Failed to load target event.');
        }

        const callerRole = parseProfileRole(profileRes.data?.role);
        const callerActive =
          profileRes.data !== null && profileRes.data.deleted_at === null;

        if (!eventRes.data) {
          return {
            callerRole,
            callerActive,
            eventExists: false,
            eventActive: false,
            eventModality: null,
            eventStatus: null,
            isHostOrgOfficer: false,
          };
        }

        const orgId = String(eventRes.data.organization_id);
        const [orgRes, membershipRes] = await Promise.all([
          serviceClient
            .from('organizations')
            .select('id, deleted_at')
            .eq('id', orgId)
            .maybeSingle(),
          serviceClient
            .from('org_memberships')
            .select('role, status')
            .eq('profile_id', userId)
            .eq('organization_id', orgId)
            .maybeSingle(),
        ]);

        if (orgRes.error) {
          throw new Error('Failed to load host organization.');
        }
        if (membershipRes.error) {
          throw new Error('Failed to load organization membership.');
        }

        const orgActive =
          orgRes.data !== null && orgRes.data.deleted_at === null;
        const eventActive =
          eventRes.data.deleted_at === null && orgActive;
        const isHostOrgOfficer =
          membershipRes.data !== null &&
          membershipRes.data.role === 'officer' &&
          membershipRes.data.status === 'approved';

        return {
          callerRole,
          callerActive,
          eventExists: true,
          eventActive,
          eventModality: parseEventModality(eventRes.data.modality),
          eventStatus: parseEventStatus(eventRes.data.status),
          isHostOrgOfficer,
        };
      },
      loadQrSecret,
      commitScanBatch: dbAdapter.commitScanBatch,
    };

    cachedRuntime = { allowedOrigins, runtimeEnv, deps };
    return { ok: true, runtime: cachedRuntime };
  } catch {
    cachedRuntime = null;
    return { ok: false, error: 'Server configuration error.', allowedOrigins };
  }
}

Deno.serve(async (req: Request): Promise<Response> => {
  const init = getOrCreateRuntime();
  if (!init.ok) {
    return withCorsJson(
      { error: init.error },
      { status: 500, headers: { 'Cache-Control': 'no-store' } },
      req.headers.get('origin'),
      init.allowedOrigins
    );
  }

  return handleSyncAttendanceScansRequest(req, init.runtime.deps);
});
