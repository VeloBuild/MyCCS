import {
  authenticateEdgeRequest,
  type EdgeSessionVerifier,
} from '../_shared/edge-auth';

export interface DeleteAccountPreparationSummary {
  profileId: string;
  anonymizedAttendanceScans: number;
  anonymizedAttendanceRecords: number;
  anonymizedKeyBatches: number;
}

export interface DeleteMyAccountDeps {
  supabaseUrl: string;
  expectedJwtIssuer?: string;
  allowedOrigins: readonly string[];
  verifyUser: (accessToken: string) => Promise<{ id: string; email?: string } | null>;
  verifyActiveSession?: EdgeSessionVerifier;
  prepareAccountDeletion: (userId: string) => Promise<DeleteAccountPreparationSummary>;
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
    const summary = await deps.prepareAccountDeletion(userId);
    await deps.deleteAuthUser(userId);

    return json(
      {
        deleted: true,
        profileId: userId,
        anonymizedAttendanceScans: summary.anonymizedAttendanceScans,
        anonymizedAttendanceRecords: summary.anonymizedAttendanceRecords,
        anonymizedKeyBatches: summary.anonymizedKeyBatches,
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
