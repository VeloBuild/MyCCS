# Graph Report - MyCCS  (2026-12-02)

## Corpus Check
- 194 files · ~288,074 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: (none) 13, .example 2, .lock 2)

## Summary
- 1944 nodes · 4083 edges · 126 communities (104 shown, 22 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 200 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `38c998bc`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Root AGENTS.md Guide
- package.json
- Governance, CI/CD & Agent Guides
- Expo App Config (app.json)
- core-schema.ts
- deptOrg.ts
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
- MyCcsHubScreen.tsx
- coderabbit-pr-gate.md
- Design: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- Requirements
- ADDED Requirements
- web-admin/package.json
- OrgDetailView.tsx
- Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`)
- ADDED Requirements
- compilerOptions
- Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)
- adminAuth.ts
- Design System: MyCCS
- app.js
- Product
- mediaUpload.ts
- dept-org-pages.test.ts
- devDependencies
- scripts
- web-admin-gmetrix.spec.ts
- gmetrix-csv-push.test.ts
- web-admin-scaffold.test.ts
- dependencies
- Surface Brief: MyCCS Mobile Journey Prototype (Student + Org Officer)
- student/README.md
- core.ts
- MyCCS Web Admin (`web-admin/`)
- Development Placeholder Seeds (`supabase/development/`)
- compress-image.test.ts
- Requirements
- compress-image/index.ts
- SupabaseStorageAdapter
- dept-org.ts
- Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- web-admin.ts
- web-admin-scaffold.test.ts
- import-gmetrix-keys/core.ts
- Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- 2026-11-25-spec-02-core-schema-rls/design.md
- Available Project Skill (`.claude/skills/myccs-workflow/`)
- Database Schema, RLS, Grants & Encryption
- Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`)
- Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`)
- Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- imports
- Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)
- Requirement: Mandatory 6-digit email OTP verification
- Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`)
- certifications.ts
- Requirement: Deterministic institutional email blind-index lookup
- Requirement: Persistent mobile session storage
- Requirement: Profile access control, role immutability, and admin bootstrapping
- Requirement: Server-side institutional email domain restriction
- metro.config.js
- Milestones & Per-Spec Checklist
- useEventsAndAttendance.ts
- DepartmentAboutView.tsx
- sync-attendance-scans/index.ts
- gmetrixAdmin.ts
- Tasks: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)
- Surfaces Touched
- import-gmetrix-keys/index.ts
- src/App.tsx
- shared/auth.ts
- offlineAttendanceDb.ts
- services/events.ts
- OfflineAttendanceStore
- gmetrix-crypto.ts
- offline-attendance-sqlite.test.ts
- my-certification-keys/core.ts
- events-attendance-backend.test.ts
- Requirements
- _shared/attendance-engine.ts
- services/events.ts
- MyCCS Repository Rules (rules.md)
- offlineAttendanceSync.ts
- mobile-events-ui.test.ts
- Standalone Vite+React SPA web-admin/ on Cloudflare Pages
- Product Requirements Document (PRD_MyCCS.md)
- GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline
- Requirements
- formatWebAdminError
- imports
- imports
- MyCCS Documentation Synchronization & Architecture Re-Baseline Brief
- sync-attendance-scans/core.ts
- EventsAndAttendanceView.tsx
- CertificationsAndKeysView.tsx
- pushNotifications.ts
- useKeysAndAlerts.ts
- secure-store.verify.ts
- mobile-gmetrix-keys.test.ts
- imports
- OfflineAttendanceTransaction
- precompressImageForUpload

## God Nodes (most connected - your core abstractions)
1. `OfflineAttendanceStore` - 39 edges
2. `MyCcsHubScreen()` - 38 edges
3. `useEventsAndAttendance()` - 34 edges
4. `Surfaces Touched` - 30 edges
5. `Implementation Bug Log` - 24 edges
6. `useKeysAndAlerts()` - 23 edges
7. `handleImportGMetrixKeysRequest()` - 22 edges
8. `RbacActor` - 19 edges
9. `GMetrixImportPanel()` - 19 edges
10. `Organization` - 18 edges

## Surprising Connections (you probably didn't know these)
- `What Changes` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/proposal.md → shared/dept-org.ts
- `1. Shared Contracts, Edge Shared Primitives & Database Migration (`shared/`, `supabase/`)` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/tasks.md → shared/dept-org.ts
- `What Changes` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-12-02-spec-06-events-and-offline-qr/proposal.md → shared/dept-org.ts
- `Goals / Non-Goals` --references--> `AuthIdentityScreen()`  [INFERRED]
  openspec/changes/archive/2026-11-27-spec-04-dept-and-org-pages/design.md → src/screens/AuthIdentityScreen.tsx
