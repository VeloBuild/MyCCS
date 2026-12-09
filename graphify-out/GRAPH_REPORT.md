# Graph Report - spec-10-app-splash-loading  (2026-12-09)

## Corpus Check
- 285 files · ~452,436 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 24 file(s) not represented in the graph (top: (none) 14, .example 2, .lock 2)

## Summary
- 2908 nodes · 6631 edges · 173 communities (148 shown, 25 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 275 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `81ab7ef0`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Root AGENTS.md Guide
- package.json
- Governance, CI/CD & Agent Guides
- Expo App Config (app.json)
- queryClient.ts
- swipe-undo-actions.test.tsx
- Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- Requirements
- Expo App Icon & Splash Assets
- ADDED Requirements
- auth-identity.test.ts
- TypeScript Strict Config
- MyCCS Plugin Metadata
- Env Command Guard Hook
- Sensitive File Guard Hook
- src/lib/supabase.ts
- Branch Protection Script
- Skill Sync Script
- Dependabot Configuration
- OpenSpec Configuration
- overrides
- ADDED Requirements
- AnnouncementsFeedView.tsx
- coderabbit-pr-gate.md
- Design: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- Requirements
- ADDED Requirements
- web-admin/package.json
- core-schema.ts
- Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`)
- ADDED Requirements
- compilerOptions
- Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)
- adminAuth.ts
- Design System: MyCCS
- app.js
- Product
- mediaUpload.ts
- lanyard-3d-entry.mjs
- run-newman-suite.mjs
- scripts
- web-admin-gmetrix.spec.ts
- shared/forms.ts
- shared/events.ts
- dependencies
- Surface Brief: MyCCS Mobile Journey Prototype (Student + Org Officer)
- student/README.md
- compress-image/index.ts
- MyCCS Web Admin (`web-admin/`)
- Development Placeholder Seeds (`supabase/development/`)
- compress-image.test.ts
- Requirements
- ref_react
- MyCcsHubScreen.tsx
- deptOrg.ts
- Lanyard.tsx
- gmetrix-csv-push.test.ts
- security-release-audit.mjs
- ADDED Requirements
- my-certification-keys/core.ts
- Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- lanyard3dBundle.ts
- Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- useOrgMembershipForms.ts
- auth-identity.test.ts
- forms-service.test.ts
- dept-org-pages.test.ts
- imports
- Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)
- Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- services/auth.ts
- qa-security-release.test.ts
- mobile-gmetrix-keys.test.ts
- sync-attendance-scans/core.ts
- Database Schema, RLS, Grants & Encryption
- restoreAuthenticatedSession
- services/forms.ts
- build-lanyard-3d.mjs
- Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- single-session-mfa.test.ts
- Form
- ADDED Requirements
- gmetrixAdmin.ts
- edge-auth.ts
- SqliteBindValue
- Requirement: Mandatory 6-digit email OTP verification
- mobile-forms-ui.test.tsx
- offlineAttendanceDb.ts
- src/App.tsx
- OfflineAttendanceStore
- Requirement: Persistent mobile session storage
- ADDED Requirements
- PublicProfileDto
- fetchMyAttendanceRecords
- RbacActor
- Requirements
- events-attendance-backend.test.ts
- import-gmetrix-keys/core.ts
- Requirement: Deterministic institutional email blind-index lookup
- gmetrix-crypto.ts
- mobile-events-ui.test.ts
- Requirement: Persistent mobile session storage
- Requirement: Profile access control, role immutability, and admin bootstrapping
- Requirement: Server-side institutional email domain restriction
- Requirements
- Design: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)
- imports
- imports
- coderabbit-pr-gate.md
- update-full-name-migration.test.ts
- EventsAndAttendanceView.tsx
- MyCCS v1.0.0 QA and release runbook
- appPreferences.tsx
- Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)
- AppIcons.tsx
- Proposal
- Proposal: QA Hardening, Security Key-Rotation Audit & v1.0.0 Release Pipeline (`spec-08-qa-security-release`)
- Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)
- imports
- ADDED Requirements
- NotificationsScreen.tsx
- pushNotifications.ts
- sync-attendance-scans/index.ts
- spec-08-qa-security-release/tasks.md
- ADDED Requirements
- OrgDetailView.tsx
- app-splash-loading.test.tsx
- web-admin.ts
- Tasks: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)
- useEventsAndAttendance.ts
- fetchMyNotifications
- Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)
- Product Requirements Document (PRD_MyCCS.md)
- Standalone Vite+React SPA web-admin/ on Cloudflare Pages
- 2026-11-25-spec-02-core-schema-rls/design.md
- Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`)
- Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`)
- Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`)
- GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline
- dependencies
- Milestones & Per-Spec Checklist
- devDependencies
- useKeysAndAlerts.ts
- AGENTS.md
- MyCCS Documentation Synchronization & Architecture Re-Baseline Brief
- spec-08 hosted-DB rollback (2026-12-04)
- Verified @lpunetwork.edu.ph Email+Password+6-Digit OTP Auth
- ADDED Requirements
- AdminDashboardShell.tsx
- Design
- scripts
- mobile-gmetrix-keys.test.ts
- Proposal
- normalizeUuid
- AuthIdentityScreen
- compress-image/core.ts
- CertificationsAndKeysView.tsx
- DepartmentAboutView.tsx
- MyCCS Splash Logo Brief (`SCRUM-19` / `spec-10-app-splash`)
- precompressImageForUpload
- Proposal: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)
- SqliteDatabaseDriver
- MyCcsHubScreenProps
- ref_zod

## God Nodes (most connected - your core abstractions)
1. `MyCcsHubScreen()` - 73 edges
2. `AuthIdentityScreen()` - 49 edges
3. `useAppPreferences()` - 44 edges
4. `react-native` - 41 edges
5. `OfflineAttendanceStore` - 39 edges
6. `useEventsAndAttendance()` - 37 edges
7. `EventsAndAttendanceView()` - 33 edges
8. `Implementation Bug Log` - 33 edges
9. `AnimatedPressable()` - 31 edges
10. `Surfaces Touched` - 30 edges

## Surprising Connections (you probably didn't know these)
- `3. Security & Release Verifier (`scripts/verify/security-release-audit.mjs`)` --references--> `PublicProfileDto`  [INFERRED]
  openspec/changes/spec-08-qa-security-release/design.md → shared/auth.ts
- `What Changes` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/proposal.md → shared/dept-org.ts
- `1. Shared Contracts, Edge Shared Primitives & Database Migration (`shared/`, `supabase/`)` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/tasks.md → shared/dept-org.ts
- `What Changes` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-12-02-spec-06-events-and-offline-qr/proposal.md → shared/dept-org.ts
- `Risks / Trade-offs` --references--> `BootLoadingView()`  [INFERRED]
  openspec/changes/add-app-splash-loading/design.md → src/components/BootLoadingView.tsx

## Import Cycles
- None detected.

## Communities (173 total, 25 thin omitted)

### Community 0 - "Root AGENTS.md Guide"
Cohesion: 0.19
Nodes (16): Root AGENTS.md Guide, Docs Directory AGENTS.md Guide (docs/), Phase 0 Dependabot Maintenance (Root + web-admin/), PR CI Phases 1-3 (Jira, CodeQL/Snyk/CodeRabbit, Jest/Newman/Playwright), GitHub Directory AGENTS.md Guide (.github/), MyCCS Code Agent, MyCCS Copilot Instructions, MyCCS Repository Rules Instructions (+8 more)

