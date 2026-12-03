# Graph Report - MyCCS  (2026-12-03)

## Corpus Check
- 221 files · ~374,286 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 23 file(s) not represented in the graph (top: (none) 13, .example 2, .lock 2)

## Summary
- 2343 nodes · 5245 edges · 132 communities (112 shown, 20 thin omitted)
- Extraction: 96% EXTRACTED · 4% INFERRED · 0% AMBIGUOUS · INFERRED: 222 edges (avg confidence: 0.92)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `3cda37a5`
- Run `git rev-parse HEAD` and compare to check if the graph is stale.
- Run `graphify update .` after code changes (no API cost).

## Community Hubs (Navigation)
- Product Requirements Document (PRD_MyCCS.md)
- package.json
- Governance, CI/CD & Agent Guides
- Expo App Config (app.json)
- adminAuth.ts
- fetchOrganizationAnnouncements
- Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- Requirements
- Expo App Icon & Splash Assets
- Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)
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
- CertificationsAndKeysView.tsx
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
- web-admin-scaffold.test.ts
- scripts
- web-admin-gmetrix.spec.ts
- shared/forms.ts
- ref_supabase_supabase_js
- dependencies
- Surface Brief: MyCCS Mobile Journey Prototype (Student + Org Officer)
- student/README.md
- core.ts
- MyCCS Web Admin (`web-admin/`)
- Development Placeholder Seeds (`supabase/development/`)
- compress-image.test.ts
- Requirements
- compress-image/index.ts
- web-admin.ts
- OrgDetailView.tsx
- Lanyard.tsx
- Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)
- build-lanyard-3d.mjs
- web-admin-scaffold.test.ts
- import-gmetrix-keys/core.ts
- Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- lanyard3dBundle.ts
- Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- forms-service.test.ts
- dependencies
- devDependencies
- dept-org-pages.test.ts
- imports
- Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)
- Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- 2026-11-25-spec-02-core-schema-rls/design.md
- mobile-gmetrix-keys.test.ts
- fetchMyNotifications
- shared/auth.ts
- Database Schema, RLS, Grants & Encryption
- Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`)
- Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`)
- metro.config.js
- Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- scripts
- services/forms.ts
- ADDED Requirements
- gmetrixAdmin.ts
- mobile-forms-ui.test.tsx
- Form
- Requirement: Mandatory 6-digit email OTP verification
- Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`)
- offlineAttendanceDb.ts
- services/events.ts
- OfflineAttendanceStore
- gmetrix-crypto.ts
- offline-attendance-sqlite.test.ts
- DepartmentAboutView.tsx
- my-certification-keys/core.ts
- deptOrg.ts
- Requirements
- events-attendance-backend.test.ts
- services/events.ts
- Requirement: Deterministic institutional email blind-index lookup
- useEventsAndAttendance.ts
- mobile-events-ui.test.ts
- Requirement: Persistent mobile session storage
- Requirement: Profile access control, role immutability, and admin bootstrapping
- Requirement: Server-side institutional email domain restriction
- Requirements
- Design: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)
- imports
- imports
- coderabbit-pr-gate.md
- sync-attendance-scans/core.ts
- EventsAndAttendanceView.tsx
- AuthIdentityScreen.tsx
- Tasks: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)
- Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)
- AppIcons.tsx
- secure-store.verify.ts
- useKeysAndAlerts.ts
- Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)
- imports
- pushNotifications.ts
- media-upload.ts
- vite.config.ts
- main.tsx
- MyCcsHubScreen.tsx

## God Nodes (most connected - your core abstractions)
1. `MyCcsHubScreen()` - 53 edges
2. `OfflineAttendanceStore` - 39 edges
3. `useEventsAndAttendance()` - 34 edges
4. `Implementation Bug Log` - 32 edges
5. `EventsAndAttendanceView()` - 30 edges
6. `Surfaces Touched` - 30 edges
7. `AuthIdentityScreen()` - 29 edges
8. `react-native` - 24 edges
9. `AnimatedPressable()` - 23 edges
10. `OrgDetailView()` - 23 edges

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

## Communities (132 total, 20 thin omitted)

### Community 0 - "Product Requirements Document (PRD_MyCCS.md)"
Cohesion: 0.05
Nodes (62): Root AGENTS.md Guide, Shared Contracts (shared/), MyCCS Documentation Synchronization & Architecture Re-Baseline Brief, Docs Directory AGENTS.md Guide (docs/), Documentation SSOT Boundaries, Phase 0 Dependabot Maintenance (Root + web-admin/), CI/CD Pipeline Specification, Post-Merge CD Phases 4-5 (Expo EAS, Cloudflare Pages, Supabase) (+54 more)

### Community 1 - "package.json"
Cohesion: 0.09
Nodes (21): react, @supabase/supabase-js, @types/react, typescript, zod, main, name, private (+13 more)

### Community 2 - "Governance, CI/CD & Agent Guides"
Cohesion: 0.13
Nodes (11): DevSecOps Sentinel Agent, Jira-Git Workflow Agent, Postman API QA & Documentation Agent, React Native QA Specialist Agent, Jest Coverage Thresholds, Release Manager Agent, Supabase Architect Agent, Git Hygiene Rule (+3 more)

### Community 3 - "Expo App Config (app.json)"
Cohesion: 0.08
Nodes (25): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, package, predictiveBackGestureEnabled, projectId (+17 more)

### Community 4 - "adminAuth.ts"
Cohesion: 0.46
Nodes (6): toPublicProfileDto(), evaluateAdminAccess(), fetchVerifiedProfile(), resolveProfileSession(), revokeLocalSessionSafely(), WebAdminSupabaseClient

### Community 5 - "fetchOrganizationAnnouncements"
Cohesion: 0.24
Nodes (12): createAnnouncement(), createDepartmentInfo(), DeptOrgSelectChain, DeptOrgTableBuilder, fetchActiveOrganizations(), fetchAnnouncements(), fetchDepartmentInfo(), fetchMyOrgMemberships() (+4 more)

### Community 6 - "Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`), What Changes, Why