- `Context` --references--> `MyCcsHubScreen()`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/design.md → src/screens/MyCcsHubScreen.tsx

## Import Cycles
- None detected.

## Communities (126 total, 22 thin omitted)

### Community 0 - "Root AGENTS.md Guide"
Cohesion: 0.16
Nodes (18): Root AGENTS.md Guide, Phase 0 Dependabot Maintenance (Root + web-admin/), CI/CD Pipeline Specification, Post-Merge CD Phases 4-5 (Expo EAS, Cloudflare Pages, Supabase), PR CI Phases 1-3 (Jira, CodeQL/Snyk/CodeRabbit, Jest/Newman/Playwright), Git Branching & Version Control Strategy, GitHub Directory AGENTS.md Guide (.github/), Jira-Git Workflow Agent (+10 more)

### Community 1 - "package.json"
Cohesion: 0.11
Nodes (18): react, @supabase/supabase-js, @types/react, typescript, zod, main, name, private (+10 more)

### Community 2 - "Governance, CI/CD & Agent Guides"
Cohesion: 0.13
Nodes (11): DevSecOps Sentinel Agent, Jira-Git Workflow Agent, Postman API QA & Documentation Agent, React Native QA Specialist Agent, Jest Coverage Thresholds, Release Manager Agent, Supabase Architect Agent, Git Hygiene Rule (+3 more)

### Community 3 - "Expo App Config (app.json)"
Cohesion: 0.10
Nodes (20): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, predictiveBackGestureEnabled, expo, android (+12 more)

### Community 4 - "core-schema.ts"
Cohesion: 0.11
Nodes (32): 1. Shared Core Schema Contracts & RBAC Helpers (`shared/`), AnnouncementCreateInputSchema, AnnouncementSchema, AnnouncementUpdateInput, AnnouncementUpdateInputSchema, canManageDepartmentInfo(), canManageOrganization(), canPublishAnnouncement() (+24 more)

### Community 5 - "deptOrg.ts"
Cohesion: 0.12
Nodes (23): DepartmentInfoCreateInputSchema, adaptSupabaseClient(), createAnnouncement(), createDepartmentInfo(), DEFAULT_ANNOUNCEMENTS_LIMIT, DeptOrgEqFilterChain, DeptOrgListTerminal, DeptOrgOrgAnnouncementsFilterChain (+15 more)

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
Cohesion: 0.10
Nodes (20): ADDED Requirements, events-and-offline-qr Specification, Purpose, Requirement: Events, Registrations, Attendance Scans & Records Schema with RLS (`FR-EVT-01`, `FR-ATT-02`, `SAB §6`), Requirement: Idempotent Multi-Officer Server Reconciliation & Auto-Checkout (`FR-ATT-04`, `FR-ATT-05`, `SAB §7.1`), Requirement: Mobile Events & Officer Offline Scanner UI (`FR-EVT-01`, `FR-EVT-02`, `FR-ATT-02`, `FR-ATT-04`), Requirement: Offline SQLite Officer Permanent QR Scanning & Cooldown Guard (`FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `ADR-004`, `ADR-006`), Requirement: Onsite & Online Events with Validated Meeting Links and Capacity Enforcement (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`) (+12 more)

### Community 10 - "auth-identity.test.ts"
Cohesion: 0.16
Nodes (20): App(), InstitutionalEmailSchema, isInstitutionalEmail(), normalizeInstitutionalEmail(), IdentityCard(), AuthIdentityScreen(), AuthIdentityScreenProps, AuthStep (+12 more)

### Community 11 - "TypeScript Strict Config"
Cohesion: 0.29
Nodes (6): expo/tsconfig.base, compilerOptions, strict, types, exclude, extends

### Community 12 - "MyCCS Plugin Metadata"
Cohesion: 0.50
Nodes (3): description, name, $schema

### Community 15 - "src/lib/supabase.ts"
Cohesion: 0.17
Nodes (18): expo-secure-store, assertPublishableClientKey(), isSecretSupabaseKeyPrefix(), isServiceRoleJwt(), isSupabaseServiceRoleJwt(), WebAdminEnvSchema, assertMobilePublishableKey(), chunkCountKey() (+10 more)

### Community 26 - "overrides"
Cohesion: 0.18
Nodes (11): minimatch, minimatch, minimatch, overrides, cross-spawn, @expo/fingerprint, glob@10, glob@13 (+3 more)