### Community 1 - "package.json"
Cohesion: 0.08
Nodes (23): react, @supabase/supabase-js, @types/react, typescript, zod, main, name, private (+15 more)

### Community 2 - "Governance, CI/CD & Agent Guides"
Cohesion: 0.13
Nodes (11): DevSecOps Sentinel Agent, Jira-Git Workflow Agent, Postman API QA & Documentation Agent, React Native QA Specialist Agent, Jest Coverage Thresholds, Release Manager Agent, Supabase Architect Agent, Git Hygiene Rule (+3 more)

### Community 3 - "Expo App Config (app.json)"
Cohesion: 0.07
Nodes (27): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, package, predictiveBackGestureEnabled, projectId (+19 more)

### Community 4 - "queryClient.ts"
Cohesion: 0.09
Nodes (27): @react-native-async-storage/async-storage, @tanstack/query-async-storage-persister, accountTransitionQueue, asyncStoragePersister, basePersister, createAppQueryClient(), getQueryCacheGeneration(), guardedStorage (+19 more)

### Community 5 - "swipe-undo-actions.test.tsx"
Cohesion: 0.17
Nodes (16): IsoTimestampSchema, announceAccessibility(), PendingUndoableAction, TriggerUndoableActionParams, UndoableToast, useUndoableActions(), UseUndoableActionsOptions, UseUndoableActionsResult (+8 more)

### Community 6 - "Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`), What Changes, Why

### Community 7 - "Requirements"
Cohesion: 0.07
Nodes (26): auth-identity Specification, Purpose, Requirement: Deterministic institutional email blind-index lookup, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Mandatory 6-digit email OTP verification, Requirement: Permanent opaque QR token and student ID privacy, Requirement: Persistent mobile session storage, Requirement: Profile access control, role immutability, and admin bootstrapping (+18 more)

### Community 8 - "Expo App Icon & Splash Assets"
Cohesion: 0.47
Nodes (6): Android Adaptive Icon Background (Expo Blueprint Grid), Android Adaptive Icon Foreground (Blue Expo Chevron), Android Adaptive Icon Monochrome (Gray Expo Chevron), Web Favicon (Rounded Blue Expo Chevron), Primary App Icon (Composite Expo Chevron on Blueprint), Splash Screen Icon (Concentric Rings on Black Grid)

### Community 9 - "ADDED Requirements"
Cohesion: 0.11
Nodes (18): ADDED Requirements, Requirement: Events, Registrations, Attendance Scans & Records Schema with RLS (`FR-EVT-01`, `FR-ATT-02`, `SAB §6`), Requirement: Idempotent Multi-Officer Server Reconciliation & Auto-Checkout (`FR-ATT-04`, `FR-ATT-05`, `SAB §7.1`), Requirement: Mobile Events & Officer Offline Scanner UI (`FR-EVT-01`, `FR-EVT-02`, `FR-ATT-02`, `FR-ATT-04`), Requirement: Offline SQLite Officer Permanent QR Scanning & Cooldown Guard (`FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `ADR-004`, `ADR-006`), Requirement: Onsite & Online Events with Validated Meeting Links and Capacity Enforcement (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`), Requirement: Pre-Event Clock Offset Sync & Privacy-Minimized Display Roster (`FR-ATT-01`, `FR-ATT-03`, `ADR-006`, `ADR-007`), Scenario: Active student views published events and registers without cross-user attendance leakage (+10 more)

### Community 11 - "TypeScript Strict Config"
Cohesion: 0.29
Nodes (6): expo/tsconfig.base, compilerOptions, strict, types, exclude, extends

### Community 12 - "MyCCS Plugin Metadata"
Cohesion: 0.50
Nodes (3): description, name, $schema

### Community 15 - "src/lib/supabase.ts"
Cohesion: 0.09
Nodes (26): encoder, Op, SimulatedCrash, summarizeSessionValue(), utf8Bytes(), assertPublishableClientKey(), isSecretSupabaseKeyPrefix(), isServiceRoleJwt() (+18 more)

### Community 26 - "overrides"
Cohesion: 0.12
Nodes (16): minimatch, minimatch, minimatch, overrides, cross-spawn, domutils, @expo/fingerprint, glob@10 (+8 more)

### Community 27 - "ADDED Requirements"
Cohesion: 0.20
Nodes (10): ADDED Requirements, Purpose, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Permanent opaque QR token and student ID privacy, Scenario: Key version supports staged rotation, Scenario: Permanent QR token omits all raw PII, Scenario: Public and QR DTO projections exclude raw student ID, Scenario: Tampered QR token fails verification (+2 more)

### Community 28 - "AnnouncementsFeedView.tsx"
Cohesion: 0.07
Nodes (54): react-native, IdCardIcon(), MailIcon(), RefreshIcon(), SearchIcon(), UserIcon(), assertNever(), clampPercentage() (+46 more)

### Community 29 - "coderabbit-pr-gate.md"
Cohesion: 0.15
Nodes (13): devDependencies, expo-mcp, husky, jest, jest-expo, jest-junit, @playwright/test, supabase (+5 more)

### Community 30 - "Design: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.18
Nodes (11): 1. Anti-Recursion RBAC Helpers (`SECURITY DEFINER`, `STABLE`, `SET search_path = public`), 2. Tables, Triggers & Explicit `GRANT`s, 3. RLS Policy Matrix, Context, Database Schema, RLS, Grants & Encryption, Decisions, Design: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), Goals / Non-Goals (+3 more)

### Community 31 - "Requirements"
Cohesion: 0.08
Nodes (23): core-schema-rls Specification, Purpose, Requirement: Department Information Storage & Admin-Only Governance (`FR-DEPT-01`), Requirement: Mandatory Row Level Security & Explicit Grants (`ADR-005`), Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`), Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`), Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`), Requirements (+15 more)

### Community 32 - "ADDED Requirements"
Cohesion: 0.29
Nodes (7): ADDED Requirements, Requirement: Department Information Storage & Admin-Only Governance (`FR-DEPT-01`), Requirement: Mandatory Row Level Security & Explicit Grants (`ADR-005`), Scenario: Admin updates department information, Scenario: Anonymous caller accesses core tables, Scenario: Authenticated student reads department information, Scenario: Non-admin attempts to modify department information

### Community 33 - "web-admin/package.json"
Cohesion: 0.12
Nodes (15): @fontsource/jetbrains-mono, @fontsource/public-sans, react-dom, @types/node, @types/react-dom, react, @supabase/supabase-js, @types/react (+7 more)

### Community 34 - "core-schema.ts"
Cohesion: 0.12
Nodes (30): 1. Shared Core Schema Contracts & RBAC Helpers (`shared/`), AnnouncementCreateInputSchema, AnnouncementSchema, AnnouncementUpdateInput, AnnouncementUpdateInputSchema, canManageDepartmentInfo(), canManageOrganization(), canPublishAnnouncement() (+22 more)

### Community 35 - "Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`)"
Cohesion: 0.10
Nodes (20): Purpose, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Requirements, Scenario: Admin access evaluation enforces strict admin role (+12 more)

