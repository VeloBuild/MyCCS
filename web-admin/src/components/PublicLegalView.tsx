import {
  PRIVACY_POLICY_DPO_EMAIL,
  PRIVACY_POLICY_JURISDICTION,
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
  TERMS_LAST_UPDATED,
  TERMS_SECTIONS,
  TERMS_VERSION,
} from '@shared/legal-content';
import type { PublicLegalRoute } from '@shared/web-admin';
import { BrandMark } from './BrandMark';

interface PublicLegalViewProps {
  route: PublicLegalRoute;
  onNavigate: (target: PublicLegalRoute | '/login') => void;
}

const NAV_ITEMS: ReadonlyArray<{ route: PublicLegalRoute; label: string }> = [
  { route: '/privacy', label: 'Privacy Policy' },
  { route: '/terms', label: 'Terms & Conditions' },
  { route: '/delete-account', label: 'Account Deletion' },
];

export function PublicLegalView({ route, onNavigate }: PublicLegalViewProps) {
  const mailtoSubject = encodeURIComponent('MyCCS Account Deletion Request');
  const mailtoBody = encodeURIComponent(
    'Please permanently delete my MyCCS account (registered @lpunetwork.edu.ph email: [ENTER YOUR EMAIL]) and associated personal data under RA 10173.'
  );
  const deletionMailtoHref = `mailto:${PRIVACY_POLICY_DPO_EMAIL}?subject=${mailtoSubject}&body=${mailtoBody}`;

  return (
    <main
      className="auth-layout"
      style={{ alignItems: 'flex-start', paddingBlock: '2rem' }}
    >
      <article
        className="card"
        style={{ width: '100%', maxWidth: '52rem', marginInline: 'auto' }}
        aria-labelledby="public-legal-heading"
      >
        <header className="brand-header">
          <div className="brand-mark-row">
            <BrandMark size={36} />
            <div>
              <h1 id="public-legal-heading" style={{ margin: 0 }}>
                {route === '/privacy'
                  ? 'MyCCS Privacy Policy'
                  : route === '/terms'
                    ? 'MyCCS Terms & Conditions'
                    : 'MyCCS Account & Data Deletion'}
              </h1>
              <p className="subtitle" style={{ marginTop: '0.25rem' }}>
                {route === '/terms'
                  ? `Version ${TERMS_VERSION} · Last Updated ${TERMS_LAST_UPDATED}`
                  : `Version ${PRIVACY_POLICY_VERSION} · Last Updated ${PRIVACY_POLICY_LAST_UPDATED} · ${PRIVACY_POLICY_JURISDICTION}`}
              </p>
            </div>
          </div>

          <nav
            aria-label="Legal documentation navigation"
            style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginTop: '1rem',
            }}
          >
            {NAV_ITEMS.map((item) => (
              <a
                key={item.route}
                href={item.route}
                onClick={(event) => {
                  event.preventDefault();
                  onNavigate(item.route);
                }}
                aria-current={route === item.route ? 'page' : undefined}
                className={
                  route === item.route ? 'btn btn-primary' : 'btn btn-secondary'
                }
                style={{ textDecoration: 'none' }}
              >
                {item.label}
              </a>
            ))}
          </nav>
        </header>

        {route === '/privacy' ? (
          <div style={{ display: 'grid', gap: '1.25rem', marginTop: '1.25rem' }}>
            {PRIVACY_POLICY_SECTIONS.map((section) => (
              <section key={section.id} aria-labelledby={`privacy-${section.id}`}>
                <h2
                  id={`privacy-${section.id}`}
                  style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}
                >
                  {section.title}
                </h2>
                {section.paragraphs.map((paragraph, idx) => (
                  <p
                    key={`${section.id}-p-${idx}`}
                    style={{ lineHeight: 1.6, marginBottom: '0.5rem' }}
                  >
                    {paragraph}
                  </p>
                ))}
                {section.bullets ? (
                  <ul
                    style={{
                      paddingLeft: '1.25rem',
                      display: 'grid',
                      gap: '0.35rem',
                      lineHeight: 1.55,
                    }}
                  >
                    {section.bullets.map((bullet, idx) => (
                      <li key={`${section.id}-b-${idx}`}>{bullet}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>
        ) : null}

        {route === '/terms' ? (
          <div style={{ display: 'grid', gap: '1.25rem', marginTop: '1.25rem' }}>
            {TERMS_SECTIONS.map((section) => (
              <section key={section.id} aria-labelledby={`terms-${section.id}`}>
                <h2
                  id={`terms-${section.id}`}
                  style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}
                >
                  {section.title}
                </h2>
                {section.paragraphs.map((paragraph, idx) => (
                  <p
                    key={`${section.id}-p-${idx}`}
                    style={{ lineHeight: 1.6, marginBottom: '0.5rem' }}
                  >
                    {paragraph}
                  </p>
                ))}
                {section.bullets ? (
                  <ul
                    style={{
                      paddingLeft: '1.25rem',
                      display: 'grid',
                      gap: '0.35rem',
                      lineHeight: 1.55,
                    }}
                  >
                    {section.bullets.map((bullet, idx) => (
                      <li key={`${section.id}-b-${idx}`}>{bullet}</li>
                    ))}
                  </ul>
                ) : null}
              </section>
            ))}
          </div>
        ) : null}

        {route === '/delete-account' ? (
          <div style={{ display: 'grid', gap: '1.25rem', marginTop: '1.25rem' }}>
            <section aria-labelledby="delete-in-app-heading">
              <h2
                id="delete-in-app-heading"
                style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}
              >
                Option 1: Delete Immediately Inside the MyCCS Mobile App
              </h2>
              <ol
                style={{
                  paddingLeft: '1.25rem',
                  display: 'grid',
                  gap: '0.35rem',
                  lineHeight: 1.55,
                }}
              >
                <li>Open <strong>MyCCS</strong> and sign in with your <code>@lpunetwork.edu.ph</code> account.</li>
                <li>Tap <strong>Settings</strong> (gear icon in the top-right header).</li>
                <li>Scroll to <strong>Privacy, Legal &amp; Account Deletion</strong> and tap <strong>Delete Account</strong>.</li>
                <li>Confirm permanent deletion to immediately erase your account and clear local device data.</li>
              </ol>
            </section>

            <section aria-labelledby="delete-web-heading">
              <h2
                id="delete-web-heading"
                style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}
              >
                Option 2: Request Deletion Without the App Installed
              </h2>
              <p style={{ lineHeight: 1.6, marginBottom: '0.75rem' }}>
                If you have uninstalled MyCCS, send an email from your registered{' '}
                <code>@lpunetwork.edu.ph</code> address to our Data Protection Officer at{' '}
                <strong>{PRIVACY_POLICY_DPO_EMAIL}</strong> with the subject{' '}
                <code>MyCCS Account Deletion Request</code>. Verified requests are processed
                within 15 business days (and no later than 30 calendar days) under RA 10173.
              </p>
              <a
                href={deletionMailtoHref}
                className="btn btn-primary"
                style={{ textDecoration: 'none', display: 'inline-flex' }}
              >
                Email DPO Account Deletion Request
              </a>
            </section>

            <section aria-labelledby="delete-scope-heading">
              <h2
                id="delete-scope-heading"
                style={{ fontSize: '1.05rem', marginBottom: '0.5rem' }}
              >
                What Data Is Deleted vs. Anonymized
              </h2>
              <ul
                style={{
                  paddingLeft: '1.25rem',
                  display: 'grid',
                  gap: '0.35rem',
                  lineHeight: 1.55,
                }}
              >
                <li>
                  <strong>Permanently Deleted:</strong> Login credentials &amp; MFA factors (<code>auth.users</code>),
                  encrypted profile (Full Name, Institutional Email, Student ID, QR Pass Token),
                  active sessions, push tokens, notification inbox, organization memberships,
                  event registrations, form submissions, and certification key assignments.
                </li>
                <li>
                  <strong>Anonymized / Retained for Institutional Audit:</strong> Historical event
                  attendance audit records and admin certification batch audit records are unlinked
                  from your personal profile (anonymized) and retained only as non-identifying
                  institutional records per university archiving policy.
                </li>
              </ul>
            </section>
          </div>
        ) : null}

        <footer
          style={{
            marginTop: '1.75rem',
            paddingTop: '1rem',
            borderTop: '1px solid var(--border, #e2e8f0)',
            display: 'flex',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: '0.75rem',
          }}
        >
          <span className="subtitle">
            Data Protection Officer: {PRIVACY_POLICY_DPO_EMAIL}
          </span>
          <a
            href="/login"
            onClick={(event) => {
              event.preventDefault();
              onNavigate('/login');
            }}
            className="btn btn-secondary"
            style={{ textDecoration: 'none' }}
          >
            Web Admin Sign In
          </a>
        </footer>
      </article>
    </main>
  );
}