### Community 27 - "ADDED Requirements"
Cohesion: 0.20
Nodes (10): ADDED Requirements, Purpose, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Permanent opaque QR token and student ID privacy, Scenario: Key version supports staged rotation, Scenario: Permanent QR token omits all raw PII, Scenario: Public and QR DTO projections exclude raw student ID, Scenario: Tampered QR token fails verification (+2 more)

### Community 28 - "MyCcsHubScreen.tsx"
Cohesion: 0.13
Nodes (30): Implementation Bug Log, react-native, findOrganizationById(), getMembershipForOrg(), getOrgInitials(), describeDecision(), FeedbackAppearance, OfficerQrScannerView() (+22 more)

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
Cohesion: 0.05
Nodes (39): @fontsource/jetbrains-mono, @fontsource/public-sans, react-dom, @types/node, @types/react-dom, vite, @vitejs/plugin-react, dependencies (+31 more)

### Community 34 - "OrgDetailView.tsx"
Cohesion: 0.27
Nodes (13): Announcement, AnnouncementCreateInput, Organization, OrganizationUpdateInput, OrgMembership, RbacActor, AnnouncementsFeedViewProps, OrgDetailViewProps (+5 more)

### Community 35 - "Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`)"
Cohesion: 0.10
Nodes (20): Purpose, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Requirements, Scenario: Admin access evaluation enforces strict admin role (+12 more)

### Community 36 - "ADDED Requirements"
Cohesion: 0.11
Nodes (18): ADDED Requirements, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Scenario: Admin access evaluation enforces strict admin role, Scenario: Allowlisted Web Admin origin passes CORS preflight and responses (+10 more)

### Community 37 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+10 more)

### Community 38 - "Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)"
Cohesion: 0.05
Nodes (40): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+32 more)

### Community 39 - "adminAuth.ts"
Cohesion: 0.25
Nodes (16): toPublicProfileDto(), evaluateAdminAccess(), formatWebAdminError(), App(), handleReturnToLogin(), handleSignIn(), handleSignOut(), syncBrowserPath() (+8 more)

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
Cohesion: 0.16
Nodes (21): CompressImageRequestMeta, CompressImageRequestMetaSchema, CompressImageResponseSchema, MediaKindSchema, assertHttpBaseUrl(), defaultReadPreparedBlob(), FetchLike, isWebRuntime() (+13 more)

### Community 44 - "dept-org-pages.test.ts"
Cohesion: 0.11
Nodes (19): ADMIN_PROFILE, applyMockOrderSpecs(), compareMockValues(), evaluatePostgrestCondition(), matchesPostgrestOrFilter(), MockOrderSpec, MockOrgAnnouncementsQueryParams, NOW (+11 more)

### Community 45 - "devDependencies"
Cohesion: 0.18
Nodes (11): devDependencies, husky, jest, jest-expo, jest-junit, @playwright/test, supabase, @testing-library/react-native (+3 more)

### Community 46 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, android, db:test, ios, prepare, start, test, test:e2e (+3 more)

### Community 47 - "web-admin-gmetrix.spec.ts"
Cohesion: 0.10
Nodes (21): @playwright/test, ADMIN_PERSONA, { Buffer: NodeBuffer }, CapturedImportRequest, createSyntheticAccessToken(), createSyntheticSessionPayload(), encodeBase64Url(), MockAdminEntry (+13 more)

### Community 48 - "gmetrix-csv-push.test.ts"
Cohesion: 0.13
Nodes (15): CommitGMetrixKeyBatchInput, ExpoPushMessage, MAX_BODY_BYTES, GMETRIX_MY_KEYS_DEEP_LINK, makeJsonImportRequest(), makeMultipartImportRequest(), makeMyKeysRequest(), makeTestJwt() (+7 more)

### Community 49 - "web-admin-scaffold.test.ts"
Cohesion: 0.16
Nodes (19): AdminProfileDtoSchema, WebAdminRouteSchema, appendVaryOrigin(), CorsResolution, DenoEnvGlobal, get(), getAllowedOriginsFromEnv(), handleCorsPreflight() (+11 more)

### Community 50 - "dependencies"
Cohesion: 0.22
Nodes (9): dependencies, expo, expo-image-manipulator, expo-secure-store, expo-status-bar, react, react-native, @supabase/supabase-js (+1 more)

### Community 53 - "core.ts"
Cohesion: 0.18
Nodes (15): CompressImageAuthContext, detectImageMimeFromMagicBytes(), FormDataLike, handleCompressImageRequest(), isAllowedInputMime(), isBlobLike(), isMediaKind(), MAX_BODY_BYTES (+7 more)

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