### Community 7 - "Requirements"
Cohesion: 0.07
Nodes (26): auth-identity Specification, Purpose, Requirement: Deterministic institutional email blind-index lookup, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Mandatory 6-digit email OTP verification, Requirement: Permanent opaque QR token and student ID privacy, Requirement: Persistent mobile session storage, Requirement: Profile access control, role immutability, and admin bootstrapping (+18 more)

### Community 8 - "Expo App Icon & Splash Assets"
Cohesion: 0.47
Nodes (6): Android Adaptive Icon Background (Expo Blueprint Grid), Android Adaptive Icon Foreground (Blue Expo Chevron), Android Adaptive Icon Monochrome (Gray Expo Chevron), Web Favicon (Rounded Blue Expo Chevron), Primary App Icon (Composite Expo Chevron on Blueprint), Splash Screen Icon (Concentric Rings on Black Grid)

### Community 9 - "Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)"
Cohesion: 0.05
Nodes (34): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`), What Changes, Why (+26 more)

### Community 11 - "TypeScript Strict Config"
Cohesion: 0.29
Nodes (6): expo/tsconfig.base, compilerOptions, strict, types, exclude, extends

### Community 12 - "MyCCS Plugin Metadata"
Cohesion: 0.50
Nodes (3): description, name, $schema

### Community 15 - "src/lib/supabase.ts"
Cohesion: 0.13
Nodes (19): expo-secure-store, assertPublishableClientKey(), isSecretSupabaseKeyPrefix(), isServiceRoleJwt(), isSupabaseServiceRoleJwt(), WebAdminEnvSchema, assertMobilePublishableKey(), chunkCountKey() (+11 more)

### Community 26 - "overrides"
Cohesion: 0.18
Nodes (11): minimatch, minimatch, minimatch, overrides, cross-spawn, @expo/fingerprint, glob@10, glob@13 (+3 more)

### Community 27 - "ADDED Requirements"
Cohesion: 0.20
Nodes (10): ADDED Requirements, Purpose, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Permanent opaque QR token and student ID privacy, Scenario: Key version supports staged rotation, Scenario: Permanent QR token omits all raw PII, Scenario: Public and QR DTO projections exclude raw student ID, Scenario: Tampered QR token fails verification (+2 more)

### Community 28 - "CertificationsAndKeysView.tsx"
Cohesion: 0.09
Nodes (41): react-native, FormField, MAX_SHORT_TEXT_LENGTH, KeysSectionId, SECTION_TABS, styles, assertNever(), ConditionalFormRenderer() (+33 more)

### Community 29 - "coderabbit-pr-gate.md"
Cohesion: 0.17
Nodes (12): devDependencies, expo-mcp, husky, jest, jest-expo, jest-junit, @playwright/test, supabase (+4 more)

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
Cohesion: 0.17
Nodes (11): @types/node, @types/react-dom, react, @supabase/supabase-js, @types/react, typescript, zod, name (+3 more)

### Community 34 - "core-schema.ts"
Cohesion: 0.11
Nodes (31): 1. Shared Core Schema Contracts & RBAC Helpers (`shared/`), AnnouncementCreateInputSchema, AnnouncementSchema, AnnouncementUpdateInput, AnnouncementUpdateInputSchema, canManageDepartmentInfo(), canManageOrganization(), canPublishAnnouncement() (+23 more)

### Community 35 - "Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`)"
Cohesion: 0.10
Nodes (20): Purpose, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Requirements, Scenario: Admin access evaluation enforces strict admin role (+12 more)

