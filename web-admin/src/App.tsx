import { useEffect, useMemo, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  type AdminSessionState,
  type WebAdminRoute,
  formatWebAdminError,
  resolvePublicLegalRoute,
  resolveWebAdminRoute,
} from '@shared/web-admin';
import { AccessDeniedView } from './components/AccessDeniedView';
import { AdminDashboardShell } from './components/AdminDashboardShell';
import { BrandMark } from './components/BrandMark';
import { LoginView } from './components/LoginView';
import { PublicLegalView } from './components/PublicLegalView';
import {
  getWebAdminSupabaseClient,
  getWebAdminSupabaseConfig,
  type WebAdminSupabaseConfig,
} from './lib/supabase';
import {
  checkAdminSessionHealth,
  handleDisplacedAdminSession,
  isInternalAdminSignOut,
  restoreAdminSession,
  signInAsAdmin,
  signOutAdmin,
  subscribeToAdminSessionRevocation,
  verifyAdminMfaChallenge,
} from './services/adminAuth';

function syncBrowserPath(target: WebAdminRoute, replace: boolean): void {
  if (window.location.pathname === target) {
    return;
  }
  if (replace) {
    window.history.replaceState(null, '', target);
  } else {
    window.history.pushState(null, '', target);
  }
}

export function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const publicLegalRoute = resolvePublicLegalRoute(pathname);
  const [sessionState, setSessionState] = useState<AdminSessionState>({ status: 'loading' });
  const [isBusy, setIsBusy] = useState(false);
  const authOpIdRef = useRef(0);

  const clientResult = useMemo<{
    client: SupabaseClient | null;
    config: WebAdminSupabaseConfig | null;
    error: string | null;
  }>(() => {
    try {
      return {
        client: getWebAdminSupabaseClient(),
        config: getWebAdminSupabaseConfig(),
        error: null,
      };
    } catch (err) {
      return {
        client: null,
        config: null,
        error: formatWebAdminError(
          err,
          'Invalid web-admin Supabase environment configuration.'
        ),
      };
    }
  }, []);

  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      setPathname(nextPath);
      if (nextPath === '/login') {
        setSessionState((current) =>
          current.status === 'forbidden' ? { status: 'unauthenticated' } : current
        );
      }
    };
    window.addEventListener('popstate', handlePopState);
    handlePopState();
    return () => window.removeEventListener('popstate', handlePopState);
  }, []);

  useEffect(() => {
    if (publicLegalRoute) {
      return;
    }
    const client = clientResult.client;
    if (!client) {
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
  }, [clientResult.client, publicLegalRoute]);

  useEffect(() => {
    const client = clientResult.client;
    if (!client || sessionState.status !== 'authenticated') {
      return;
    }

    let active = true;
    let checking = false;

    const verifyLiveSession = () => {
      if (checking || !active) {
        return;
      }
      checking = true;
      void (async () => {
        try {
          const health = await checkAdminSessionHealth(client);
          if (!active || !health || health.reason !== 'session_revoked') {
            return;
          }
          authOpIdRef.current += 1;
          const nextState = await handleDisplacedAdminSession(client);
          if (!active) {
            return;
          }
          setIsBusy(false);
          setSessionState(nextState);
          syncBrowserPath('/login', true);
          setPathname('/login');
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
  }, [clientResult.client, sessionState.status]);

  useEffect(() => {
    const client = clientResult.client;
    if (!client || sessionState.status !== 'authenticated') {
      return;
    }

    let disposed = false;
    let unsubscribe: (() => void) | null = null;
    void subscribeToAdminSessionRevocation(client, () => {
      if (disposed) {
        return;
      }
      void (async () => {
        authOpIdRef.current += 1;
        const nextState = await handleDisplacedAdminSession(client);
        if (disposed) {
          return;
        }
        setIsBusy(false);
        setSessionState(nextState);
        syncBrowserPath('/login', true);
        setPathname('/login');
      })().catch(() => undefined);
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
  }, [clientResult.client, sessionState.status]);

  const resolution = resolveWebAdminRoute(pathname, sessionState);

  useEffect(() => {
    if (publicLegalRoute || !clientResult.client) {
      return;
    }
    if (resolution.redirectTo) {
      syncBrowserPath(resolution.redirectTo, true);
      setPathname(resolution.redirectTo);
    } else if (sessionState.status !== 'loading' && window.location.pathname !== resolution.route) {
      syncBrowserPath(resolution.route, true);
    }
  }, [clientResult.client, publicLegalRoute, resolution.redirectTo, resolution.route, sessionState.status]);

  if (publicLegalRoute) {
    return (
      <PublicLegalView
        route={publicLegalRoute}
        onNavigate={(target) => {
          syncBrowserPath(target, false);
          setPathname(target);
        }}
      />
    );
  }

  if (clientResult.error || !clientResult.client || !clientResult.config) {
    return (
      <main className="auth-layout">
        <section className="card auth-card" aria-labelledby="config-error-heading">
          <div className="brand-header">
            <span className="brand-badge brand-badge-danger">Configuration Error</span>
            <h1 id="config-error-heading">MyCCS Web Admin Unavailable</h1>
          </div>
          <div className="alert alert-error" role="alert">
            {clientResult.error ?? 'Web Admin client configuration is missing.'}
          </div>
        </section>
      </main>
    );
  }

  const supabaseClient = clientResult.client;
  const supabaseConfig = clientResult.config;

  async function handleSignIn(credentials: { email: string; password: string }) {
    const opId = ++authOpIdRef.current;
    setIsBusy(true);
    try {
      const nextState = await signInAsAdmin(supabaseClient, credentials);
      if (authOpIdRef.current !== opId) {
        return;
      }
      setSessionState(nextState);
      if (nextState.status === 'authenticated') {
        syncBrowserPath('/', false);
        setPathname('/');
      } else if (nextState.status === 'forbidden') {
        syncBrowserPath('/access-denied', false);
        setPathname('/access-denied');
      }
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

  async function handleVerifyMfa(code: string) {
    if (sessionState.status !== 'mfa_required') {
      return;
    }
    const opId = ++authOpIdRef.current;
    setIsBusy(true);
    try {
      const nextState = await verifyAdminMfaChallenge(supabaseClient, {
        factorId: sessionState.factorId,
        code,
        email: sessionState.email,
      });
      if (authOpIdRef.current !== opId) {
        return;
      }
      setSessionState(nextState);
      if (nextState.status === 'authenticated') {
        syncBrowserPath('/', false);
        setPathname('/');
      } else if (nextState.status === 'forbidden') {
        syncBrowserPath('/access-denied', false);
        setPathname('/access-denied');
      }
    } finally {
      if (authOpIdRef.current === opId) {
        setIsBusy(false);
      }
    }
  }

  async function handleSignOut() {
    const opId = ++authOpIdRef.current;
    setIsBusy(true);
    try {
      const nextState = await signOutAdmin(supabaseClient);
      if (authOpIdRef.current !== opId) {
        return;
      }
      setSessionState(nextState);
      syncBrowserPath('/login', false);
      setPathname('/login');
    } finally {
      if (authOpIdRef.current === opId) {
        setIsBusy(false);
      }
    }
  }

  function handleReturnToLogin() {
    authOpIdRef.current += 1;
    setSessionState({ status: 'unauthenticated' });
    syncBrowserPath('/login', false);
    setPathname('/login');
  }

  if (sessionState.status === 'loading') {
    return (
      <main className="auth-layout">
        <section className="card auth-card" aria-busy="true" aria-live="polite">
          <div className="brand-header">
            <div className="brand-mark-row">
              <BrandMark size={36} />
              <h1>MyCCS Web Admin</h1>
            </div>
            <p className="subtitle">Checking your institutional admin session…</p>
          </div>
        </section>
      </main>
    );
  }

  if (resolution.route === '/access-denied' && sessionState.status === 'forbidden') {
    return (
      <AccessDeniedView
        email={sessionState.email}
        role={sessionState.role}
        reason={sessionState.reason}
        onReturnToLogin={handleReturnToLogin}
      />
    );
  }

  if (resolution.route === '/' && sessionState.status === 'authenticated') {
    return (
      <AdminDashboardShell
        profile={sessionState.profile}
        supabaseClient={supabaseClient}
        supabaseConfig={supabaseConfig}
        isSigningOut={isBusy}
        onSignOut={handleSignOut}
      />
    );
  }

  return (
    <LoginView
      notice={
        sessionState.status === 'unauthenticated' || sessionState.status === 'mfa_required'
          ? sessionState.message
          : undefined
      }
      noticeTone={
        sessionState.status === 'unauthenticated' || sessionState.status === 'mfa_required'
          ? sessionState.noticeTone
          : undefined
      }
      isSubmitting={isBusy}
      onSubmit={handleSignIn}
      mfaChallenge={
        sessionState.status === 'mfa_required'
          ? { email: sessionState.email, factorId: sessionState.factorId }
          : undefined
      }
      onSubmitMfa={handleVerifyMfa}
      onCancelMfa={handleSignOut}
    />
  );
}