### Community 58 - "compress-image/index.ts"
Cohesion: 0.23
Nodes (12): buildPublicStorageObjectUrl(), classifyPersistenceFailure(), CompressImageRuntimeEnv, loadWasmBytes(), resolveRuntimeEnv, CachedRuntime, ensureImageMagickInitialized(), getOrCreateRuntime() (+4 more)

### Community 60 - "dept-org.ts"
Cohesion: 0.18
Nodes (24): Surfaces Touched, 1. Shared Media & Department/Org Contracts (`shared/`), AnnouncementFilter, buildOrganizationTree(), compareAnnouncementsNewestFirst(), compareIsoTimestamps(), compareOrgsByName(), DepartmentContactEntry (+16 more)

### Community 61 - "Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), What Changes, Why

### Community 62 - "Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.29
Nodes (7): Context, Decisions, Design: Auth & Privacy-First Identity (`spec-01-auth-identity`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs, Surfaces Touched

### Community 63 - "web-admin.ts"
Cohesion: 0.24
Nodes (7): AdminAccessEvaluation, BlockedAdminRole, WebAdminEnv, WebAdminRoute, WebAdminRouteResolution, AccessDeniedView(), AccessDeniedViewProps

### Community 64 - "web-admin-scaffold.test.ts"
Cohesion: 0.11
Nodes (21): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+13 more)

### Community 65 - "import-gmetrix-keys/core.ts"
Cohesion: 0.07
Nodes (44): CertificationRecord, ChainableRpcQuery, CommitGMetrixKeyBatchResult, CommitGMetrixKeyEntry, EXPO_PUSH_MAX_CONCURRENCY, FormDataLike, GMetrixCryptoSecrets, handleImportGMetrixKeysRequest() (+36 more)