### Community 36 - "ADDED Requirements"
Cohesion: 0.06
Nodes (32): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Why, ADDED Requirements (+24 more)

### Community 37 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+10 more)

### Community 38 - "Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)"
Cohesion: 0.05
Nodes (40): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+32 more)

### Community 39 - "adminAuth.ts"
Cohesion: 0.19
Nodes (24): formatWebAdminError(), App(), handleReturnToLogin(), handleSignIn(), handleSignOut(), handleVerifyMfa(), syncBrowserPath(), checkAdminSessionHealth() (+16 more)

### Community 40 - "Design System: MyCCS"
Cohesion: 0.09
Nodes (21): Buttons, Colors, Components, Design System: MyCCS, Do:, Do's and Don'ts, Don't:, Elevation & Depth (+13 more)

### Community 41 - "app.js"
Cohesion: 0.22
Nodes (19): currentScreen(), escapeAttr(), escapeHtml(), formatEventOffset(), goTo(), hasOwnVariation(), isValidInstitutionalEmail(), isValidMeetingLink() (+11 more)

### Community 42 - "Product"
Cohesion: 0.17
Nodes (11): Accessibility & Inclusion, Brand Commitments, Capabilities and Constraints, Evidence on Hand, Operating Context, Platform, Positioning, Product (+3 more)

### Community 43 - "mediaUpload.ts"
Cohesion: 0.17
Nodes (20): expo-image-manipulator, CompressImageRequestMeta, CompressImageRequestMetaSchema, CompressImageResponseSchema, MediaKindSchema, defaultReadPreparedBlob(), FetchLike, isWebRuntime() (+12 more)

### Community 44 - "lanyard-3d-entry.mjs"
Cohesion: 0.11
Nodes (36): ANCHORS, applyInverseInertia(), BAND_BEND, BAND_COLUMNS, bodyWeight(), buildBandGeometry(), buildCardGeometry(), buildClampGeometry() (+28 more)

### Community 45 - "run-newman-suite.mjs"
Cohesion: 0.13
Nodes (23): assertSafeSpawnArgs(), buildContractCases(), buildContractCollection(), checkSecretHygiene(), collectRequests(), DEFAULT_API_DIR, DEFAULT_REPORT_DIR, escapeXml() (+15 more)

### Community 46 - "scripts"
Cohesion: 0.15
Nodes (13): scripts, android, db:test, ios, prepare, qa:newman, qa:security-audit, start (+5 more)

### Community 47 - "web-admin-gmetrix.spec.ts"
Cohesion: 0.09
Nodes (21): @playwright/test, ADMIN_PERSONA, { Buffer: NodeBuffer }, CapturedImportRequest, createSyntheticAccessToken(), createSyntheticSessionPayload(), encodeBase64Url(), MockAdminEntry (+13 more)

### Community 48 - "shared/forms.ts"
Cohesion: 0.05
Nodes (58): assertNever(), BaseEvaluationFieldMetricShape, BaseFormFieldShape, buildFieldsByIdMap(), ChoiceOptionSchema, ChoiceOptionsSchema, EventEvaluationFieldMetric, EventEvaluationFieldMetricSchema (+50 more)

### Community 49 - "shared/events.ts"
Cohesion: 0.06
Nodes (44): SafeHttpUrlSchema, AttendanceStatusSchema, AutoCheckoutMinsSchema, canManageEvent(), canScanEventAttendance(), CheckoutSourceSchema, CooldownSecsSchema, Event (+36 more)

### Community 50 - "dependencies"
Cohesion: 0.09
Nodes (22): dependencies, expo, expo-brightness, expo-image-manipulator, expo-secure-store, expo-splash-screen, expo-status-bar, @expo/ui (+14 more)

### Community 53 - "compress-image/index.ts"
Cohesion: 0.23
Nodes (12): buildPublicStorageObjectUrl(), classifyPersistenceFailure(), CompressImageRuntimeEnv, loadWasmBytes(), resolveRuntimeEnv, CachedRuntime, ensureImageMagickInitialized(), getOrCreateRuntime() (+4 more)

### Community 54 - "MyCCS Web Admin (`web-admin/`)"
Cohesion: 0.33
Nodes (5): Architecture Boundaries, Cloudflare Pages Deployment, Local Development, MyCCS Web Admin (`web-admin/`), Verification

### Community 55 - "Development Placeholder Seeds (`supabase/development/`)"
Cohesion: 0.50
Nodes (3): Development Placeholder Seeds (`supabase/development/`), Placeholder Accounts, Usage

### Community 56 - "compress-image.test.ts"
Cohesion: 0.10
Nodes (19): buildValidFormData(), HTML_BYTES, JPEG_BYTES, makeBlobFile(), makeMultipartRequest(), makeTestJwt(), makeValidToken(), nodeFs (+11 more)

### Community 57 - "Requirements"
Cohesion: 0.10
Nodes (19): dept-and-org-pages Specification, Purpose, Requirement: Department About Screen & Admin Governance (`FR-DEPT-01`), Requirement: Expiration-Aware Department & Organization Announcements Feed (`FR-DEPT-02`), Requirement: On-Device Image Pre-Compression (`SAB §7.3`, `ADR-007`), Requirement: Server-Side `compress-image` Edge Function & EXIF-Stripped WebP Pipeline (`FR-ORG-02`, `SAB §7.3`, `ADR-007`), Requirement: Two-Tier Organization Directory & Simplified Read-Only Org Page (`FR-ORG-01`, `FR-ORG-02`), Requirements (+11 more)

### Community 58 - "ref_react"
Cohesion: 0.09
Nodes (25): FormField, MAX_SHORT_TEXT_LENGTH, ConditionalFormBuilder(), createDefaultDraftField(), defaultEqualsForController(), FIELD_TYPE_OPTIONS, getMaxNumericQId(), RATING_SCALE (+17 more)

### Community 59 - "MyCcsHubScreen.tsx"
Cohesion: 0.09
Nodes (34): expo-status-bar, CcsCrestMark(), HomeIcon(), PersonIcon(), BootLoadingView(), styles, NotificationBellButton(), MorphingCurvedHeroHeader() (+26 more)

### Community 60 - "deptOrg.ts"
Cohesion: 0.11
Nodes (22): DepartmentInfoCreateInputSchema, createAnnouncement(), createDepartmentInfo(), DEFAULT_ANNOUNCEMENTS_LIMIT, DeptOrgEqFilterChain, DeptOrgListTerminal, DeptOrgOrgAnnouncementsFilterChain, DeptOrgQueryResult (+14 more)

### Community 61 - "Lanyard.tsx"
Cohesion: 0.14
Nodes (17): qrcode, react-native-webview, buildLanyardHtml(), buildQrPayload(), escapeInlineJson(), getLanyardBundleJs(), getNativeWebView(), Lanyard (+9 more)

### Community 62 - "gmetrix-csv-push.test.ts"
Cohesion: 0.06
Nodes (52): AdminDirectoryEntrySchema, CertificationKeyBatchSchema, DecryptedCertificationKeySchema, ExpoPushTokenSchema, ImportGMetrixKeysResponseSchema, IsoTimestampSchema, maskCertificationKey(), NotificationSchema (+44 more)

