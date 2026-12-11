## ADDED Requirements

### Requirement: Profile name update enforces active session, MFA assurance, and key version
The system SHALL require profile name updates (`FR-AUTH-02`, `FR-AUTH-04`) to pass both active-session ownership verification and TOTP MFA assurance (`aal2` when enrolled), and MUST encrypt updated `full_name` values and decrypt returned `email` values using the profile row's `key_version` encryption key rather than assuming version `1`.

#### Scenario: Displaced or pre-MFA session cannot update profile name or read decrypted PII
- **WHEN** an authenticated caller invokes the profile name update operation with a pre-MFA `aal1` token on an MFA-enrolled account or a displaced single-session token
- **THEN** the database rejects the request with authorization error `42501`, leaves `full_name_enc` unchanged, and returns no `email` or `qrToken`

#### Scenario: Key-rotated profile updates and returns valid decrypted email
- **WHEN** a verified, active, MFA-satisfied caller whose profile has `key_version >= 2` updates their full name
- **THEN** the database encrypts the new `full_name_enc` and decrypts `email_enc` using the key bound to the row's `key_version`

## MODIFIED Requirements

### Requirement: Persistent mobile session storage
The mobile client SHALL store and restore authenticated Supabase JWT sessions inside encrypted native device secure storage (`FR-AUTH-01`) rather than unencrypted storage, and MUST clear persisted client query caches when session restoration finds no active session, encounters a revoked or non-retryable invalid auth error, or transitions to a different user account, while preserving persisted caches across retryable offline fetch errors.

#### Scenario: Authenticated session persists across app restarts
- **WHEN** a verified user signs in on the mobile app and restarts the application
- **THEN** the session adapter reads the stored session from Expo SecureStore and restores the authenticated user session without requiring re-login

#### Scenario: Sign-out clears persisted session
- **WHEN** the authenticated user signs out on the mobile app
- **THEN** the stored session entries are removed from Expo SecureStore, persisted query caches are wiped, and the client returns to the unauthenticated state

#### Scenario: Server-revoked or missing session wipes stale persisted cache on startup
- **WHEN** the mobile app starts after another device displaced the session (causing missing session or non-retryable refresh-token error)
- **THEN** session restoration clears persisted query caches before prompting the user to sign in again

#### Scenario: Retryable offline fetch error preserves persisted cache
- **WHEN** session restoration fails with a retryable offline network or fetch error while an existing session remains stored
- **THEN** session restoration leaves the persisted query cache intact until connectivity returns or a confirmed invalid/missing session is observed