### Community 36 - "ADDED Requirements"
Cohesion: 0.10
Nodes (20): ADDED Requirements, Purpose, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Scenario: Admin access evaluation enforces strict admin role (+12 more)

### Community 37 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+10 more)

### Community 38 - "Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)"
Cohesion: 0.05
Nodes (39): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs, Capabilities (+31 more)

### Community 39 - "adminAuth.ts"
Cohesion: 0.24
Nodes (15): formatWebAdminError(), App(), handleReturnToLogin(), handleSignIn(), handleSignOut(), syncBrowserPath(), AccessDeniedView(), LoginView() (+7 more)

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
Cohesion: 0.12
Nodes (17): expo-image-manipulator, CompressImageRequestMetaSchema, CompressImageResponseSchema, MediaKindSchema, assertHttpBaseUrl(), defaultReadPreparedBlob(), FetchLike, ImageManipulatorContextLike (+9 more)

### Community 44 - "lanyard-3d-entry.mjs"
Cohesion: 0.11
Nodes (36): ANCHORS, applyInverseInertia(), BAND_BEND, BAND_COLUMNS, bodyWeight(), buildBandGeometry(), buildCardGeometry(), buildClampGeometry() (+28 more)

### Community 45 - "web-admin-scaffold.test.ts"
Cohesion: 0.16
Nodes (19): AdminProfileDtoSchema, WebAdminRouteSchema, appendVaryOrigin(), CorsResolution, DenoEnvGlobal, get(), getAllowedOriginsFromEnv(), handleCorsPreflight() (+11 more)

### Community 46 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, android, db:test, ios, prepare, start, test, test:e2e (+3 more)

### Community 47 - "web-admin-gmetrix.spec.ts"
Cohesion: 0.10
Nodes (21): @playwright/test, ADMIN_PERSONA, { Buffer: NodeBuffer }, CapturedImportRequest, createSyntheticAccessToken(), createSyntheticSessionPayload(), encodeBase64Url(), MockAdminEntry (+13 more)

### Community 48 - "shared/forms.ts"
Cohesion: 0.05
Nodes (58): assertNever(), BaseEvaluationFieldMetricShape, BaseFormFieldShape, buildFieldsByIdMap(), ChoiceOptionSchema, ChoiceOptionsSchema, EventEvaluationFieldMetric, EventEvaluationFieldMetricSchema (+50 more)

### Community 49 - "ref_supabase_supabase_js"
Cohesion: 0.22
Nodes (11): AdminProfileDto, AdminDashboardShell(), handleTabKeyDown(), selectTab(), AdminDashboardShellProps, AdminWorkspaceTab, FacultyPromotionPanel(), handlePromoteSubmit() (+3 more)

### Community 50 - "dependencies"
Cohesion: 0.13
Nodes (15): dependencies, expo, expo-brightness, expo-image-manipulator, expo-secure-store, expo-status-bar, qrcode, react (+7 more)

### Community 53 - "core.ts"
Cohesion: 0.19
Nodes (14): CompressImageAuthContext, detectImageMimeFromMagicBytes(), FormDataLike, handleCompressImageRequest(), isAllowedInputMime(), isBlobLike(), isMediaKind(), MAX_BODY_BYTES (+6 more)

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

### Community 59 - "web-admin.ts"
Cohesion: 0.24
Nodes (7): PublicProfileDtoSchema, AdminAccessEvaluation, BlockedAdminRole, WebAdminEnv, WebAdminRoute, WebAdminRouteResolution, AccessDeniedViewProps

### Community 60 - "OrgDetailView.tsx"
Cohesion: 0.10
Nodes (53): Surfaces Touched, 1. Shared Media & Department/Org Contracts (`shared/`), Implementation Bug Log, Announcement, AnnouncementCreateInput, Organization, OrganizationUpdateInput, OrgMembership (+45 more)

