## ADDED Requirements

### Requirement: Post-wipe persistence barrier prevents in-flight cache resurrection
The client query cache persister (`FR-DEPT`, `FR-ORG`, `FR-EVT`, `FR-ATT`, `FR-CERT`, `FR-FORM`) SHALL cancel active queries, suppress all disk persistence throughout the full asynchronous cache-wipe window, and perform a final in-memory cache clear after storage removal completes so concurrent hook callbacks cannot resurrect cleared user data.

#### Scenario: In-flight callback resolving during async storage wipe does not re-persist
- **WHEN** a user signs out or is revoked while an in-flight hook write attempts to update query data before disk deletion settles
- **THEN** persistence is skipped for the entire wipe operation, active queries are cancelled, and both memory and storage remain empty once the wipe completes

### Requirement: Account-switch cache isolation across logins
The mobile client SHALL ensure no cached queries from a prior account remain hydrated or persisted when a different user authenticates on the same device (`FR-AUTH-01`).

#### Scenario: Different account login wipes previous user queries
- **WHEN** User A's cached queries exist in memory or persistent storage and User B completes sign-in, OTP verification, or MFA verification on the same device
- **THEN** all cached queries belonging to any prior profile are cleared before User B's workspace renders