### Community 66 - "Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.33
Nodes (6): 1. Shared Auth, Crypto & Identity Contracts (`shared/`), 2. Supabase Auth Hook, `profiles` Migration, RLS, Explicit `GRANT`s & Admin Seed (`supabase/`), 3. Mobile Expo SecureStore Session & Auth Flow (`root mobile app`), 4. Integration Verification & Local Gates (`tests/` & CI Parity), Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`), Workflow follow-up

### Community 69 - "Database Schema, RLS, Grants & Encryption"
Cohesion: 0.40
Nodes (5): 1. Server-Side `before-user-created` Auth Hook, 2. `public.profiles` Table Schema, 3. Explicit `GRANT`s & Row Level Security, 4. Encryption, Blind Index & Opaque QR Architecture, Database Schema, RLS, Grants & Encryption

### Community 70 - "Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`)"
Cohesion: 0.40
Nodes (5): Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`), Scenario: Organization officer approves a member application, Scenario: Organization officer attempts to promote a member to officer, Scenario: Student attempts to self-approve or claim officer role, Scenario: Student submits a pending membership application

### Community 71 - "Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`)"
Cohesion: 0.40
Nodes (5): Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`), Scenario: Assigned officer customizes their organization page, Scenario: Creating a Sub-Organization under a Main Organization, Scenario: Officer attempts to edit another organization, Scenario: Rejecting three-level nesting or self-parenting

### Community 72 - "Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.40
Nodes (5): 2. Core Schema Migration, 3-Role RBAC RLS & Explicit `GRANT`s (`supabase/`), 3. Per-Role RLS Contract & Newman Verification Suites (`tests/api/`), 4. Integration Verification, Ponytail Audit & Local Gates, Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), Workflow follow-up

### Community 73 - "imports"
Cohesion: 0.29
Nodes (6): imports, @imagemagick/magick-wasm, ../_shared/cors, ../_shared/edge-auth, ../_shared/media-upload-constants, @supabase/supabase-js

### Community 74 - "Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)"
Cohesion: 0.05
Nodes (39): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+31 more)

### Community 76 - "Requirement: Mandatory 6-digit email OTP verification"
Cohesion: 0.50
Nodes (4): Requirement: Mandatory 6-digit email OTP verification, Scenario: Invalid or expired OTP is rejected, Scenario: Unconfirmed signup cannot establish an active session, Scenario: Valid 6-digit OTP confirms account and issues session

### Community 77 - "Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`)"
Cohesion: 0.50
Nodes (4): Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`), Scenario: Officer attempts to publish a department-wide or cross-org announcement, Scenario: Officer publishes an announcement for their assigned organization, Scenario: Student reads active global and joined-organization announcements

### Community 78 - "certifications.ts"
Cohesion: 0.11
Nodes (20): CertificationSchema, DecryptedCertificationKeySchema, NotificationSchema, assertHttpBaseUrl(), CertificationKeyViewedRowSchema, CertificationsListTerminal, CertificationsSelectEqChain, CertificationsTableBuilder (+12 more)

### Community 79 - "Requirement: Deterministic institutional email blind-index lookup"
Cohesion: 0.67
Nodes (3): Requirement: Deterministic institutional email blind-index lookup, Scenario: Different emails produce distinct blind indexes, Scenario: Equivalent email casing and whitespace produce identical blind index

### Community 80 - "Requirement: Persistent mobile session storage"
Cohesion: 0.67
Nodes (3): Requirement: Persistent mobile session storage, Scenario: Authenticated session persists across app restarts, Scenario: Sign-out clears persisted session

### Community 81 - "Requirement: Profile access control, role immutability, and admin bootstrapping"
Cohesion: 0.67
Nodes (3): Requirement: Profile access control, role immutability, and admin bootstrapping, Scenario: Initial admin bootstrap and faculty promotion, Scenario: Student reads own profile but cannot read peers or escalate role

### Community 82 - "Requirement: Server-side institutional email domain restriction"
Cohesion: 0.67
Nodes (3): Requirement: Server-side institutional email domain restriction, Scenario: Institutional email signup is accepted, Scenario: Non-institutional email signup is rejected server-side

### Community 84 - "metro.config.js"
Cohesion: 0.22
Nodes (6): config, { getDefaultConfig }, path, webAdminAbsolutePattern, webAdminDir, expo

### Community 85 - "Milestones & Per-Spec Checklist"
Cohesion: 0.25
Nodes (8): Milestone 1 — Foundation, Auth & Security (Sprint 1), Milestone 2 — Org Hub, Media & GMetrix Distribution (Sprint 2), Milestone 3 — Events, Offline Attendance & Conditional Forms (Sprint 3), Milestone 4 — Hardening, QA & Production Cutover (Sprint 4), Milestones & Per-Spec Checklist, MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker, Ponytail Implementation Rules (Apply to Every Spec), Ponytail Shortcut Ledger

### Community 86 - "useEventsAndAttendance.ts"
Cohesion: 0.27
Nodes (17): AttendanceRecord, EventCreateInput, EventUpdateInput, VisibleEvent, CompressImageResponse, EventFormViewProps, EventsAndAttendanceViewProps, OfficerQrScannerViewProps (+9 more)

### Community 87 - "DepartmentAboutView.tsx"
Cohesion: 0.22
Nodes (16): DepartmentInfo, DepartmentInfoCreateInput, DepartmentInfoUpdateInput, DepartmentLeadershipEntry, areLeadershipEntriesEqual(), DepartmentAboutView(), DepartmentAboutViewProps, DepartmentEditForm() (+8 more)

### Community 88 - "sync-attendance-scans/index.ts"
Cohesion: 0.20
Nodes (14): EventModality, EventStatus, createQrSecretResolver(), createSyncRpcDatabaseAdapter(), EventSyncAuthContext, RpcCallerLike, SyncAttendanceScansDeps, CachedRuntime (+6 more)

### Community 89 - "gmetrixAdmin.ts"
Cohesion: 0.08
Nodes (43): AdminDirectoryEntrySchema, CertificationCreateInput, CertificationCreateInputSchema, CertificationKeyBatch, CertificationKeyBatchSchema, ExpoPushTokenSchema, ImportGMetrixKeysResponse, ImportGMetrixKeysResponseSchema (+35 more)

### Community 90 - "Tasks: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)"
Cohesion: 0.20
Nodes (7): Purpose, Specification: Standalone Web Admin Portal Scaffold (`web-admin-scaffold`), 2. Mobile Bundle Exclusion & Root Tooling Isolation, 3. Standalone Vite + React SPA, Admin Login & Route Guard (`web-admin/`), 4. Playwright E2E Smoke Tests, CI Integration & Audits (`tests/e2e/`, `.github/`), Tasks: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Workflow follow-up

### Community 91 - "Surfaces Touched"
Cohesion: 0.40
Nodes (11): Surfaces Touched, 1. Shared Event Contracts & Pure Attendance Engine (`shared/`), applyAutoCheckout(), classifyCheckInStatus(), computeAdjustedScannedAt(), computeClockOffsetMs(), computeEventQrTokenDigest(), evaluateLocalScan() (+3 more)

### Community 92 - "import-gmetrix-keys/index.ts"
Cohesion: 0.15
Nodes (16): CallerProfileRecord, createImportSecretsResolver(), createRpcDatabaseAdapter(), DEFAULT_PUSH_BUDGET_MS, ExpoPushTicket, ImportGMetrixKeysDeps, parseExpoPushTickets(), RpcCallerLike (+8 more)

### Community 93 - "src/App.tsx"
Cohesion: 0.24
Nodes (9): AdminProfileDto, AdminDashboardShellProps, AdminWorkspaceTab, GMetrixImportPanelProps, LoginView(), LoginViewProps, getWebAdminSupabaseClient(), getWebAdminSupabaseConfig() (+1 more)

### Community 94 - "shared/auth.ts"
Cohesion: 0.11
Nodes (24): INSTITUTIONAL_EMAIL_DOMAIN, OtpCodeSchema, ProfileProjectionInput, PublicProfileDto, PublicProfileDtoSchema, RoleSchema, SignInRequest, SignInRequestSchema (+16 more)

### Community 95 - "offlineAttendanceDb.ts"
Cohesion: 0.05
Nodes (40): RejectedAttendanceScan, ApplySyncBatchOutcomeParams, ApplySyncBatchOutcomeResult, buildUpsertEventRosterSql(), CachedEventAttendanceConfigInput, CachedEventAttendanceConfigSchema, COUNT_ALL_PENDING_SQL, COUNT_PENDING_BY_EVENT_SQL (+32 more)

### Community 96 - "services/events.ts"
Cohesion: 0.16
Nodes (10): createEvent(), EventsListTerminal, EventsSelectChain, EventsSingleTerminal, EventsTableBuilder, fetchEventAttendanceRecords(), fetchMyAttendanceRecords(), getSession() (+2 more)

### Community 97 - "OfflineAttendanceStore"
Cohesion: 0.06
Nodes (29): Core Data Shapes, Database Schema, RLS, Grants & Privacy, Decisions, Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs, Capabilities (+21 more)

### Community 98 - "gmetrix-crypto.ts"
Cohesion: 0.12
Nodes (35): QrTokenSchema, computeEmailBlindIndex(), DecryptedPiiPayload, decryptPii(), EncryptedPiiPayload, encryptPii(), generateOpaqueQrToken(), rotateEncryptedPii() (+27 more)

### Community 99 - "offline-attendance-sqlite.test.ts"
Cohesion: 0.09
Nodes (20): getErrorMessage(), useEventsAndAttendance(), adaptEventsSupabaseClient(), cancelEventRegistration(), fetchEventMeetingUrl(), fetchVisibleEvents(), finalizeEventAutoCheckout(), registerForEvent() (+12 more)

### Community 101 - "my-certification-keys/core.ts"
Cohesion: 0.10
Nodes (34): Surfaces Touched, CallerActiveProfile, createMyKeysRingResolver(), DecryptedCertificationKeyDto, EncryptedCertificationKeyRow, extractCertificationMeta(), JoinedCertification, loadAllPaginatedCertificationKeyRows() (+26 more)

### Community 102 - "events-attendance-backend.test.ts"
Cohesion: 0.12
Nodes (16): OnlineMeetingUrlSchema, isAllowedOnlineMeetingHostname(), parseAllowedOnlineMeetingUrl(), makeSyncRequest(), makeTestJwt(), makeValidToken(), nodeCrypto, nodeFs (+8 more)

### Community 103 - "Requirements"
Cohesion: 0.12
Nodes (16): gmetrix-csv-and-push Specification, Purpose, Requirement: Authenticated Mobile Certification Directory, My Keys & In-App Alerts (`FR-CERT-01`, `FR-CERT-05`), Requirement: Blind-Index Matching, Idempotent Partial Commit & Sanitized Fallback CSV (`FR-CERT-02`, `FR-CERT-03`, `FR-CERT-04`), Requirement: Certification, Encrypted Key, Notification & Push Token Schema with RLS (`FR-CERT-01`, `ADR-008`, `SAB §6`), Requirement: Content-Free Expo Push Notifications (`FR-CERT-05`, `SAB §7.2`), Requirement: Web Admin GMetrix Distribution & Faculty-to-Admin Promotion UI (`FR-CERT-02`, `FR-CERT-04`, `FR-AUTH-02`, `ADR-009`), Requirements (+8 more)

### Community 104 - "_shared/attendance-engine.ts"
Cohesion: 0.14
Nodes (22): ALLOWED_ONLINE_MEETING_HOSTS, CachedRosterDigestEntry, CheckoutSource, constantTimeEqualStrings(), encodeUtf8Bytes(), EvaluateLocalScanInput, EventAttendanceRules, LocalScanDecision (+14 more)

### Community 105 - "services/events.ts"
Cohesion: 0.06
Nodes (47): AttendanceRecordSchema, AttendanceStatusSchema, AutoCheckoutMinsSchema, canManageEvent(), canScanEventAttendance(), CheckoutSourceSchema, CooldownSecsSchema, Event (+39 more)

### Community 106 - "MyCCS Repository Rules (rules.md)"
Cohesion: 0.24
Nodes (10): Verified @lpunetwork.edu.ph Email+Password+6-Digit OTP Auth, Server-Side before-user-created @lpunetwork.edu.ph Auth Hook, Software Architecture Baseline (SCRUM-9), Resend Custom SMTP (6-Digit Verification OTP), Supabase Backend (PostgreSQL 17, Auth, Storage, Deno 2), Atomic Commit Rule (Client + Supabase), MyCCS Repository Rules (rules.md), Sensitive File Guard (+2 more)

### Community 107 - "offlineAttendanceSync.ts"
Cohesion: 0.15
Nodes (16): SyncAttendanceScanInput, SyncAttendanceScansResponse, SyncAttendanceScansResponseSchema, EventsSupabaseClient, fetchEventAttendanceBootstrap(), CryptoLike, flushPendingScansForEvent(), InvalidOffsetScanSummary (+8 more)

### Community 108 - "mobile-events-ui.test.ts"
Cohesion: 0.09
Nodes (18): EventBootstrapResponse, DeptOrgSupabaseClient, SqliteBindValue, createMockEventsClient(), createNodeSqliteDriver(), createSqliteStore(), { DatabaseSync }, FiberLike (+10 more)

### Community 109 - "Standalone Vite+React SPA web-admin/ on Cloudflare Pages"
Cohesion: 0.20
Nodes (9): Shared Contracts (shared/), SQL-Seeded Admin Bootstrapping & Faculty Promotion, Web Admin GMetrix CSV Key Distribution, Offline-First Permanent QR Attendance, Edge Function: compress-image (EXIF Strip & WebP), Content-Free Expo Push Notifications, Edge Function: import-gmetrix-keys, MyCCS Mobile App (Expo React Native + SQLite) (+1 more)

### Community 110 - "Product Requirements Document (PRD_MyCCS.md)"
Cohesion: 0.24
Nodes (9): Docs Directory AGENTS.md Guide (docs/), Documentation SSOT Boundaries, Agile Project Brief & Proposal, 4-Sprint Agile Delivery Roadmap, SMART Objectives (<200ms QR, <10s 500-row CSV, 100% Sync), Bounded Conditional Form Builder (JSONB + Zod), Product Requirements Document (PRD_MyCCS.md), Two-Tier Organization Hierarchy (Main Org -> Sub-Org) (+1 more)

### Community 111 - "GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline"
Cohesion: 0.33
Nodes (9): DevSecOps Sentinel Agent, React Native QA Specialist Agent, Release Manager Agent, CI Phase 3: Automated QA (Jest, Newman, Playwright), CI Phase 5: Production Deploy (Web Admin & Supabase), CI Phase 4: Expo EAS Build, GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline, CI Phase 2: Static Analysis (CodeRabbit, CodeQL, Snyk) (+1 more)

### Community 112 - "Requirements"
Cohesion: 0.10
Nodes (20): events-and-offline-qr Specification, Purpose, Requirement: Events, Registrations, Attendance Scans & Records Schema with RLS (`FR-EVT-01`, `FR-ATT-02`, `SAB §6`), Requirement: Idempotent Multi-Officer Server Reconciliation & Auto-Checkout (`FR-ATT-04`, `FR-ATT-05`, `SAB §7.1`), Requirement: Mobile Events & Officer Offline Scanner UI (`FR-EVT-01`, `FR-EVT-02`, `FR-ATT-02`, `FR-ATT-04`), Requirement: Offline SQLite Officer Permanent QR Scanning & Cooldown Guard (`FR-ATT-01`, `FR-ATT-02`, `FR-ATT-03`, `FR-ATT-04`, `ADR-004`, `ADR-006`), Requirement: Onsite & Online Events with Validated Meeting Links and Capacity Enforcement (`FR-EVT-01`, `FR-EVT-02`, `FR-EVT-03`), Requirement: Pre-Event Clock Offset Sync & Privacy-Minimized Display Roster (`FR-ATT-01`, `FR-ATT-03`, `ADR-006`, `ADR-007`) (+12 more)

### Community 113 - "formatWebAdminError"
Cohesion: 0.29
Nodes (9): AdminDirectoryEntry, AdminDashboardShell(), handleTabKeyDown(), selectTab(), FacultyPromotionPanel(), handlePromoteSubmit(), FacultyPromotionPanelProps, listAdminProfiles() (+1 more)

### Community 114 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, ../_shared/gmetrix-csv, @supabase/supabase-js

### Community 115 - "imports"
Cohesion: 0.33
Nodes (5): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 117 - "sync-attendance-scans/core.ts"
Cohesion: 0.10
Nodes (24): MAX_CLOCK_OFFSET_ABS_MS, MAX_SYNC_BODY_BYTES, MAX_SYNC_SCANS_PER_BATCH, parseOpaqueQrToken(), signHmacHex(), CommitAttendanceScanBatchInput, CommitAttendanceScanBatchResult, handleSyncAttendanceScansRequest() (+16 more)

### Community 118 - "EventsAndAttendanceView.tsx"
Cohesion: 0.22
Nodes (14): EVENT_STATUSES, EventFormView(), EventsAndAttendanceView(), EventsViewRoute, formatManilaDateTime(), getCapacityLabel(), getOrgName(), getStatusBadgeStyle() (+6 more)

### Community 119 - "CertificationsAndKeysView.tsx"
Cohesion: 0.27
Nodes (9): maskCertificationKey(), NotificationType, parseNotificationDeepLink(), CertificationsAndKeysView(), formatNotificationTypeLabel(), KeysSectionId, MONO_FONT_FAMILY, SECTION_TABS (+1 more)

### Community 121 - "pushNotifications.ts"
Cohesion: 0.15
Nodes (14): DecryptedCertificationKey, PushPlatform, UseKeysAndAlertsParams, MyCcsHubScreenProps, CertificationsSupabaseClient, LinkingLike, NotificationDeepLinkRoute, PushTokenDriver (+6 more)

### Community 122 - "useKeysAndAlerts.ts"
Cohesion: 0.24
Nodes (16): Context, isKeysRoute(), mergeReadNotificationOverrides(), mergeViewedKeyOverrides(), useKeysAndAlerts(), getClientSupabaseConfig(), getSupabaseClient(), isSupabaseConfigured() (+8 more)

### Community 123 - "secure-store.verify.ts"
Cohesion: 0.18
Nodes (6): encoder, Op, SimulatedCrash, summarizeSessionValue(), utf8Bytes(), SECURE_STORE_CHUNK_BYTES

### Community 125 - "mobile-gmetrix-keys.test.ts"
Cohesion: 0.14
Nodes (13): Certification, Notification, CertificationsAndKeysViewProps, UseKeysAndAlertsResult, CertificationsQueryResult, DEFAULT_NOTIFICATIONS_LIMIT, MAX_NOTIFICATIONS_LIMIT, MockCertDbState (+5 more)

### Community 126 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/attendance-engine, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 128 - "precompressImageForUpload"
Cohesion: 0.25
Nodes (4): ImageManipulatorContextLike, ImageManipulatorDriver, ManipulatedImageRef, precompressImageForUpload()

## Knowledge Gaps
- **34 isolated node(s):** `@supabase/supabase-js`, `react`, `zod`, `@types/jest`, `@types/react` (+29 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 840 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Implementation Bug Log` connect `MyCcsHubScreen.tsx` to `OfflineAttendanceStore`, `offline-attendance-sqlite.test.ts`, `deptOrg.ts`, `my-certification-keys/core.ts`, `adminAuth.ts`, `import-gmetrix-keys/index.ts`, `formatWebAdminError`, `core.ts`, `EventsAndAttendanceView.tsx`, `Milestones & Per-Spec Checklist`, `gmetrixAdmin.ts`, `useKeysAndAlerts.ts`, `dept-org.ts`, `shared/auth.ts`?**
  _High betweenness centrality (0.054) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `MyCcsHubScreen()` (e.g. with `Decisions` and `Surfaces Touched`) actually correct?**
  _`MyCcsHubScreen()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `@supabase/supabase-js`, `react`, `zod` to the rest of the system?**
  _34 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.10526315789473684 - nodes in this community are weakly interconnected._
- **Why does `MobileHubRoute` connect `dept-org.ts` to `OfflineAttendanceStore`, `my-certification-keys/core.ts`, `Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)`, `events-attendance-backend.test.ts`, `Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)`, `mobile-events-ui.test.ts`, `useEventsAndAttendance.ts`, `pushNotifications.ts`, `useKeysAndAlerts.ts`, `Surfaces Touched`, `MyCcsHubScreen.tsx`?**
  _High betweenness centrality (0.049) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `useEventsAndAttendance()` (e.g. with `Implementation Bug Log` and `.countPendingScans()`) actually correct?**
  _`useEventsAndAttendance()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **Should `Governance, CI/CD & Agent Guides` be split into smaller, more focused modules?**
  _Cohesion score 0.1286549707602339 - nodes in this community are weakly interconnected._