### Community 63 - "security-release-audit.mjs"
Cohesion: 0.20
Nodes (15): auditCryptoKeyRotation(), auditRa10173Pii(), auditReleasePipeline(), auditSqlMigrations(), auditWebAdminIsolation(), DEFAULT_REPO_ROOT, __dirname, expectRejects() (+7 more)

### Community 64 - "ADDED Requirements"
Cohesion: 0.11
Nodes (18): ADDED Requirements, Purpose, Requirement: Cache persists across app restarts, Requirement: Cached reads render immediately, Requirement: Refetch failure keeps cached content, Requirement: Sign-out invalidates all cached user data, Requirement: Single-flight concurrent fetches, Requirement: Stale-while-revalidate freshness (+10 more)

### Community 65 - "my-certification-keys/core.ts"
Cohesion: 0.13
Nodes (22): CallerActiveProfile, createMyKeysRingResolver(), DecryptedCertificationKeyDto, EncryptedCertificationKeyRow, extractCertificationMeta(), handleMyCertificationKeysRequest(), JoinedCertification, loadAllPaginatedCertificationKeyRows() (+14 more)

### Community 66 - "Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), What Changes, Why

### Community 68 - "Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.29
Nodes (7): Context, Decisions, Design: Auth & Privacy-First Identity (`spec-01-auth-identity`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs, Surfaces Touched

### Community 69 - "useOrgMembershipForms.ts"
Cohesion: 0.21
Nodes (15): isPendingFetch(), isStaleFormErrorMessage(), useEventEvaluationForms(), createForm(), fetchEventEvaluationForm(), fetchEventEvaluationMetrics(), fetchMyFormSubmission(), fetchSingleForm() (+7 more)

### Community 70 - "auth-identity.test.ts"
Cohesion: 0.15
Nodes (12): isInstitutionalEmail(), normalizeInstitutionalEmail(), OtpCodeSchema, RoleSchema, SupabaseClientEnvSchema, SupabaseServerEnvSchema, expoSecureStoreAdapter, resetSupabaseClientForTesting() (+4 more)

### Community 71 - "forms-service.test.ts"
Cohesion: 0.12
Nodes (19): UseEventEvaluationFormsParams, APPLICATION_STATUS_FILTERS, getApplicationsStatusKey(), isPendingFetch(), isStaleFormErrorMessage(), isStaleReviewErrorMessage(), useOrgMembershipForms(), UseOrgMembershipFormsParams (+11 more)

### Community 72 - "dept-org-pages.test.ts"
Cohesion: 0.10
Nodes (20): ADMIN_PROFILE, applyMockOrderSpecs(), compareMockValues(), evaluatePostgrestCondition(), HubUnderTest(), matchesPostgrestOrFilter(), MockOrderSpec, MockOrgAnnouncementsQueryParams (+12 more)

### Community 73 - "imports"
Cohesion: 0.29
Nodes (6): imports, @imagemagick/magick-wasm, ../_shared/cors, ../_shared/edge-auth, ../_shared/media-upload-constants, @supabase/supabase-js

### Community 74 - "Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)"
Cohesion: 0.05
Nodes (39): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+31 more)