### Community 61 - "Lanyard.tsx"
Cohesion: 0.14
Nodes (17): qrcode, react-native-webview, buildLanyardHtml(), buildQrPayload(), escapeInlineJson(), getLanyardBundleJs(), getNativeWebView(), Lanyard (+9 more)

### Community 62 - "Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`)"
Cohesion: 0.25
Nodes (8): Context, Core Data Shapes, Database Schema, RLS, Grants & Privacy, Decisions, Design: Events & Offline-First Permanent QR Attendance (`spec-06-events-and-offline-qr`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs

### Community 63 - "build-lanyard-3d.mjs"
Cohesion: 0.25
Nodes (5): __dirname, esbuild, outPath, repoRoot, require

### Community 64 - "web-admin-scaffold.test.ts"
Cohesion: 0.11
Nodes (21): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+13 more)

### Community 65 - "import-gmetrix-keys/core.ts"
Cohesion: 0.05
Nodes (75): ExpoPushTokenSchema, CallerProfileRecord, CertificationRecord, ChainableRpcQuery, CommitGMetrixKeyBatchInput, CommitGMetrixKeyBatchResult, CommitGMetrixKeyEntry, createImportSecretsResolver() (+67 more)

### Community 66 - "Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), What Changes, Why

### Community 68 - "Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.29
Nodes (7): Context, Decisions, Design: Auth & Privacy-First Identity (`spec-01-auth-identity`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs, Surfaces Touched

### Community 69 - "forms-service.test.ts"
Cohesion: 0.14
Nodes (25): isStaleFormErrorMessage(), useEventEvaluationForms(), UseEventEvaluationFormsParams, isStaleFormErrorMessage(), isStaleReviewErrorMessage(), useOrgMembershipForms(), UseOrgMembershipFormsParams, fetchEventEvaluationForm() (+17 more)

### Community 70 - "dependencies"
Cohesion: 0.29
Nodes (7): dependencies, @fontsource/jetbrains-mono, @fontsource/public-sans, react, react-dom, @supabase/supabase-js, zod

### Community 71 - "devDependencies"
Cohesion: 0.29
Nodes (7): devDependencies, @types/node, @types/react, @types/react-dom, typescript, vite, @vitejs/plugin-react

### Community 72 - "dept-org-pages.test.ts"
Cohesion: 0.11
Nodes (19): ADMIN_PROFILE, applyMockOrderSpecs(), compareMockValues(), evaluatePostgrestCondition(), matchesPostgrestOrFilter(), MockOrderSpec, MockOrgAnnouncementsQueryParams, NOW (+11 more)

### Community 73 - "imports"
Cohesion: 0.29
Nodes (6): imports, @imagemagick/magick-wasm, ../_shared/cors, ../_shared/edge-auth, ../_shared/media-upload-constants, @supabase/supabase-js

### Community 74 - "Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`)"
Cohesion: 0.05
Nodes (39): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: GMetrix CSV Key Distribution, Push Alerts & Faculty Promotion (`spec-05-gmetrix-csv-and-push`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+31 more)

### Community 75 - "Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.33
Nodes (6): 1. Shared Auth, Crypto & Identity Contracts (`shared/`), 2. Supabase Auth Hook, `profiles` Migration, RLS, Explicit `GRANT`s & Admin Seed (`supabase/`), 3. Mobile Expo SecureStore Session & Auth Flow (`root mobile app`), 4. Integration Verification & Local Gates (`tests/` & CI Parity), Tasks: Auth & Privacy-First Identity (`spec-01-auth-identity`), Workflow follow-up

### Community 77 - "mobile-gmetrix-keys.test.ts"
Cohesion: 0.15
Nodes (9): CertificationsQueryResult, DEFAULT_NOTIFICATIONS_LIMIT, MAX_NOTIFICATIONS_LIMIT, MockCertDbState, SAMPLE_CERTIFICATIONS, SAMPLE_KEYS, SAMPLE_NOTIFICATIONS, STUDENT_PROFILE (+1 more)

### Community 78 - "fetchMyNotifications"
Cohesion: 0.12
Nodes (19): DecryptedCertificationKeySchema, NotificationSchema, assertHttpBaseUrl(), CertificationKeyViewedRowSchema, CertificationsListTerminal, CertificationsSelectEqChain, CertificationsTableBuilder, CertificationsUpdateChain (+11 more)

### Community 79 - "shared/auth.ts"
Cohesion: 0.12
Nodes (22): INSTITUTIONAL_EMAIL_DOMAIN, isInstitutionalEmail(), normalizeInstitutionalEmail(), OtpCodeSchema, ProfileProjectionInput, QrTokenSchema, RoleSchema, SignInRequest (+14 more)

### Community 80 - "Database Schema, RLS, Grants & Encryption"
Cohesion: 0.40
Nodes (5): 1. Server-Side `before-user-created` Auth Hook, 2. `public.profiles` Table Schema, 3. Explicit `GRANT`s & Row Level Security, 4. Encryption, Blind Index & Opaque QR Architecture, Database Schema, RLS, Grants & Encryption

### Community 81 - "Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`)"
Cohesion: 0.40
Nodes (5): Requirement: Organization Membership Applications & Scoped Approval (`FR-ORG-03`), Scenario: Organization officer approves a member application, Scenario: Organization officer attempts to promote a member to officer, Scenario: Student attempts to self-approve or claim officer role, Scenario: Student submits a pending membership application

### Community 82 - "Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`)"
Cohesion: 0.40
Nodes (5): Requirement: Two-Tier Organization Hierarchy (`FR-ORG-01`, `FR-ORG-02`), Scenario: Assigned officer customizes their organization page, Scenario: Creating a Sub-Organization under a Main Organization, Scenario: Officer attempts to edit another organization, Scenario: Rejecting three-level nesting or self-parenting

### Community 84 - "metro.config.js"
Cohesion: 0.22
Nodes (6): config, { getDefaultConfig }, path, webAdminAbsolutePattern, webAdminDir, expo

### Community 85 - "Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.40
Nodes (5): 2. Core Schema Migration, 3-Role RBAC RLS & Explicit `GRANT`s (`supabase/`), 3. Per-Role RLS Contract & Newman Verification Suites (`tests/api/`), 4. Integration Verification, Ponytail Audit & Local Gates, Tasks: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), Workflow follow-up

