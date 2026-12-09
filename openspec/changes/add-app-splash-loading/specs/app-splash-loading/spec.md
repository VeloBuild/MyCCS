## ADDED Requirements

### Requirement: Branded native splash without a blank launch frame

The mobile app SHALL display a branded native splash (`assets/splash-icon.png` on the design-token brand background) from process start until the app signals readiness, and SHALL NOT show a blank or default OS launch frame. (`FR-AUTH`)

#### Scenario: Cold start shows the branded splash

- **WHEN** the user launches the app from a terminated state
- **THEN** the branded splash is visible immediately and remains until readiness is signalled

### Requirement: Splash held until boot gates settle

The native splash SHALL be hidden exactly once, only after preference hydration, query-cache restoration, and session restore have each settled. A failed or corrupt cache restore SHALL count as settled. (`FR-AUTH`)

#### Scenario: All gates settle

- **WHEN** preferences are hydrated, the query cache has restored (or failed), and session restore has finished
- **THEN** the splash is hidden once and the first rendered frame uses the stored theme

#### Scenario: Corrupt cache does not block launch

- **WHEN** the persisted query cache fails to restore
- **THEN** the cache gate is treated as settled and the app launches with a cold fetch

### Requirement: Splash is bounded by a timeout

The splash SHALL NOT be held longer than the boot timeout (default 4 seconds) regardless of connectivity or storage latency. (`FR-AUTH`)

#### Scenario: Slow session restore

- **WHEN** a gate has not settled when the timeout elapses
- **THEN** the splash is hidden and the in-app initial-loading state is shown until session restore settles

#### Scenario: Offline cold start

- **WHEN** the app cold-starts with no connectivity
- **THEN** the user reaches the loading state or sign-in screen within the timeout and is never stuck on the splash

### Requirement: Session restore settles on every outcome

Session restore SHALL report a settled signal for every outcome: no session, revoked session, MFA pending, authenticated, and error. Restore behavior itself (storage, MFA, revocation) SHALL NOT change. (`FR-AUTH`)

#### Scenario: Each restore outcome settles the gate

- **WHEN** restore ends as signed-out, revoked, MFA-pending, authenticated, or errored
- **THEN** the session gate is marked settled exactly once for that outcome

### Requirement: No sign-in flash for returning users

While session restore is pending the app SHALL show the initial-loading state and SHALL NOT render the sign-in form. (`FR-AUTH`)

#### Scenario: Returning user with a valid session

- **WHEN** a user with a stored valid session launches the app
- **THEN** the sign-in form is never rendered and the authenticated hub appears after restore

#### Scenario: First-time or signed-out user

- **WHEN** no session exists
- **THEN** restore settles and the sign-in form appears without an intermediate flash of other content

### Requirement: Accessible initial-loading state

The initial-loading state SHALL expose a progress role with the label "Loading MyCCS", be announced politely to screen readers, use theme tokens meeting 4.5:1 contrast in light and dark, and remain unclipped at 200 % font scale. (`FR-AUTH`)

#### Scenario: Screen reader and large text

- **WHEN** the loading state is shown with a screen reader on or the largest system font size
- **THEN** "Loading MyCCS" is announced and no text or control is clipped or overlapped

### Requirement: Reduce motion honored on launch transition

The splash-to-app transition SHALL be an immediate swap when `reduceMotion` is enabled and a short fade (200 ms) otherwise. (`FR-AUTH`)

#### Scenario: Reduce motion enabled

- **WHEN** `reduceMotion` is true at launch
- **THEN** the app appears with no fade animation