### Community 75 - "Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.33
Nodes (6): 1. Shared Auth, Crypto & Identity Contracts (`shared/`), 2. Supabase Auth Hook, `profiles` Migration, RLS, Explicit `GRANT`s & Admin Seed (`supabase/`), 3. Mobile Expo SecureStore Session & Auth Flow (`root mobile app`), 4. Integration Verification & Local Gates (`tests/` & CI Parity), Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`), Workflow follow-up

### Community 76 - "services/auth.ts"
Cohesion: 0.09
Nodes (32): ActiveSessionClaim, ActiveSessionClaimSchema, ActiveSessionStatus, ActiveSessionStatusSchema, INSTITUTIONAL_EMAIL_DOMAIN, isMfaRequiredError(), MFA_REQUIRED_MESSAGE, MfaAssuranceLevel (+24 more)

### Community 77 - "qa-security-release.test.ts"
Cohesion: 0.12
Nodes (11): SyncAttendanceScansResponse, createOfflineAttendanceStore(), CommitGMetrixKeyEntry, SyncDbScanEntry, { DatabaseSync }, { execFileSync }, fs, NodeSqliteDatabase (+3 more)

### Community 78 - "mobile-gmetrix-keys.test.ts"
Cohesion: 0.12
Nodes (13): CertificationSchema, assertHttpBaseUrl(), CertificationKeyViewedRowSchema, CertificationsListTerminal, CertificationsSelectEqChain, CertificationsUpdateChain, FetchLike, fetchMyDecryptedCertificationKeys() (+5 more)

### Community 79 - "sync-attendance-scans/core.ts"
Cohesion: 0.12
Nodes (20): MAX_CLOCK_OFFSET_ABS_MS, MAX_SYNC_SCANS_PER_BATCH, CommitAttendanceScanBatchInput, CommitAttendanceScanBatchResult, handleSyncAttendanceScansRequest(), hasOnlyKeys(), isPlainObject(), isValidIsoTimestamp() (+12 more)

### Community 80 - "Database Schema, RLS, Grants & Encryption"
Cohesion: 0.40
Nodes (5): 1. Server-Side `before-user-created` Auth Hook, 2. `public.profiles` Table Schema, 3. Explicit `GRANT`s & Row Level Security, 4. Encryption, Blind Index & Opaque QR Architecture, Database Schema, RLS, Grants & Encryption

### Community 81 - "restoreAuthenticatedSession"
Cohesion: 0.13
Nodes (17): Context, Decisions, Design, Goals / Non-Goals, Risks / Trade-offs, Surfaces Touched, 1. Database Profile RPC Hardening, 2. Client Query Cache Revocation & Wipe-Race Isolation (+9 more)

### Community 82 - "services/forms.ts"
Cohesion: 0.13
Nodes (10): FormCreateInput, FormUpdateInput, ReviewMembershipApplicationResult, SubmitMembershipApplicationResult, FormsListTerminal, FormsSingleTerminal, FormsUpdateFilterChain, OrgMembershipApplicationsArraySchema (+2 more)

### Community 84 - "build-lanyard-3d.mjs"
Cohesion: 0.09
Nodes (16): config, { getDefaultConfig }, path, webAdminAbsolutePattern, webAdminDir, expo, vite, @vitejs/plugin-react (+8 more)

### Community 85 - "Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.40
Nodes (5): 2. Core Schema Migration, 3-Role RBAC RLS & Explicit `GRANT`s (`supabase/`), 3. Per-Role RLS Contract & Newman Verification Suites (`tests/api/`), 4. Integration Verification, Ponytail Audit & Local Gates, Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), Workflow follow-up

### Community 86 - "single-session-mfa.test.ts"
Cohesion: 0.14
Nodes (18): @testing-library/react-native, SESSION_REVOKED_MESSAGE, AccountSecuritySection(), AccountSecuritySectionProps, buildQrPath(), styles, getSupabaseClient(), AuthIdentityScreenProps (+10 more)

### Community 87 - "Form"
Cohesion: 0.20
Nodes (18): Exact Surfaces Touched, OrgMembershipStatus, EventEvaluationMetrics, Form, FormSchemaJson, FormSubmission, FormType, OrgMembershipApplication (+10 more)

### Community 88 - "ADDED Requirements"
Cohesion: 0.09
Nodes (21): ADDED Requirements, conditional-forms-metrics Specification, Purpose, Requirement: Attendance-Gated Single-Submission Post-Event Evaluation (`FR-FORM-02`), Requirement: Bounded Conditional Form Schema and 1-Level Visibility (`FR-FORM-01`, `ADR-010`), Requirement: Forms and Form Submissions Schema with RLS and Grants (`FR-FORM-01`, `SAB §6`), Requirement: Mobile Conditional Forms, Applications Review, and Metrics UI (`FR-FORM-01`, `FR-FORM-02`, `FR-FORM-03`, `FR-ORG-03`), Requirement: Org Membership Application Submission and Officer Review (`FR-ORG-03`, `FR-FORM-01`) (+13 more)

### Community 89 - "gmetrixAdmin.ts"
Cohesion: 0.13
Nodes (28): CertificationCreateInput, CertificationCreateInputSchema, CertificationKeyBatch, ImportGMetrixKeysResponse, PromoteFacultyResult, RejectedRowReason, CsvPreviewState, formatFileSize() (+20 more)

### Community 91 - "edge-auth.ts"
Cohesion: 0.10
Nodes (31): InstitutionalEmailSchema, AdminProfileDtoSchema, WebAdminRouteSchema, appendVaryOrigin(), CorsResolution, DenoEnvGlobal, get(), getAllowedOriginsFromEnv() (+23 more)

### Community 92 - "SqliteBindValue"
Cohesion: 0.23
Nodes (4): SqliteBindValue, NodeSqliteStatement, NodeSqliteStatement, NodeSqliteStatement

### Community 93 - "Requirement: Mandatory 6-digit email OTP verification"
Cohesion: 0.50
Nodes (4): Requirement: Mandatory 6-digit email OTP verification, Scenario: Invalid or expired OTP is rejected, Scenario: Unconfirmed signup cannot establish an active session, Scenario: Valid 6-digit OTP confirms account and issues session

### Community 94 - "mobile-forms-ui.test.tsx"
Cohesion: 0.16
Nodes (9): CACHED_FORM, EVAL_FORM, Harness(), PENDING_APP, SAMPLE_EVENT, SAMPLE_ORG, renderHookWithQuery(), createTrackedQueryClient() (+1 more)

### Community 95 - "offlineAttendanceDb.ts"
Cohesion: 0.04
Nodes (41): RejectedAttendanceScan, ApplySyncBatchOutcomeParams, ApplySyncBatchOutcomeResult, buildUpsertEventRosterSql(), CachedEventAttendanceConfigInput, CachedEventAttendanceConfigSchema, COUNT_ALL_PENDING_SQL, COUNT_PENDING_BY_EVENT_SQL (+33 more)

### Community 96 - "src/App.tsx"
Cohesion: 0.24
Nodes (9): AdminProfileDto, AdminDashboardShellProps, AdminWorkspaceTab, GMetrixImportPanelProps, LoginView(), LoginViewProps, getWebAdminSupabaseClient(), getWebAdminSupabaseConfig() (+1 more)

### Community 97 - "OfflineAttendanceStore"
Cohesion: 0.20
Nodes (5): readScannerHistory(), mapAttendanceScanRow(), OfflineAttendanceStore, FlushPendingScansParams, ScanStudentQrOfflineParams

### Community 98 - "Requirement: Persistent mobile session storage"
Cohesion: 0.18
Nodes (10): ADDED Requirements, MODIFIED Requirements, Requirement: Persistent mobile session storage, Requirement: Profile name update enforces active session, MFA assurance, and key version, Scenario: Authenticated session persists across app restarts, Scenario: Displaced or pre-MFA session cannot update profile name or read decrypted PII, Scenario: Key-rotated profile updates and returns valid decrypted email, Scenario: Retryable offline fetch error preserves persisted cache (+2 more)

### Community 99 - "ADDED Requirements"
Cohesion: 0.12
Nodes (16): ADDED Requirements, Purpose, qa-security-release Specification, Requirement: Automated RA 10173 Security Audit and Optional Staging Playwright Smoke Check (`SAB §8`, `FR-ATT`, `FR-CERT`), Requirement: EAS Build Profiles, Cloudflare Pages, and Post-Merge Phase 4/5 CD Wiring (`CI/CD Spec §3–4`, `ADR-009`), Requirement: Free-Tier TOTP 2FA (`FR-AUTH`, `SAB §8`), Requirement: Multi-Version PII Decryption and Service-Role Key Rotation RPC (`SAB §8`, `ADR-008`, `FR-AUTH`), Requirement: Real Newman API Suite Execution in CI (`CI/CD Spec §3`) (+8 more)

### Community 100 - "PublicProfileDto"
Cohesion: 0.25
Nodes (7): 1. PostgreSQL PII Key Rotation (`20261204000001_spec08_qa_security_key_rotation.sql`), 2. Newman API Suite Runner (`scripts/run-newman-suite.mjs`), 3. Security & Release Verifier (`scripts/verify/security-release-audit.mjs`), 4. EAS & CI/CD Cutover (`eas.json`, `.github/workflows/ci.yml`), Core Data Shapes & Domain Contracts, Design: QA Hardening, Security Key-Rotation Audit & v1.0.0 Release Pipeline (`spec-08-qa-security-release`), Scope & Touched Surfaces

### Community 101 - "fetchMyAttendanceRecords"
Cohesion: 0.16
Nodes (10): createEvent(), EventsListTerminal, EventsSelectChain, EventsSingleTerminal, EventsTableBuilder, fetchEventAttendanceRecords(), fetchMyAttendanceRecords(), getSession() (+2 more)

### Community 102 - "RbacActor"
Cohesion: 0.16
Nodes (24): Announcement, AnnouncementCreateInput, DepartmentInfo, DepartmentInfoCreateInput, DepartmentInfoUpdateInput, Organization, OrganizationUpdateInput, OrgMembership (+16 more)

### Community 103 - "Requirements"
Cohesion: 0.12
Nodes (16): gmetrix-csv-and-push Specification, Purpose, Requirement: Authenticated Mobile Certification Directory, My Keys & In-App Alerts (`FR-CERT-01`, `FR-CERT-05`), Requirement: Blind-Index Matching, Idempotent Partial Commit & Sanitized Fallback CSV (`FR-CERT-02`, `FR-CERT-03`, `FR-CERT-04`), Requirement: Certification, Encrypted Key, Notification & Push Token Schema with RLS (`FR-CERT-01`, `ADR-008`, `SAB §6`), Requirement: Content-Free Expo Push Notifications (`FR-CERT-05`, `SAB §7.2`), Requirement: Web Admin GMetrix Distribution & Faculty-to-Admin Promotion UI (`FR-CERT-02`, `FR-CERT-04`, `FR-AUTH-02`, `ADR-009`), Requirements (+8 more)

### Community 104 - "events-attendance-backend.test.ts"
Cohesion: 0.07
Nodes (58): Surfaces Touched, 1. Shared Event Contracts & Pure Attendance Engine (`shared/`), AttendanceRecordSchema, EventBootstrapResponseSchema, EventRosterEntrySchema, EventUpdateInputSchema, OnlineMeetingUrlSchema, SyncAttendanceScansRequestSchema (+50 more)

### Community 105 - "import-gmetrix-keys/core.ts"
Cohesion: 0.08
Nodes (39): CallerProfileRecord, CertificationRecord, ChainableRpcQuery, CommitGMetrixKeyBatchResult, createImportSecretsResolver(), createRpcDatabaseAdapter(), DEFAULT_PUSH_BUDGET_MS, EXPO_PUSH_MAX_CONCURRENCY (+31 more)

### Community 106 - "Requirement: Deterministic institutional email blind-index lookup"
Cohesion: 0.67
Nodes (3): Requirement: Deterministic institutional email blind-index lookup, Scenario: Different emails produce distinct blind indexes, Scenario: Equivalent email casing and whitespace produce identical blind index

### Community 107 - "gmetrix-crypto.ts"
Cohesion: 0.12
Nodes (38): Surfaces Touched, computeEmailBlindIndex(), DecryptedPiiPayload, decryptPii(), EncryptedPiiPayload, encryptPii(), generateOpaqueQrToken(), rotateEncryptedPii() (+30 more)

### Community 108 - "mobile-events-ui.test.ts"
Cohesion: 0.08
Nodes (22): MobileHubRoute, EventBootstrapResponse, UseEventsAndAttendanceParams, UploadAttendanceScanBatchFn, CachedHarness(), createMockEventsClient(), createNodeSqliteDriver(), createSqliteStore() (+14 more)

### Community 109 - "Requirement: Persistent mobile session storage"
Cohesion: 0.67
Nodes (3): Requirement: Persistent mobile session storage, Scenario: Authenticated session persists across app restarts, Scenario: Sign-out clears persisted session

### Community 110 - "Requirement: Profile access control, role immutability, and admin bootstrapping"
Cohesion: 0.67
Nodes (3): Requirement: Profile access control, role immutability, and admin bootstrapping, Scenario: Initial admin bootstrap and faculty promotion, Scenario: Student reads own profile but cannot read peers or escalate role

### Community 111 - "Requirement: Server-side institutional email domain restriction"
Cohesion: 0.67
Nodes (3): Requirement: Server-side institutional email domain restriction, Scenario: Institutional email signup is accepted, Scenario: Non-institutional email signup is rejected server-side

### Community 112 - "Requirements"
Cohesion: 0.10
Nodes (20): events-and-offline-qr Specification, Purpose, Requirement: Events, Registrations, Attendance Scans & Records Schema with RLS (`FR-EVT-01`, `FR-ATT-02`, `SAB §6`), Requirement: Idempotent Multi-Officer Server Reconciliation & Auto-Checkout (`FR-ATT-04`, `FR-ATT-05`, `SAB §7.1`), Requirement: Mobile Events & Officer Offline Scanner UI (`FR-EVT-01`, `FR-EVT-02`, `FR-ATT-02`, `FR-ATT-04`), Requirement: Offline SQLite Officer Permanent QR Scanning & Cooldown Guard (`FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `ADR-004`, `ADR-006`), Requirement: Onsite & Online Events with Validated Meeting Links and Capacity Enforcement (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`), Requirement: Pre-Event Clock Offset Sync & Privacy-Minimized Display Roster (`FR-ATT-01`, `FR-ATT-03`, `ADR-006`, `ADR-007`) (+12 more)

### Community 113 - "Design: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)"
Cohesion: 0.17
Nodes (11): 1. RPC-Owned Submissions vs Direct PostgREST Inserts on `form_submissions`, 2. Bounded Field Model & 1-Level `visibleIf` Enforcement, 3. Post-Event Evaluation Eligibility Across Onsite & Online Modalities, 4. RLS Policies, Explicit `GRANT`s & RA 10173 Privacy Rules, 5. Per-Form Evaluation Metrics Scope (`get_event_evaluation_metrics`), Context, Decisions, Design: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`) (+3 more)