### Community 86 - "scripts"
Cohesion: 0.40
Nodes (5): scripts, build, dev, preview, typecheck

### Community 87 - "services/forms.ts"
Cohesion: 0.12
Nodes (14): FormCreateInput, FormUpdateInput, ReviewMembershipApplicationResult, SubmitMembershipApplicationResult, createForm(), fetchSingleForm(), FormsListTerminal, FormsSelectChain (+6 more)

### Community 88 - "ADDED Requirements"
Cohesion: 0.09
Nodes (21): ADDED Requirements, conditional-forms-metrics Specification, Purpose, Requirement: Attendance-Gated Single-Submission Post-Event Evaluation (`FR-FORM-02`), Requirement: Bounded Conditional Form Schema and 1-Level Visibility (`FR-FORM-01`, `ADR-010`), Requirement: Forms and Form Submissions Schema with RLS and Grants (`FR-FORM-01`, `SAB §6`), Requirement: Mobile Conditional Forms, Applications Review, and Metrics UI (`FR-FORM-01`, `FR-FORM-02`, `FR-FORM-03`, `FR-ORG-03`), Requirement: Org Membership Application Submission and Officer Review (`FR-ORG-03`, `FR-FORM-01`) (+13 more)

### Community 89 - "gmetrixAdmin.ts"
Cohesion: 0.07
Nodes (47): InstitutionalEmailSchema, AdminDirectoryEntry, AdminDirectoryEntrySchema, CertificationCreateInput, CertificationCreateInputSchema, CertificationKeyBatch, CertificationKeyBatchSchema, CertificationSchema (+39 more)

### Community 91 - "mobile-forms-ui.test.tsx"
Cohesion: 0.12
Nodes (18): ConditionalFormBuilder(), createDefaultDraftField(), defaultEqualsForController(), FIELD_TYPE_OPTIONS, getMaxNumericQId(), RATING_SCALE, reconcileDependentVisibleIf(), styles (+10 more)

### Community 92 - "Form"
Cohesion: 0.20
Nodes (18): Exact Surfaces Touched, OrgMembershipStatus, EventEvaluationMetrics, Form, FormSchemaJson, FormSubmission, FormType, OrgMembershipApplication (+10 more)

### Community 93 - "Requirement: Mandatory 6-digit email OTP verification"
Cohesion: 0.50
Nodes (4): Requirement: Mandatory 6-digit email OTP verification, Scenario: Invalid or expired OTP is rejected, Scenario: Unconfirmed signup cannot establish an active session, Scenario: Valid 6-digit OTP confirms account and issues session

