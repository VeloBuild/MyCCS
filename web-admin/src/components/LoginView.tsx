import { useState, type FormEvent } from 'react';
import { BrandMark } from './BrandMark';

interface LoginViewProps {
  notice?: string;
  noticeTone?: 'error' | 'info';
  isSubmitting: boolean;
  onSubmit: (credentials: { email: string; password: string }) => Promise<void>;
  mfaChallenge?: { email: string; factorId: string };
  onSubmitMfa?: (code: string) => Promise<void>;
  onCancelMfa?: () => Promise<void>;
}

export function LoginView({
  notice,
  noticeTone = 'error',
  isSubmitting,
  onSubmit,
  mfaChallenge,
  onSubmitMfa,
  onCancelMfa,
}: LoginViewProps) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [totpCode, setTotpCode] = useState('');

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (mfaChallenge && onSubmitMfa) {
      const submittedCode = totpCode;
      setTotpCode('');
      await onSubmitMfa(submittedCode);
      return;
    }
    const submittedPassword = password;
    setPassword('');
    await onSubmit({ email, password: submittedPassword });
  }

  return (
    <main className="auth-layout">
      <section className="card auth-card" aria-labelledby="login-heading">
        <div className="brand-header">
          <div className="brand-mark-row">
            <BrandMark size={36} />
            <h1 id="login-heading">MyCCS Web Admin</h1>
          </div>
          <p className="subtitle">
            {mfaChallenge
              ? `Enter the 6-digit authenticator code for ${mfaChallenge.email || 'your admin account'}.`
              : (
                  <>
                    Department Admin &amp; Faculty portal. Sign in with your verified{' '}
                    <code>@lpunetwork.edu.ph</code> institutional account.
                  </>
                )}
          </p>
        </div>

        {notice ? (
          <div
            className={
              noticeTone === 'info'
                ? 'alert alert-info t-toast is-open'
                : 'alert alert-error t-toast is-open t-input is-error is-shaking'
            }
            role={noticeTone === 'info' ? 'status' : 'alert'}
            aria-live="polite"
          >
            {notice}
          </div>
        ) : null}

        {mfaChallenge ? (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="admin-totp">Authenticator Code (6 digits)</label>
              <input
                id="admin-totp"
                name="totpCode"
                type="text"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={6}
                placeholder="123456"
                value={totpCode}
                onChange={(event) =>
                  setTotpCode(event.target.value.replace(/\D+/g, '').slice(0, 6))
                }
                disabled={isSubmitting}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting || totpCode.length !== 6}
              aria-busy={isSubmitting}
            >
              {isSubmitting ? 'Verifying 2FA code…' : 'Verify & Sign In'}
            </button>

            {onCancelMfa ? (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={isSubmitting}
                onClick={() => {
                  setPassword('');
                  setTotpCode('');
                  void onCancelMfa();
                }}
              >
                Cancel &amp; Sign Out
              </button>
            ) : null}
          </form>
        ) : (
          <form className="auth-form" onSubmit={handleSubmit} noValidate>
            <div className="field">
              <label htmlFor="admin-email">Institutional Email</label>
              <input
                id="admin-email"
                name="email"
                type="email"
                autoComplete="username"
                placeholder="faculty@lpunetwork.edu.ph"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <div className="field">
              <label htmlFor="admin-password">Password</label>
              <input
                id="admin-password"
                name="password"
                type="password"
                autoComplete="current-password"
                placeholder="Enter your password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                disabled={isSubmitting}
                required
              />
            </div>

            <button
              type="submit"
              className="btn btn-primary"
              disabled={isSubmitting}
              aria-busy={isSubmitting}
            >
              {isSubmitting ? 'Verifying admin access…' : 'Sign in to Web Admin'}
            </button>
          </form>
        )}

        <p className="footnote">
          Restricted to authorized CCS Department Admins and Faculty. Only one active
          session per account is permitted at a time.
        </p>
      </section>
    </main>
  );
}