### Community 114 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, ../_shared/gmetrix-csv, @supabase/supabase-js

### Community 115 - "imports"
Cohesion: 0.33
Nodes (5): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 117 - "update-full-name-migration.test.ts"
Cohesion: 0.18
Nodes (10): AUDIT_SCRIPT, { execFileSync }, fs, HARDENED_MIGRATION, MIGRATIONS_DIR, ORIGINAL_MIGRATION, os, path (+2 more)

### Community 118 - "EventsAndAttendanceView.tsx"
Cohesion: 0.12
Nodes (28): UX Laws Embedded Across Every Surface, formatManilaDateTime(), ClockIcon(), OrgsIcon(), PlusIcon(), EVENT_STATUSES, EventDateField, EventDatePart (+20 more)

### Community 119 - "MyCCS v1.0.0 QA and release runbook"
Cohesion: 0.20
Nodes (9): Cloudflare Pages environment variables, GitHub Actions secrets, MyCCS v1.0.0 QA and release runbook, Physical-device QA matrix, Production secrets and vault inventory, RA 10173 PII key-rotation dry-run and live execution, Release cutover procedure, Supabase Edge Function secrets and Auth settings (+1 more)

### Community 120 - "appPreferences.tsx"
Cohesion: 0.11
Nodes (20): requestPasswordReset(), updateAccountPassword(), AppPreferencesContext, AppPreferencesContextValue, hydrate(), AppPreferencesProviderProps, CCS_CREST_DARK_COLORS, CcsCrestPalette (+12 more)

### Community 121 - "Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)"
Cohesion: 0.22
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`), What Changes, Why

### Community 122 - "AppIcons.tsx"
Cohesion: 0.10
Nodes (39): PublicProfileDto, BellIcon(), CheckCircleIcon(), CloseIcon(), EventsIcon(), ExpandIcon(), EyeIcon(), EyeOffIcon() (+31 more)

### Community 123 - "Proposal"
Cohesion: 0.22
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope (MVP Cutline — `docs/jira/PRD_MyCCS.md`), Proposal, What Changes, Why

### Community 124 - "Proposal: QA Hardening, Security Key-Rotation Audit & v1.0.0 Release Pipeline (`spec-08-qa-security-release`)"
Cohesion: 0.22
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: QA Hardening, Security Key-Rotation Audit & v1.0.0 Release Pipeline (`spec-08-qa-security-release`), What Changes, Why

### Community 125 - "Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)"
Cohesion: 0.25
Nodes (7): 1. Shared Contracts & Pure Conditional Form Engine, 2. Database Schema, RLS, Grants & PostgreSQL RPCs, 3. Mobile Data Services & Hooks (Feature-First), 4. Minimal Mobile UI Integration, 5. Quality Gates, Audits & Emulator Verification, Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`), Workflow follow-up