### Community 94 - "Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`)"
Cohesion: 0.50
Nodes (4): Requirement: Scoped Announcements with Expiration & Soft Delete (`FR-DEPT-02`, `FR-ORG-02`), Scenario: Officer attempts to publish a department-wide or cross-org announcement, Scenario: Officer publishes an announcement for their assigned organization, Scenario: Student reads active global and joined-organization announcements

### Community 95 - "offlineAttendanceDb.ts"
Cohesion: 0.04
Nodes (41): RejectedAttendanceScan, ApplySyncBatchOutcomeParams, ApplySyncBatchOutcomeResult, buildUpsertEventRosterSql(), CachedEventAttendanceConfigInput, CachedEventAttendanceConfigSchema, COUNT_ALL_PENDING_SQL, COUNT_PENDING_BY_EVENT_SQL (+33 more)

### Community 96 - "services/events.ts"
Cohesion: 0.07
Nodes (31): IsoTimestampSchema, SafeHttpUrlSchema, EventStatusSchema, EventUpdateInputSchema, SyncAttendanceScansRequest, SyncAttendanceScansRequestSchema, assertHttpBaseUrl(), CancelEventRegistrationResponseSchema (+23 more)

### Community 97 - "OfflineAttendanceStore"
Cohesion: 0.11
Nodes (14): Milestone 1 — Foundation, Auth & Security (Sprint 1), Milestone 2 — Org Hub, Media & GMetrix Distribution (Sprint 2), Milestone 3 — Events, Offline Attendance & Conditional Forms (Sprint 3), Milestone 4 — Hardening, QA & Production Cutover (Sprint 4), Milestones & Per-Spec Checklist, MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker, Ponytail Implementation Rules (Apply to Every Spec), Ponytail Shortcut Ledger (+6 more)

### Community 98 - "gmetrix-crypto.ts"
Cohesion: 0.10
Nodes (38): computeEmailBlindIndex(), DecryptedPiiPayload, decryptPii(), EncryptedPiiPayload, encryptPii(), generateOpaqueQrToken(), rotateEncryptedPii(), textEncoder (+30 more)

### Community 99 - "offline-attendance-sqlite.test.ts"
Cohesion: 0.10
Nodes (11): createOfflineAttendanceStore(), SqliteBindValue, NodeSqliteStatement, { DatabaseSync }, EVENT_START_MS, execAsync(), getFirstAsync(), makeBootstrapResponse() (+3 more)

### Community 100 - "DepartmentAboutView.tsx"
Cohesion: 0.23
Nodes (16): DepartmentInfo, DepartmentInfoCreateInput, DepartmentInfoUpdateInput, MapPinIcon(), areLeadershipEntriesEqual(), DepartmentAboutView(), DepartmentAboutViewProps, DepartmentEditForm() (+8 more)

### Community 101 - "my-certification-keys/core.ts"
Cohesion: 0.09
Nodes (36): Surfaces Touched, maskCertificationKey(), CallerActiveProfile, createMyKeysRingResolver(), DecryptedCertificationKeyDto, EncryptedCertificationKeyRow, extractCertificationMeta(), JoinedCertification (+28 more)

### Community 102 - "deptOrg.ts"
Cohesion: 0.12
Nodes (10): DEFAULT_ANNOUNCEMENTS_LIMIT, DeptOrgEqFilterChain, DeptOrgListTerminal, DeptOrgOrgAnnouncementsFilterChain, DeptOrgQueryResult, DeptOrgSingleTerminal, DeptOrgSupabaseClient, ORG_ANNOUNCEMENTS_MAX_PAGE_SIZE (+2 more)

### Community 103 - "Requirements"
Cohesion: 0.12
Nodes (16): gmetrix-csv-and-push Specification, Purpose, Requirement: Authenticated Mobile Certification Directory, My Keys & In-App Alerts (`FR-CERT-01`, `FR-CERT-05`), Requirement: Blind-Index Matching, Idempotent Partial Commit & Sanitized Fallback CSV (`FR-CERT-02`, `FR-CERT-03`, `FR-CERT-04`), Requirement: Certification, Encrypted Key, Notification & Push Token Schema with RLS (`FR-CERT-01`, `ADR-008`, `SAB §6`), Requirement: Content-Free Expo Push Notifications (`FR-CERT-05`, `SAB §7.2`), Requirement: Web Admin GMetrix Distribution & Faculty-to-Admin Promotion UI (`FR-CERT-02`, `FR-CERT-04`, `FR-AUTH-02`, `ADR-009`), Requirements (+8 more)

