import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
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
import { useAdminSession } from './hooks/useAdminSession';
import {
  getWebAdminSupabaseClient,
  getWebAdminSupabaseConfig,
  type WebAdminSupabaseConfig,
} from './lib/supabase';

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

interface ClientResult {
  client: SupabaseClient | null;
  config: WebAdminSupabaseConfig | null;
  error: string | null;
}

function resolveClient(): ClientResult {
  try {
    return { client: getWebAdminSupabaseClient(), config: getWebAdminSupabaseConfig(), error: null };
  } catch (err) {
    return {
      client: null,
      config: null,
      error: formatWebAdminError(err, 'Invalid web-admin Supabase environment configuration.'),
    };
  }
}

export function App() {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname);
  const publicLegalRoute = resolvePublicLegalRoute(pathname);
  const clientResult = useMemo(resolveClient, []);

  const navigate = useCallback((target: WebAdminRoute, replace: boolean) => {
    syncBrowserPath(target, replace);
    setPathname(target);
  }, []);

  const { sessionState, isBusy, signIn, verifyMfa, signOut, returnToLogin, clearForbiddenState } =
    useAdminSession({ client: clientResult.client, enabled: !publicLegalRoute, navigate });

  useEffect(() => {
    const handlePopState = () => {
      const nextPath = window.location.pathname;
      setPathname(nextPath);
      if (nextPath === '/login') {
        clearForbiddenState();
      }
    };
    window.addEventListener('popstate', handlePopState);
    handlePopState();
    return () => window.removeEventListener('popstate', handlePopState);
  }, [clearForbiddenState]);

  const resolution = resolveWebAdminRoute(pathname, sessionState);

  useEffect(() => {
    if (publicLegalRoute || !clientResult.client) {
      return;
    }
    if (resolution.redirectTo) {
      navigate(resolution.redirectTo, true);
    } else if (sessionState.status !== 'loading' && window.location.pathname !== resolution.route) {
      syncBrowserPath(resolution.route, true);
    }
  }, [clientResult.client, navigate, publicLegalRoute, resolution.redirectTo, resolution.route, sessionState.status]);

  if (publicLegalRoute) {
    return <PublicLegalView route={publicLegalRoute} onNavigate={(target) => navigate(target, false)} />;
  }

  const { client: supabaseClient, config: supabaseConfig } = clientResult;
  if (clientResult.error || !supabaseClient || !supabaseConfig) {
    return <ConfigErrorView message={clientResult.error ?? 'Web Admin client configuration is missing.'} />;
  }

  if (sessionState.status === 'loading') {
    return <SessionLoadingView />;
  }

  if (resolution.route === '/access-denied' && sessionState.status === 'forbidden') {
    return (
      <AccessDeniedView
        email={sessionState.email}
        role={sessionState.role}
        reason={sessionState.reason}
        onReturnToLogin={returnToLogin}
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
        onSignOut={signOut}
      />
    );
  }

  const showNotice = sessionState.status === 'unauthenticated' || sessionState.status === 'mfa_required';
  return (
    <LoginView
      notice={showNotice ? sessionState.message : undefined}
      noticeTone={showNotice ? sessionState.noticeTone : undefined}
      isSubmitting={isBusy}
      onSubmit={signIn}
      mfaChallenge={
        sessionState.status === 'mfa_required'
          ? { email: sessionState.email, factorId: sessionState.factorId }
          : undefined
      }
      onSubmitMfa={verifyMfa}
      onCancelMfa={signOut}
    />
  );
}

function ConfigErrorView({ message }: { message: string }) {
  return (
    <main className="auth-layout">
      <section className="card auth-card" aria-labelledby="config-error-heading">
        <div className="brand-header">
          <span className="brand-badge brand-badge-danger">Configuration Error</span>
          <h1 id="config-error-heading">MyCCS Web Admin Unavailable</h1>
        </div>
        <div className="alert alert-error" role="alert">
          {message}
        </div>
      </section>
    </main>
  );
}

function SessionLoadingView() {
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