### Community 126 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/attendance-engine, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 127 - "ADDED Requirements"
Cohesion: 0.22
Nodes (8): ADDED Requirements, Requirement: Least-privilege token permissions and immutable CI supply-chain pinning, Requirement: Open Dependabot security advisories are resolved, Requirement: Pre-merge CI jobs never receive privileged release or staging secrets, Scenario: Post-merge push jobs receive their required scoped secrets, Scenario: Pull request CI executes without EXPO_TOKEN or NEWMAN_ENV_FILE, Scenario: Security advisories closed with passing lockfile and tests, Scenario: Workflow uses pinned Snyk action and pinned CLIs

### Community 128 - "NotificationsScreen.tsx"
Cohesion: 0.23
Nodes (11): NotificationType, FILTER_OPTIONS, FilterOption, formatNotificationTypeLabel(), getEmptyStateCopy(), getTypePillColors(), NotificationFilterId, NotificationsScreen() (+3 more)

### Community 129 - "pushNotifications.ts"
Cohesion: 0.21
Nodes (10): Decisions, ParsedNotificationDeepLinkRoute, PushPlatform, PushPlatformSchema, NotificationDeepLinkRoute, PushTokenDriver, registerDevicePushToken(), RegisteredPushToken (+2 more)

### Community 130 - "sync-attendance-scans/index.ts"
Cohesion: 0.18
Nodes (14): createEdgeSessionVerifier(), EdgeSessionRpcClientLike, SupabaseEdgeRuntimeEnv, createQrSecretResolver(), createSyncRpcDatabaseAdapter(), RpcCallerLike, SyncAttendanceScansDeps, CachedRuntime (+6 more)

### Community 132 - "ADDED Requirements"
Cohesion: 0.11
Nodes (18): ADDED Requirements, Requirement: Accessible initial-loading state, Requirement: Branded native splash without a blank launch frame, Requirement: No sign-in flash for returning users, Requirement: Reduce motion honored on launch transition, Requirement: Session restore settles on every outcome, Requirement: Splash held until boot gates settle, Requirement: Splash is bounded by a timeout (+10 more)

### Community 133 - "OrgDetailView.tsx"
Cohesion: 0.11
Nodes (48): Surfaces Touched, 1. Shared Media & Department/Org Contracts (`shared/`), Implementation Bug Log, AnnouncementFilter, buildOrganizationTree(), compareAnnouncementsNewestFirst(), compareIsoTimestamps(), compareOrgsByName() (+40 more)

### Community 134 - "app-splash-loading.test.tsx"
Cohesion: 0.05
Nodes (45): App(), Context, Decisions, Design, Goals / Non-Goals, Migration Plan, Open Questions, Risks / Trade-offs (+37 more)

### Community 135 - "web-admin.ts"
Cohesion: 0.11
Nodes (23): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+15 more)

### Community 136 - "Tasks: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)"
Cohesion: 0.20
Nodes (7): events-and-offline-qr Specification, Purpose, 2. Database Migration, RLS, Reconciliation RPCs & Edge Function (`supabase/`, `tests/api/`, `tests/unit/`), 4. Mobile Events & Officer Offline QR Scanner UI (`src/hooks/`, `src/components/`, `src/screens/`, `tests/unit/`), 5. Full Verification, Audits, CodeRabbit & Coverage Gates, Tasks: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`), Workflow follow-up

### Community 137 - "useEventsAndAttendance.ts"
Cohesion: 0.08
Nodes (44): AttendanceRecord, RejectedAttendanceScanReason, SyncAttendanceScanInput, SyncAttendanceScansResponseSchema, VisibleEvent, OfficerQrScannerViewProps, EMPTY_SCANNER_SCANS, getErrorMessage() (+36 more)

### Community 138 - "fetchMyNotifications"
Cohesion: 0.40
Nodes (6): CertificationsTableBuilder, fetchActiveCertifications(), fetchMyNotifications(), markAllNotificationsRead(), markCertificationKeyViewed(), markNotificationRead()

### Community 139 - "Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)"
Cohesion: 0.29
Nodes (7): Context, Core Data Shapes, Database Schema, RLS, Grants & Privacy, Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs

### Community 140 - "Product Requirements Document (PRD_MyCCS.md)"
Cohesion: 0.22
Nodes (12): Documentation SSOT Boundaries, CI/CD Pipeline Specification, Agile Project Brief & Proposal, 4-Sprint Agile Delivery Roadmap, SMART Objectives (<200ms QR, <10s 500-row CSV, 100% Sync), Git Branching & Version Control Strategy, Bounded Conditional Form Builder (JSONB + Zod), Product Requirements Document (PRD_MyCCS.md) (+4 more)

### Community 141 - "Standalone Vite+React SPA web-admin/ on Cloudflare Pages"
Cohesion: 0.15
Nodes (13): Shared Contracts (shared/), Post-Merge CD Phases 4-5 (Expo EAS, Cloudflare Pages, Supabase), SQL-Seeded Admin Bootstrapping & Faculty Promotion, Web Admin GMetrix CSV Key Distribution, Offline-First Permanent QR Attendance, Edge Function: compress-image (EXIF Strip & WebP), Content-Free Expo Push Notifications, Edge Function: import-gmetrix-keys (+5 more)

### Community 143 - "Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`)"
Cohesion: 0.40
Nodes (5): Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`), Scenario: Organization officer approves a member application, Scenario: Organization officer attempts to promote a member to officer, Scenario: Student attempts to self-approve or claim officer role, Scenario: Student submits a pending membership application

### Community 144 - "Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`)"
Cohesion: 0.40
Nodes (5): Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`), Scenario: Assigned officer customizes their organization page, Scenario: Creating a Sub-Organization under a Main Organization, Scenario: Officer attempts to edit another organization, Scenario: Rejecting three-level nesting or self-parenting

### Community 145 - "Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`)"
Cohesion: 0.50
Nodes (4): Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`), Scenario: Officer attempts to publish a department-wide or cross-org announcement, Scenario: Officer publishes an announcement for their assigned organization, Scenario: Student reads active global and joined-organization announcements

### Community 146 - "GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline"
Cohesion: 0.25
Nodes (11): DevSecOps Sentinel Agent, Jira-Git Workflow Agent, React Native QA Specialist Agent, Release Manager Agent, CI Phase 3: Automated QA (Jest, Newman, Playwright), CI Phase 5: Production Deploy (Web Admin & Supabase), CI Phase 4: Expo EAS Build, CI Phase 1: Jira Ticket Validation (+3 more)

### Community 147 - "dependencies"
Cohesion: 0.29
Nodes (7): dependencies, @fontsource/jetbrains-mono, @fontsource/public-sans, react, react-dom, @supabase/supabase-js, zod

### Community 148 - "Milestones & Per-Spec Checklist"
Cohesion: 0.25
Nodes (8): Milestone 1 — Foundation, Auth & Security (Sprint 1), Milestone 2 — Org Hub, Media & GMetrix Distribution (Sprint 2), Milestone 3 — Events, Offline Attendance & Conditional Forms (Sprint 3), Milestone 4 — Hardening, QA & Production Cutover (Sprint 4), Milestones & Per-Spec Checklist, MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker, Ponytail Implementation Rules (Apply to Every Spec), Ponytail Shortcut Ledger

### Community 149 - "devDependencies"
Cohesion: 0.29
Nodes (7): devDependencies, @types/node, @types/react, @types/react-dom, typescript, vite, @vitejs/plugin-react

### Community 150 - "useKeysAndAlerts.ts"
Cohesion: 0.26
Nodes (11): errorText(), isKeysRoute(), mergeReadNotificationOverrides(), mergeViewedKeyOverrides(), useKeysAndAlerts(), adaptCertificationsSupabaseClient(), adaptPushTokensRpcClient(), LinkingLike (+3 more)

### Community 151 - "AGENTS.md"
Cohesion: 0.33
Nodes (5): Mandatory Rules, Mandatory UI/UX Skills Rule, Mobile App Source Agent Instructions (`src/`), Purpose, References

### Community 153 - "spec-08 hosted-DB rollback (2026-12-04)"
Cohesion: 0.40
Nodes (4): Rollback (single transaction, restores captured bodies/ACLs/policies), spec-08 hosted-DB rollback (2026-12-04), Verify after rollback, What push changed

### Community 154 - "Verified @lpunetwork.edu.ph Email+Password+6-Digit OTP Auth"
Cohesion: 0.50
Nodes (3): Verified @lpunetwork.edu.ph Email+Password+6-Digit OTP Auth, Server-Side before-user-created @lpunetwork.edu.ph Auth Hook, Resend Custom SMTP (6-Digit Verification OTP)

### Community 155 - "ADDED Requirements"
Cohesion: 0.33
Nodes (5): ADDED Requirements, Requirement: Account-switch cache isolation across logins, Requirement: Post-wipe persistence barrier prevents in-flight cache resurrection, Scenario: Different account login wipes previous user queries, Scenario: In-flight callback resolving during async storage wipe does not re-persist

### Community 156 - "AdminDashboardShell.tsx"
Cohesion: 0.29
Nodes (9): AdminDirectoryEntry, AdminDashboardShell(), handleTabKeyDown(), selectTab(), FacultyPromotionPanel(), handlePromoteSubmit(), FacultyPromotionPanelProps, listAdminProfiles() (+1 more)

### Community 157 - "Design"
Cohesion: 0.33
Nodes (5): Context, Decisions, Design, Goals / Non-Goals, Risks / Trade-offs

### Community 158 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, preview, typecheck

### Community 160 - "mobile-gmetrix-keys.test.ts"
Cohesion: 0.11
Nodes (17): @tanstack/react-query, Certification, Notification, CertificationProviderGroup, CertificationsAndKeysViewProps, NotificationsScreenProps, UseKeysAndAlertsResult, CertificationsQueryResult (+9 more)

### Community 161 - "Proposal"
Cohesion: 0.29
Nodes (6): Capabilities, Modified Capabilities, New Capabilities, Proposal, What Changes, Why

### Community 163 - "AuthIdentityScreen"
Cohesion: 0.17
Nodes (22): 1. Setup — plugin, assets, tracking, 2. Boot gate logic (pure, testable), 3. Wiring and UI, 4. Verification, Tasks, extractSessionIdFromAccessToken(), toPublicProfileDto(), clearPersistedQueryCache() (+14 more)

### Community 164 - "compress-image/core.ts"
Cohesion: 0.16
Nodes (16): CompressImageAuthContext, detectImageMimeFromMagicBytes(), FormDataLike, handleCompressImageRequest(), isAllowedInputMime(), isBlobLike(), isMediaKind(), MAX_BODY_BYTES (+8 more)

### Community 165 - "CertificationsAndKeysView.tsx"
Cohesion: 0.31
Nodes (8): CertsIcon(), CertificationsAndKeysView(), formatNotificationTypeLabel(), groupCertificationsByProvider(), KeysSectionId, SECTION_TABS, styles, CCS_CREST_MONO_FONT

### Community 166 - "DepartmentAboutView.tsx"
Cohesion: 0.19
Nodes (18): BackIcon(), MapPinIcon(), ScanIcon(), areLeadershipEntriesEqual(), DepartmentAboutView(), DepartmentEditForm(), escapeLeadershipField(), formatLeadershipLines() (+10 more)

### Community 167 - "MyCCS Splash Logo Brief (`SCRUM-19` / `spec-10-app-splash`)"
Cohesion: 0.25
Nodes (7): 1. Brief, 2. Concept Rationale, 3. Colour Values, 4. Test Results, 5. Deliverables, Android 12+ Safe-Zone Geometry, MyCCS Splash Logo Brief (`SCRUM-19` / `spec-10-app-splash`)

### Community 168 - "precompressImageForUpload"
Cohesion: 0.25
Nodes (4): ImageManipulatorContextLike, ImageManipulatorDriver, ManipulatedImageRef, precompressImageForUpload()

### Community 169 - "Proposal: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`), What Changes, Why