### Community 104 - "events-attendance-backend.test.ts"
Cohesion: 0.07
Nodes (62): Surfaces Touched, 1. Shared Event Contracts & Pure Attendance Engine (`shared/`), MobileHubRoute, AttendanceRecordSchema, EventBootstrapResponseSchema, EventRegistrationSchema, EventRosterEntrySchema, OnlineMeetingUrlSchema (+54 more)

### Community 105 - "services/events.ts"
Cohesion: 0.10
Nodes (24): AttendanceStatusSchema, AutoCheckoutMinsSchema, canManageEvent(), canScanEventAttendance(), CheckoutSourceSchema, CooldownSecsSchema, Event, EventBaseShape (+16 more)

### Community 106 - "Requirement: Deterministic institutional email blind-index lookup"
Cohesion: 0.67
Nodes (3): Requirement: Deterministic institutional email blind-index lookup, Scenario: Different emails produce distinct blind indexes, Scenario: Equivalent email casing and whitespace produce identical blind index

### Community 107 - "useEventsAndAttendance.ts"
Cohesion: 0.09
Nodes (48): AttendanceRecord, EventCreateInput, EventUpdateInput, SyncAttendanceScanInput, SyncAttendanceScansResponse, SyncAttendanceScansResponseSchema, VisibleEvent, CompressImageResponse (+40 more)

### Community 108 - "mobile-events-ui.test.ts"
Cohesion: 0.12
Nodes (14): EventBootstrapResponse, createMockEventsClient(), createNodeSqliteDriver(), createSqliteStore(), { DatabaseSync }, FiberLike, makeBaseEvents(), NodeSqliteDatabase (+6 more)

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
Cohesion: 0.18
Nodes (10): 1. RPC-Owned Submissions vs Direct PostgREST Inserts on `form_submissions`, 2. Bounded Field Model & 1-Level `visibleIf` Enforcement, 3. Post-Event Evaluation Eligibility Across Onsite & Online Modalities, 4. RLS Policies, Explicit `GRANT`s & RA 10173 Privacy Rules, Context, Decisions, Design: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`), Goals / Non-Goals (+2 more)

### Community 114 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, ../_shared/gmetrix-csv, @supabase/supabase-js

### Community 115 - "imports"
Cohesion: 0.33
Nodes (5): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 117 - "sync-attendance-scans/core.ts"
Cohesion: 0.10
Nodes (31): readStreamWithLimit(), constantTimeEqual(), signHmacHex(), CommitAttendanceScanBatchResult, createQrSecretResolver(), createSyncRpcDatabaseAdapter(), handleSyncAttendanceScansRequest(), hasOnlyKeys() (+23 more)

### Community 118 - "EventsAndAttendanceView.tsx"
Cohesion: 0.10
Nodes (33): UX Laws Embedded Across Every Surface, formatManilaDateTime(), BackIcon(), CheckCircleIcon(), ClockIcon(), PlusIcon(), ScanIcon(), SearchIcon() (+25 more)

### Community 119 - "AuthIdentityScreen.tsx"
Cohesion: 0.14
Nodes (26): Decisions, PublicProfileDto, CcsCrestMark(), EyeIcon(), EyeOffIcon(), IdCardIcon(), LockIcon(), MailIcon() (+18 more)

### Community 120 - "Tasks: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)"
Cohesion: 0.25
Nodes (5): 2. Mobile Bundle Exclusion & Root Tooling Isolation, 3. Standalone Vite + React SPA, Admin Login & Route Guard (`web-admin/`), 4. Playwright E2E Smoke Tests, CI Integration & Audits (`tests/e2e/`, `.github/`), Tasks: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Workflow follow-up

### Community 121 - "Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)"
Cohesion: 0.22
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`), What Changes, Why

### Community 122 - "AppIcons.tsx"
Cohesion: 0.16
Nodes (26): BellIcon(), CertsIcon(), ChevronIcon(), CloseIcon(), EventsIcon(), ExpandIcon(), FlipIcon(), HomeIcon() (+18 more)

### Community 123 - "secure-store.verify.ts"
Cohesion: 0.18
Nodes (6): encoder, Op, SimulatedCrash, summarizeSessionValue(), utf8Bytes(), SECURE_STORE_CHUNK_BYTES

