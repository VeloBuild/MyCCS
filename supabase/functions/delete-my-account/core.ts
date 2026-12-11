import {
  authenticateEdgeRequest,
  type EdgeSessionVerifier,
} from '../_shared/edge-auth';

export interface DeleteMyAccountDeps {
  supabaseUrl: string;
  expectedJwtIssuer?: string;
  allowedOrigins: readonly string[];
  verifyUser: (accessToken: string) => Promise<{ id: string; email?: string } | null>;
  verifyActiveSession?: EdgeSessionVerifier;
  deleteAuthUser: (userId: string) => Promise<void>;
  nowSeconds?: () => number;
}

export async function handleDeleteMyAccountRequest(
  req: Request,
  deps: DeleteMyAccountDeps
): Promise<Response> {
  const auth = await authenticateEdgeRequest(req, {
    allowedMethod: 'POST',
    allowedOrigins: deps.allowedOrigins,
    supabaseUrl: deps.supabaseUrl,
    expectedJwtIssuer: deps.expectedJwtIssuer,
    verifyUser: deps.verifyUser,
    verifyActiveSession: deps.verifyActiveSession,
    nowSeconds: deps.nowSeconds,
    defaultResponseHeaders: { 'Cache-Control': 'no-store' },
  });
  if (!auth.ok) {
    return auth.response;
  }

  const { userId, json } = auth;

  try {
    // auth.admin.deleteUser deletes auth.users -> cascades public.profiles ->
    // cascades user_active_sessions/push_tokens and anonymizes audit rows via
    // ON DELETE SET NULL atomically within one PostgreSQL transaction.
    await deps.deleteAuthUser(userId);

    return json(
      {
        deleted: true,
        profileId: userId,
      },
      200
    );
  } catch {
    return json(
      { error: 'Unable to complete account deletion right now. Please try again.' },
      500
    );
  }
}
