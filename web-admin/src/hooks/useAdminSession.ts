import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type AdminSessionState,
  type WebAdminRoute,
  formatWebAdminError,
} from '@shared/web-admin';
import {
  checkAdminSessionHealth,
  handleDisplacedAdminSession,
  isInternalAdminSignOut,
  restoreAdminSession,
  signInAsAdmin,
  signOutAdmin,
  subscribeToAdminSessionRevocation,
  verifyAdminMfaChallenge,
} from '../services/adminAuth';

export interface AdminCredentials {
  email: string;
  password: string;
}

export interface AdminSessionController {
  sessionState: AdminSessionState;
  isBusy: boolean;
  signIn: (credentials: AdminCredentials) => Promise<void>;
  verifyMfa: (code: string) => Promise<void>;
  signOut: () => Promise<void>;
  returnToLogin: () => void;
  clearForbiddenState: () => void;
}

interface UseAdminSessionOptions {
  client: SupabaseClient | null;
  /** False on public legal routes, which never restore or watch a session. */
  enabled: boolean;
  /** Must be referentially stable; it is used inside effect closures. */
  navigate: (target: WebAdminRoute, replace: boolean) => void;
}

function postAuthRedirect(state: AdminSessionState): WebAdminRoute | null {
  if (state.status === 'authenticated') {
    return '/';
  }
  if (state.status === 'forbidden') {
    return '/access-denied';
  }
  return null;
}

export function useAdminSession({
  client,
  enabled,
  navigate,
}: UseAdminSessionOptions): AdminSessionController {
  const [sessionState, setSessionState] = useState<AdminSessionState>({ status: 'loading' });
  const [isBusy, setIsBusy] = useState(false);
  const authOpIdRef = useRef(0);

  // Every auth result (sign-in, MFA, sign-out, revocation, return-to-login) lands here.
  const applyAuthResult = useCallback(
    (
      nextState: AdminSessionState,
      { replace, path }: { replace: boolean; path?: WebAdminRoute }
    ) => {
      setSessionState(nextState);
      const target = path ?? postAuthRedirect(nextState);
      if (target) {
        navigate(target, replace);
      }
    },
    [navigate]
  );

  // Single revocation sequence shared by the focus/visibility health poll and the realtime channel.
  const revokeDisplacedSession = useCallback(
    async (activeClient: SupabaseClient, isActive: () => boolean) => {
      authOpIdRef.current += 1;
      const nextState = await handleDisplacedAdminSession(activeClient);
      if (!isActive()) {
        return;
      }
      setIsBusy(false);
      applyAuthResult(nextState, { replace: true, path: '/login' });
    },
    [applyAuthResult]
  );

  useEffect(() => {
    if (!enabled || !client) {
      return;
    }

    let active = true;
    const opId = ++authOpIdRef.current;

    void restoreAdminSession(client)
      .then((nextState) => {
        if (active && authOpIdRef.current === opId) {
          setSessionState(nextState);
        }
      })
      .catch((err: unknown) => {
        if (active && authOpIdRef.current === opId) {
          setSessionState({
            status: 'unauthenticated',
            message: formatWebAdminError(err, 'Unable to verify your institutional session.'),
            noticeTone: 'error',
          });
        }
      });

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event) => {
      if (!active) {
        return;
      }
      if (event === 'SIGNED_OUT' && !isInternalAdminSignOut()) {
        authOpIdRef.current += 1;
        setIsBusy(false);
        setSessionState((current) =>
          current.status === 'forbidden' ? current : { status: 'unauthenticated' }
        );
      }
    });

    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [client, enabled]);

  const isAuthenticated = sessionState.status === 'authenticated';

  useEffect(() => {
    if (!client || !isAuthenticated) {
      return;
    }
    const activeClient = client;

    let active = true;
    let checking = false;

    const verifyLiveSession = () => {
      if (checking || !active) {
        return;
      }
      checking = true;
      void (async () => {
        try {
          const health = await checkAdminSessionHealth(activeClient);
          if (!active || !health || health.reason !== 'session_revoked') {
            return;
          }
          await revokeDisplacedSession(activeClient, () => active);
        } catch {
          // Ignore transient offline checks while tab regains focus.
        } finally {
          checking = false;
        }
      })();
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        verifyLiveSession();
      }
    };

    window.addEventListener('focus', verifyLiveSession);
    document.addEventListener('visibilitychange', handleVisibilityChange);
    return () => {
      active = false;
      window.removeEventListener('focus', verifyLiveSession);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
    };
  }, [client, isAuthenticated, revokeDisplacedSession]);

  useEffect(() => {
    if (!client || !isAuthenticated) {
      return;
    }
    const activeClient = client;

    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    void subscribeToAdminSessionRevocation(activeClient, () => {
      if (disposed) {
        return;
      }
      revokeDisplacedSession(activeClient, () => !disposed).catch(() => undefined);
    })
      .then((fn) => {
        if (disposed) {
          fn();
          return;
        }
        unsubscribe = fn;
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unsubscribe?.();
    };
  }, [client, isAuthenticated, revokeDisplacedSession]);

  async function signIn(credentials: AdminCredentials) {
    if (!client) {
      return;
    }
    const opId = ++authOpIdRef.current;
    setIsBusy(true);
    try {
      const nextState = await signInAsAdmin(client, credentials);
      if (authOpIdRef.current !== opId) {
        return;
      }
      applyAuthResult(nextState, { replace: false });
    } catch (err: unknown) {
      if (authOpIdRef.current !== opId) {
        return;
      }
      setSessionState({
        status: 'unauthenticated',
        message: formatWebAdminError(err, 'Unable to complete sign-in.'),
        noticeTone: 'error',
      });
    } finally {
      if (authOpIdRef.current === opId) {
        setIsBusy(false);
      }
    }
  }

  async function verifyMfa(code: string) {
    if (!client || sessionState.status !== 'mfa_required') {
      return;
    }
    const opId = ++authOpIdRef.current;
    setIsBusy(true);
    try {
      const nextState = await verifyAdminMfaChallenge(client, {
        factorId: sessionState.factorId,
        code,
        email: sessionState.email,
      });
      if (authOpIdRef.current !== opId) {
        return;
      }
      applyAuthResult(nextState, { replace: false });
    } finally {
      if (authOpIdRef.current === opId) {
        setIsBusy(false);
      }
    }
  }

  async function signOut() {
    if (!client) {
      return;
    }
    const opId = ++authOpIdRef.current;
    setIsBusy(true);
    try {
      const nextState = await signOutAdmin(client);
      if (authOpIdRef.current !== opId) {
        return;
      }
      applyAuthResult(nextState, { replace: false, path: '/login' });
    } finally {
      if (authOpIdRef.current === opId) {
        setIsBusy(false);
      }
    }
  }

  const returnToLogin = useCallback(() => {
    authOpIdRef.current += 1;
    applyAuthResult({ status: 'unauthenticated' }, { replace: false, path: '/login' });
  }, [applyAuthResult]);

  const clearForbiddenState = useCallback(() => {
    setSessionState((current) =>
      current.status === 'forbidden' ? { status: 'unauthenticated' } : current
    );
  }, []);

  return {
    sessionState,
    isBusy,
    signIn,
    verifyMfa,
    signOut,
    returnToLogin,
    clearForbiddenState,
  };
}