### Community 124 - "useKeysAndAlerts.ts"
Cohesion: 0.18
Nodes (20): Certification, DecryptedCertificationKey, Notification, CertificationsAndKeysViewProps, isKeysRoute(), mergeReadNotificationOverrides(), mergeViewedKeyOverrides(), useKeysAndAlerts() (+12 more)

### Community 125 - "Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`)"
Cohesion: 0.25
Nodes (7): 1. Shared Contracts & Pure Conditional Form Engine, 2. Database Schema, RLS, Grants & PostgreSQL RPCs, 3. Mobile Data Services & Hooks (Feature-First), 4. Minimal Mobile UI Integration, 5. Quality Gates, Audits & Emulator Verification, Tasks: Conditional Form Builder, Org Membership Review & Host Evaluation Metrics (`spec-07-conditional-forms-metrics`), Workflow follow-up

### Community 126 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/attendance-engine, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 128 - "pushNotifications.ts"
Cohesion: 0.18
Nodes (11): parseNotificationDeepLink(), PushPlatform, LinkingLike, NotificationDeepLinkRoute, PushTokenDriver, registerDevicePushToken(), RegisteredPushToken, RegisteredPushTokenSchema (+3 more)

### Community 129 - "media-upload.ts"
Cohesion: 0.36
Nodes (9): CompressImageRequestMeta, CompressImageDeps, ALLOWED_INPUT_IMAGE_MIME_TYPES, AllowedInputImageMime, MAX_MEDIA_UPLOAD_BYTES, MEDIA_STORAGE_BUCKET, MEDIA_VARIANT_LIMITS, MediaKind (+1 more)

### Community 131 - "vite.config.ts"
Cohesion: 0.29
Nodes (5): vite, @vitejs/plugin-react, rootDir, sharedDir, supabaseSharedDir

### Community 132 - "main.tsx"
Cohesion: 0.33
Nodes (4): @fontsource/jetbrains-mono, @fontsource/public-sans, react-dom, rootElement

### Community 134 - "MyCcsHubScreen.tsx"
Cohesion: 0.14
Nodes (20): App(), expo-status-bar, findOrganizationById(), RefreshIcon(), FadeSlideView(), OfficerQrScannerView(), compareAnnouncementsNewestFirst(), getFirstName() (+12 more)

## Knowledge Gaps
- **36 isolated node(s):** `@supabase/supabase-js`, `@types/qrcode`, `react`, `zod`, `@types/jest` (+31 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 995 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **20 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Implementation Bug Log` connect `OrgDetailView.tsx` to `OfflineAttendanceStore`, `gmetrix-crypto.ts`, `forms-service.test.ts`, `MyCcsHubScreen.tsx`, `adminAuth.ts`, `fetchOrganizationAnnouncements`, `my-certification-keys/core.ts`, `useEventsAndAttendance.ts`, `shared/forms.ts`, `ref_supabase_supabase_js`, `sync-attendance-scans/core.ts`, `EventsAndAttendanceView.tsx`, `AuthIdentityScreen.tsx`, `gmetrixAdmin.ts`, `mobile-forms-ui.test.tsx`, `useKeysAndAlerts.ts`?**
  _High betweenness centrality (0.071) - this node is a cross-community bridge._
- **Are the 10 inferred relationships involving `MyCcsHubScreen()` (e.g. with `Decisions` and `Surfaces Touched`) actually correct?**
  _`MyCcsHubScreen()` has 10 INFERRED edges - model-reasoned connections that need verification._
- **What connects `@supabase/supabase-js`, `@types/qrcode`, `react` to the rest of the system?**
  _36 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `Product Requirements Document (PRD_MyCCS.md)` be split into smaller, more focused modules?**
  _Cohesion score 0.05213089802130898 - nodes in this community are weakly interconnected._
- **Why does `MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker` connect `OfflineAttendanceStore` to `Product Requirements Document (PRD_MyCCS.md)`, `OrgDetailView.tsx`?**
  _High betweenness centrality (0.053) - this node is a cross-community bridge._
- **Are the 4 inferred relationships involving `useEventsAndAttendance()` (e.g. with `Implementation Bug Log` and `.countPendingScans()`) actually correct?**
  _`useEventsAndAttendance()` has 4 INFERRED edges - model-reasoned connections that need verification._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.09090909090909091 - nodes in this community are weakly interconnected._