### Community 171 - "MyCcsHubScreenProps"
Cohesion: 0.38
Nodes (5): DecryptedCertificationKey, UseKeysAndAlertsParams, MyCcsHubScreenProps, CertificationsSupabaseClient, PushTokensRpcClient

### Community 172 - "ref_zod"
Cohesion: 0.40
Nodes (3): extractZodIssueMessage(), mapStatusToHumanMessage(), ZodLikeIssue

## Knowledge Gaps
- **37 isolated node(s):** `@supabase/supabase-js`, `@types/qrcode`, `react`, `zod`, `@types/jest` (+32 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 1259 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **25 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Implementation Bug Log` connect `OrgDetailView.tsx` to `useEventsAndAttendance.ts`, `Milestones & Per-Spec Checklist`, `useKeysAndAlerts.ts`, `AdminDashboardShell.tsx`, `DepartmentAboutView.tsx`, `adminAuth.ts`, `run-newman-suite.mjs`, `shared/forms.ts`, `ref_react`, `MyCcsHubScreen.tsx`, `deptOrg.ts`, `gmetrix-csv-push.test.ts`, `useOrgMembershipForms.ts`, `forms-service.test.ts`, `gmetrixAdmin.ts`, `edge-auth.ts`, `OfflineAttendanceStore`, `import-gmetrix-keys/core.ts`, `gmetrix-crypto.ts`, `EventsAndAttendanceView.tsx`, `AppIcons.tsx`?**
  _High betweenness centrality (0.065) - this node is a cross-community bridge._
- **Are the 12 inferred relationships involving `MyCcsHubScreen()` (e.g. with `Decisions` and `Decisions`) actually correct?**
  _`MyCcsHubScreen()` has 12 INFERRED edges - model-reasoned connections that need verification._
- **What connects `@supabase/supabase-js`, `@types/qrcode`, `react` to the rest of the system?**
  _37 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.08333333333333333 - nodes in this community are weakly interconnected._
- **Why does `MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker` connect `Milestones & Per-Spec Checklist` to `Product Requirements Document (PRD_MyCCS.md)`, `OrgDetailView.tsx`?**
  _High betweenness centrality (0.052) - this node is a cross-community bridge._
- **Are the 13 inferred relationships involving `AuthIdentityScreen()` (e.g. with `Context` and `Decisions`) actually correct?**
  _`AuthIdentityScreen()` has 13 INFERRED edges - model-reasoned connections that need verification._
- **Should `Governance, CI/CD & Agent Guides` be split into smaller, more focused modules?**
  _Cohesion score 0.1286549707602339 - nodes in this community are weakly interconnected._