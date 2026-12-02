# Graph Report - MyCCS  (2026-12-02)

## Corpus Check
- 185 files · ~160,946 words
- Verdict: corpus is large enough that graph structure adds value.
- Unclassified: 18 file(s) not represented in the graph (top: (none) 13, .example 2, .log 1)

## Summary
- 1749 nodes · 3232 edges · 121 communities (99 shown, 22 thin omitted)
- Extraction: 95% EXTRACTED · 5% INFERRED · 0% AMBIGUOUS · INFERRED: 169 edges (avg confidence: 0.91)
- Token cost: 0 input · 0 output

## Graph Freshness
- Built from commit: `7a35ff49`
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
- ImageManipulatorContextLike
- AuthIdentityScreen.tsx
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
- Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)
- compilerOptions
- Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)
- adminAuth.ts
- Design System: MyCCS
- app.js
- Product
- mediaUpload.ts
- dept-org-pages.test.ts
- web-admin-guard.spec.ts
- scripts
- web-admin-gmetrix.spec.ts
- DepartmentAboutView.tsx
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
- updates
- dept-org.ts
- Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)
- Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)
- web-admin.ts
- Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)
- gmetrix-csv-push.test.ts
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
- mobile-gmetrix-keys.test.ts
- Requirement: Deterministic institutional email blind-index lookup
- Requirement: Persistent mobile session storage
- Requirement: Profile access control, role immutability, and admin bootstrapping
- Requirement: Server-side institutional email domain restriction
- attributes
- metro.config.js
- Milestones & Per-Spec Checklist
- attributes
- attributes
- Surfaces Touched
- gmetrix.ts
- jobs
- rules
- import-gmetrix-keys/core.ts
- AdminDashboardShell.tsx
- name
- GMetrixImportPanel.tsx
- with
- import-gmetrix-keys/index.ts
- gmetrix-crypto.ts
- env
- auth-identity.test.ts
- my-certification-keys/core.ts
- reviews
- Requirements
- build
- deploy
- MyCCS Repository Rules (rules.md)
- DeptOrgSelectChain
- codeql
- Standalone Vite+React SPA web-admin/ on Cloudflare Pages
- Product Requirements Document (PRD_MyCCS.md)
- GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline
- contact_links
- on
- imports
- imports
- MyCCS Documentation Synchronization & Architecture Re-Baseline Brief
- snyk
- jest
- playwright
- ManipulatedImageRef

## God Nodes (most connected - your core abstractions)
1. `Surfaces Touched` - 30 edges
2. `MyCcsHubScreen()` - 26 edges
3. `useKeysAndAlerts()` - 22 edges
4. `AuthIdentityScreen()` - 22 edges
5. `handleImportGMetrixKeysRequest()` - 21 edges
6. `GMetrixImportPanel()` - 19 edges
7. `Implementation Bug Log` - 19 edges
8. `with` - 18 edges
9. `formatWebAdminError()` - 17 edges
10. `App()` - 17 edges

## Surprising Connections (you probably didn't know these)
- `Decisions` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-27-spec-04-dept-and-org-pages/design.md → shared/dept-org.ts
- `What Changes` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-27-spec-04-dept-and-org-pages/proposal.md → shared/dept-org.ts
- `What Changes` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/proposal.md → shared/dept-org.ts
- `1. Shared Contracts, Edge Shared Primitives & Database Migration (`shared/`, `supabase/`)` --references--> `MobileHubRoute`  [INFERRED]
  openspec/changes/archive/2026-11-28-spec-05-gmetrix-csv-and-push/tasks.md → shared/dept-org.ts
- `Ponytail Shortcut Ledger` --references--> `PushTokenDriver`  [INFERRED]
  openspec/ROADMAP.md → src/services/pushNotifications.ts

## Import Cycles
- None detected.

## Communities (121 total, 22 thin omitted)

### Community 0 - "Root AGENTS.md Guide"
Cohesion: 0.16
Nodes (18): Root AGENTS.md Guide, Phase 0 Dependabot Maintenance (Root + web-admin/), CI/CD Pipeline Specification, Post-Merge CD Phases 4-5 (Expo EAS, Cloudflare Pages, Supabase), PR CI Phases 1-3 (Jira, CodeQL/Snyk/CodeRabbit, Jest/Newman/Playwright), Git Branching & Version Control Strategy, GitHub Directory AGENTS.md Guide (.github/), Jira-Git Workflow Agent (+10 more)

### Community 1 - "package.json"
Cohesion: 0.12
Nodes (23): devDependencies, husky@^9.1.7, jest@~30.5.2, jest-expo@~58.0.15, jest-junit@^17.0.0, supabase@^3.3.0, @testing-library/react-native@^14.1.0, @types/jest@30.0.0 (+15 more)

### Community 2 - "Governance, CI/CD & Agent Guides"
Cohesion: 0.13
Nodes (11): DevSecOps Sentinel Agent, Jira-Git Workflow Agent, Postman API QA & Documentation Agent, React Native QA Specialist Agent, Jest Coverage Thresholds, Release Manager Agent, Supabase Architect Agent, Git Hygiene Rule (+3 more)

### Community 3 - "Expo App Config (app.json)"
Cohesion: 0.10
Nodes (20): backgroundColor, backgroundImage, foregroundImage, monochromeImage, adaptiveIcon, predictiveBackGestureEnabled, expo, android (+12 more)

### Community 4 - "core-schema.ts"
Cohesion: 0.10
Nodes (32): 1. Shared Core Schema Contracts & RBAC Helpers (`shared/`), AnnouncementSchema, AnnouncementUpdateInput, AnnouncementUpdateInputSchema, canManageDepartmentInfo(), canManageOrganization(), canPublishAnnouncement(), canReviewMembership() (+24 more)

### Community 5 - "deptOrg.ts"
Cohesion: 0.07
Nodes (39): AnnouncementCreateInputSchema, DepartmentInfoCreateInputSchema, compareAnnouncementsNewestFirst(), getGreeting(), getHeaderTitle(), HubTabId, mergeAcknowledgedAnnouncements(), MyCcsHubScreen() (+31 more)

### Community 6 - "Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Auth & Privacy-First Identity (`spec-01-auth-identity`), What Changes, Why

### Community 7 - "Requirements"
Cohesion: 0.07
Nodes (26): auth-identity Specification, Purpose, Requirement: Deterministic institutional email blind-index lookup, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Mandatory 6-digit email OTP verification, Requirement: Permanent opaque QR token and student ID privacy, Requirement: Persistent mobile session storage, Requirement: Profile access control, role immutability, and admin bootstrapping (+18 more)

### Community 8 - "Expo App Icon & Splash Assets"
Cohesion: 0.47
Nodes (6): Android Adaptive Icon Background (Expo Blueprint Grid), Android Adaptive Icon Foreground (Blue Expo Chevron), Android Adaptive Icon Monochrome (Gray Expo Chevron), Web Favicon (Rounded Blue Expo Chevron), Primary App Icon (Composite Expo Chevron on Blueprint), Splash Screen Icon (Concentric Rings on Black Grid)

### Community 10 - "AuthIdentityScreen.tsx"
Cohesion: 0.07
Nodes (43): App(), PublicProfileDto, SignInRequest, SignupRequest, SignupRequestSchema, UserRole, VerifyOtpRequest, VerifyOtpRequestSchema (+35 more)

### Community 11 - "TypeScript Strict Config"
Cohesion: 0.29
Nodes (6): expo/tsconfig.base, compilerOptions, strict, types, exclude, extends

### Community 12 - "MyCCS Plugin Metadata"
Cohesion: 0.50
Nodes (3): description, name, $schema

### Community 15 - "src/lib/supabase.ts"
Cohesion: 0.08
Nodes (29): encoder, Op, SimulatedCrash, summarizeSessionValue(), utf8Bytes(), assertPublishableClientKey(), isSecretSupabaseKeyPrefix(), isServiceRoleJwt() (+21 more)

### Community 26 - "overrides"
Cohesion: 0.22
Nodes (9): minimatch, minimatch, minimatch, overrides, @expo/fingerprint, glob@10, glob@13, test-exclude@7 (+1 more)

### Community 27 - "ADDED Requirements"
Cohesion: 0.20
Nodes (10): ADDED Requirements, Purpose, Requirement: Encrypted student profile provisioning and key versioning, Requirement: Permanent opaque QR token and student ID privacy, Scenario: Key version supports staged rotation, Scenario: Permanent QR token omits all raw PII, Scenario: Public and QR DTO projections exclude raw student ID, Scenario: Tampered QR token fails verification (+2 more)

### Community 28 - "MyCcsHubScreen.tsx"
Cohesion: 0.14
Nodes (19): react-native, maskCertificationKey(), FILTER_OPTIONS, styles, CertificationsAndKeysView(), handleToggleReveal(), renderMyKeysSection(), renderNotificationsSection() (+11 more)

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
Cohesion: 0.06
Nodes (39): @fontsource/jetbrains-mono, @fontsource/public-sans, react-dom, @types/node, @types/react-dom, vite, @vitejs/plugin-react, dependencies (+31 more)

### Community 34 - "OrgDetailView.tsx"
Cohesion: 0.22
Nodes (16): Announcement, AnnouncementCreateInput, Organization, OrganizationUpdateInput, OrgMembership, RbacActor, CompressImageResponse, AnnouncementsFeedViewProps (+8 more)

### Community 35 - "Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`)"
Cohesion: 0.10
Nodes (20): Purpose, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Requirements, Scenario: Admin access evaluation enforces strict admin role (+12 more)

### Community 36 - "Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)"
Cohesion: 0.10
Nodes (20): ADDED Requirements, Purpose, Requirement: Admin-Only Institutional Login and Route Guard (`FR-AUTH-01`, `FR-AUTH-02`, `FR-CERT-02`), Requirement: Cloudflare Pages Root-Directory Deployment Configuration (`ADR-009`), Requirement: Fail-Closed Edge Function CORS Allowlist (`ADR-009`, `SAB §8`), Requirement: Shared TypeScript DTOs and Zod Contracts (`ADR-009`, `FR-AUTH-01`, `FR-CERT-02`), Requirement: Standalone Web Admin SPA Excluded from Mobile Bundle (`ADR-009`), Scenario: Admin access evaluation enforces strict admin role (+12 more)

### Community 37 - "compilerOptions"
Cohesion: 0.11
Nodes (18): compilerOptions, isolatedModules, jsx, lib, module, moduleResolution, noEmit, noFallthroughCasesInSwitch (+10 more)

### Community 38 - "Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`)"
Cohesion: 0.05
Nodes (40): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Department About, Announcements Feed, Org Pages & Image Compression (`spec-04-dept-and-org-pages`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+32 more)

### Community 39 - "adminAuth.ts"
Cohesion: 0.23
Nodes (13): App(), handleReturnToLogin(), handleSignIn(), handleSignOut(), syncBrowserPath(), AccessDeniedView(), LoginView(), LoginViewProps (+5 more)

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
Cohesion: 0.14
Nodes (23): CompressImageRequestMeta, CompressImageRequestMetaSchema, CompressImageResponseSchema, MediaKindSchema, assertHttpBaseUrl(), defaultReadPreparedBlob(), FetchLike, ImageManipulatorDriver (+15 more)

### Community 44 - "dept-org-pages.test.ts"
Cohesion: 0.11
Nodes (19): ADMIN_PROFILE, applyMockOrderSpecs(), compareMockValues(), evaluatePostgrestCondition(), matchesPostgrestOrFilter(), MockOrderSpec, MockOrgAnnouncementsQueryParams, NOW (+11 more)

### Community 45 - "web-admin-guard.spec.ts"
Cohesion: 0.21
Nodes (9): @playwright/test@^1.65.1, @playwright/test, createSyntheticAccessToken(), createSyntheticSessionPayload(), encodeBase64Url(), MockCounters, MockPersona, MockRouteOptions (+1 more)

### Community 46 - "scripts"
Cohesion: 0.18
Nodes (11): scripts, android, db:test, ios, prepare, start, test, test:e2e (+3 more)

### Community 47 - "web-admin-gmetrix.spec.ts"
Cohesion: 0.16
Nodes (13): ADMIN_PERSONA, { Buffer: NodeBuffer }, CapturedImportRequest, createSyntheticAccessToken(), createSyntheticSessionPayload(), encodeBase64Url(), MockAdminEntry, MockBatch (+5 more)

### Community 48 - "DepartmentAboutView.tsx"
Cohesion: 0.23
Nodes (15): DepartmentInfo, DepartmentInfoCreateInput, DepartmentInfoUpdateInput, areLeadershipEntriesEqual(), DepartmentAboutViewProps, DepartmentEditForm(), handleSubmit(), DepartmentEditFormProps (+7 more)

### Community 49 - "web-admin-scaffold.test.ts"
Cohesion: 0.14
Nodes (18): AdminProfileDtoSchema, WebAdminRouteSchema, appendVaryOrigin(), CorsResolution, DenoEnvGlobal, handleCorsPreflight(), parseAllowedOrigins(), resolveCorsHeaders() (+10 more)

### Community 50 - "dependencies"
Cohesion: 0.14
Nodes (14): dependencies, expo-image-manipulator@^58.0.16, expo-secure-store@^58.0.3, expo-status-bar@~58.0.5, react@19.3.0, react-native@0.88.1, @supabase/supabase-js@^2.119.2, zod@^4.6.7 (+6 more)

### Community 53 - "core.ts"
Cohesion: 0.19
Nodes (14): detectImageMimeFromMagicBytes(), FormDataLike, handleCompressImageRequest(), isAllowedInputMime(), isBlobLike(), isMediaKind(), MAX_BODY_BYTES, MULTIPART_OVERHEAD_BYTES (+6 more)

### Community 54 - "MyCCS Web Admin (`web-admin/`)"
Cohesion: 0.33
Nodes (5): Architecture Boundaries, Cloudflare Pages Deployment, Local Development, MyCCS Web Admin (`web-admin/`), Verification

### Community 55 - "Development Placeholder Seeds (`supabase/development/`)"
Cohesion: 0.50
Nodes (3): Development Placeholder Seeds (`supabase/development/`), Placeholder Accounts, Usage

### Community 56 - "compress-image.test.ts"
Cohesion: 0.10
Nodes (20): buildValidFormData(), HTML_BYTES, JPEG_BYTES, makeBlobFile(), makeDeps(), makeMultipartRequest(), makeTestJwt(), makeValidToken() (+12 more)

### Community 57 - "Requirements"
Cohesion: 0.10
Nodes (19): dept-and-org-pages Specification, Purpose, Requirement: Department About Screen & Admin Governance (`FR-DEPT-01`), Requirement: Expiration-Aware Department & Organization Announcements Feed (`FR-DEPT-02`), Requirement: On-Device Image Pre-Compression (`SAB §7.3`, `ADR-007`), Requirement: Server-Side `compress-image` Edge Function & EXIF-Stripped WebP Pipeline (`FR-ORG-02`, `SAB §7.3`, `ADR-007`), Requirement: Two-Tier Organization Directory & Simplified Read-Only Org Page (`FR-ORG-01`, `FR-ORG-02`), Requirements (+11 more)

### Community 58 - "compress-image/index.ts"
Cohesion: 0.21
Nodes (13): buildPublicStorageObjectUrl(), classifyPersistenceFailure(), CompressImageAuthContext, CompressImageRuntimeEnv, loadWasmBytes(), resolveRuntimeEnv, CachedRuntime, ensureImageMagickInitialized() (+5 more)

### Community 59 - "updates"
Cohesion: 0.07
Nodes (27): prefix, patterns, update-types, patterns, expo, github-actions, npm-security, dependency-name (+19 more)

### Community 60 - "dept-org.ts"
Cohesion: 0.13
Nodes (33): Surfaces Touched, 1. Shared Media & Department/Org Contracts (`shared/`), AnnouncementFilter, buildOrganizationTree(), compareAnnouncementsNewestFirst(), compareIsoTimestamps(), compareOrgsByName(), DepartmentContactEntry (+25 more)

### Community 61 - "Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`)"
Cohesion: 0.25
Nodes (8): Capabilities, Impact, Modified Capabilities, New Capabilities, Out of Scope, Proposal: Core Schema & 3-Role RBAC RLS (`spec-02-core-schema-rls`), What Changes, Why

### Community 62 - "Design: Auth & Privacy-First Identity (`spec-01-auth-identity`)"
Cohesion: 0.29
Nodes (7): Context, Decisions, Design: Auth & Privacy-First Identity (`spec-01-auth-identity`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs, Surfaces Touched

### Community 63 - "web-admin.ts"
Cohesion: 0.24
Nodes (6): AdminAccessEvaluation, BlockedAdminRole, WebAdminEnv, WebAdminRoute, WebAdminRouteResolution, AccessDeniedViewProps

### Community 64 - "Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`)"
Cohesion: 0.08
Nodes (26): Context, Core Data Shapes, Database Schema, RLS, Grants & Encryption, Decisions, Design: Standalone Web Admin Portal Scaffold (`spec-03-web-admin-scaffold`), Goals / Non-Goals, Migration Plan, Risks / Trade-offs (+18 more)

### Community 65 - "gmetrix-csv-push.test.ts"
Cohesion: 0.11
Nodes (18): ExpoPushTokenSchema, CommitGMetrixKeyBatchInput, ExpoPushMessage, MAX_BODY_BYTES, GMETRIX_MY_KEYS_DEEP_LINK, makeImportDeps(), makeJsonImportRequest(), makeMultipartImportRequest() (+10 more)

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

### Community 78 - "mobile-gmetrix-keys.test.ts"
Cohesion: 0.05
Nodes (56): Certification, DecryptedCertificationKey, DecryptedCertificationKeySchema, Notification, NotificationSchema, parseNotificationDeepLink(), PushPlatform, CertificationsAndKeysViewProps (+48 more)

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

### Community 83 - "attributes"
Cohesion: 0.11
Nodes (18): description, label, options, placeholder, render, value, body, attributes (+10 more)

### Community 84 - "metro.config.js"
Cohesion: 0.22
Nodes (7): config, { getDefaultConfig }, path, webAdminAbsolutePattern, webAdminDir, expo@^58.0.26, expo

### Community 85 - "Milestones & Per-Spec Checklist"
Cohesion: 0.25
Nodes (8): Milestone 1 — Foundation, Auth & Security (Sprint 1), Milestone 2 — Org Hub, Media & GMetrix Distribution (Sprint 2), Milestone 3 — Events, Offline Attendance & Conditional Forms (Sprint 3), Milestone 4 — Hardening, QA & Production Cutover (Sprint 4), Milestones & Per-Spec Checklist, MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker, Ponytail Implementation Rules (Apply to Every Spec), Ponytail Shortcut Ledger

### Community 86 - "attributes"
Cohesion: 0.11
Nodes (18): description, label, multiple, options, placeholder, value, body, attributes (+10 more)

### Community 87 - "attributes"
Cohesion: 0.12
Nodes (15): description, label, options, placeholder, value, body, attributes, id (+7 more)

### Community 88 - "Surfaces Touched"
Cohesion: 0.24
Nodes (13): Surfaces Touched, authenticateEdgeRequest(), BoundedBodyReadResult, decodeBase64UrlUtf8(), EdgeAuthOptions, EdgeAuthResult, EdgeJsonResponder, extractBearerToken() (+5 more)

### Community 89 - "gmetrix.ts"
Cohesion: 0.10
Nodes (26): AdminDirectoryEntrySchema, CertificationCreateInput, CertificationCreateInputSchema, CertificationKeyBatch, CertificationKeyBatchSchema, CertificationSchema, ImportGMetrixKeysResponse, ImportGMetrixKeysResponseSchema (+18 more)

### Community 90 - "jobs"
Cohesion: 0.15
Nodes (12): concurrency, cancel-in-progress, group, env, EXPO_TOKEN, NODE_VERSION, jobs, newman (+4 more)

### Community 91 - "rules"
Cohesion: 0.15
Nodes (12): guidance, guidance, context, operations, apply, archive, rules, design (+4 more)

### Community 92 - "import-gmetrix-keys/core.ts"
Cohesion: 0.07
Nodes (47): CertificationRecord, ChainableRpcQuery, CommitGMetrixKeyBatchResult, CommitGMetrixKeyEntry, EXPO_PUSH_MAX_CONCURRENCY, FormDataLike, GMetrixCryptoSecrets, handleImportGMetrixKeysRequest() (+39 more)

### Community 93 - "AdminDashboardShell.tsx"
Cohesion: 0.19
Nodes (14): AdminDirectoryEntry, AdminProfileDto, AdminDashboardShell(), handleTabKeyDown(), selectTab(), AdminDashboardShellProps, AdminWorkspaceTab, FacultyPromotionPanel() (+6 more)

### Community 94 - "name"
Cohesion: 0.39
Nodes (12): steps, steps, steps, steps, steps, steps, steps, id (+4 more)

### Community 95 - "GMetrixImportPanel.tsx"
Cohesion: 0.23
Nodes (18): Implementation Bug Log, formatWebAdminError(), parseGMetrixCsv(), CsvPreviewState, formatFileSize(), GMetrixImportPanel(), handleCreateCertification(), handleFileChange() (+10 more)

### Community 96 - "with"
Cohesion: 0.17
Nodes (12): with, args, cache, category, eas-version, if-no-files-found, languages, name (+4 more)

### Community 97 - "import-gmetrix-keys/index.ts"
Cohesion: 0.15
Nodes (14): CallerProfileRecord, createImportSecretsResolver(), createRpcDatabaseAdapter(), DEFAULT_PUSH_BUDGET_MS, ExpoPushTicket, ImportGMetrixKeysDeps, parseExpoPushTickets(), RpcCallerLike (+6 more)

### Community 98 - "gmetrix-crypto.ts"
Cohesion: 0.10
Nodes (41): computeEmailBlindIndex(), DecryptedPiiPayload, decryptPii(), EncryptedPiiPayload, encryptPii(), generateOpaqueQrToken(), rotateEncryptedPii(), textEncoder (+33 more)

### Community 99 - "env"
Cohesion: 0.18
Nodes (11): HEAD_REF, JEST_JUNIT_OUTPUT_DIR, PR_AUTHOR, PR_TITLE, SNYK_TOKEN, if, name, runs-on (+3 more)

### Community 100 - "auth-identity.test.ts"
Cohesion: 0.13
Nodes (21): INSTITUTIONAL_EMAIL_DOMAIN, InstitutionalEmailSchema, isInstitutionalEmail(), normalizeInstitutionalEmail(), OtpCodeSchema, ProfileProjectionInput, PublicProfileDtoSchema, QrTokenSchema (+13 more)

### Community 101 - "my-certification-keys/core.ts"
Cohesion: 0.12
Nodes (23): CallerActiveProfile, createMyKeysRingResolver(), load(), DecryptedCertificationKeyDto, EncryptedCertificationKeyRow, extractCertificationMeta(), handleMyCertificationKeysRequest(), getAesDecryptKey() (+15 more)

### Community 102 - "reviews"
Cohesion: 0.25
Nodes (7): base_branches, enabled, unit_tests, reviews, auto_review, finishing_touches, enabled

### Community 103 - "Requirements"
Cohesion: 0.12
Nodes (16): gmetrix-csv-and-push Specification, Purpose, Requirement: Authenticated Mobile Certification Directory, My Keys & In-App Alerts (`FR-CERT-01`, `FR-CERT-05`), Requirement: Blind-Index Matching, Idempotent Partial Commit & Sanitized Fallback CSV (`FR-CERT-02`, `FR-CERT-03`, `FR-CERT-04`), Requirement: Certification, Encrypted Key, Notification & Push Token Schema with RLS (`FR-CERT-01`, `ADR-008`, `SAB §6`), Requirement: Content-Free Expo Push Notifications (`FR-CERT-05`, `SAB §7.2`), Requirement: Web Admin GMetrix Distribution & Faculty-to-Admin Promotion UI (`FR-CERT-02`, `FR-CERT-04`, `FR-AUTH-02`, `ADR-009`), Requirements (+8 more)

### Community 104 - "build"
Cohesion: 0.25
Nodes (8): if, name, needs, runs-on, strategy, build, platform, matrix

### Community 105 - "deploy"
Cohesion: 0.25
Nodes (8): environment, if, name, needs, runs-on, name, url, deploy

### Community 106 - "MyCCS Repository Rules (rules.md)"
Cohesion: 0.24
Nodes (10): Verified @lpunetwork.edu.ph Email+Password+6-Digit OTP Auth, Server-Side before-user-created @lpunetwork.edu.ph Auth Hook, Software Architecture Baseline (SCRUM-9), Resend Custom SMTP (6-Digit Verification OTP), Supabase Backend (PostgreSQL 17, Auth, Storage, Deno 2), Atomic Commit Rule (Client + Supabase), MyCCS Repository Rules (rules.md), Sensitive File Guard (+2 more)

### Community 108 - "codeql"
Cohesion: 0.29
Nodes (7): name, permissions, runs-on, codeql, actions, contents, security-events

### Community 109 - "Standalone Vite+React SPA web-admin/ on Cloudflare Pages"
Cohesion: 0.20
Nodes (9): Shared Contracts (shared/), SQL-Seeded Admin Bootstrapping & Faculty Promotion, Web Admin GMetrix CSV Key Distribution, Offline-First Permanent QR Attendance, Edge Function: compress-image (EXIF Strip & WebP), Content-Free Expo Push Notifications, Edge Function: import-gmetrix-keys, MyCCS Mobile App (Expo React Native + SQLite) (+1 more)

### Community 110 - "Product Requirements Document (PRD_MyCCS.md)"
Cohesion: 0.24
Nodes (9): Docs Directory AGENTS.md Guide (docs/), Documentation SSOT Boundaries, Agile Project Brief & Proposal, 4-Sprint Agile Delivery Roadmap, SMART Objectives (<200ms QR, <10s 500-row CSV, 100% Sync), Bounded Conditional Form Builder (JSONB + Zod), Product Requirements Document (PRD_MyCCS.md), Two-Tier Organization Hierarchy (Main Org -> Sub-Org) (+1 more)

### Community 111 - "GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline"
Cohesion: 0.33
Nodes (9): DevSecOps Sentinel Agent, React Native QA Specialist Agent, Release Manager Agent, CI Phase 3: Automated QA (Jest, Newman, Playwright), CI Phase 5: Production Deploy (Web Admin & Supabase), CI Phase 4: Expo EAS Build, GitHub Actions Multi-Tiered DevSecOps CI/CD Pipeline, CI Phase 2: Static Analysis (CodeRabbit, CodeQL, Snyk) (+1 more)

### Community 112 - "contact_links"
Cohesion: 0.33
Nodes (5): blank_issues_enabled, contact_links, about, name, url

### Community 113 - "on"
Cohesion: 0.33
Nodes (6): on, pull_request, push, branches, types, branches

### Community 114 - "imports"
Cohesion: 0.29
Nodes (6): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, ../_shared/gmetrix-csv, @supabase/supabase-js

### Community 115 - "imports"
Cohesion: 0.33
Nodes (5): imports, ../_shared/cors, ../_shared/edge-auth, ../_shared/gmetrix-crypto, @supabase/supabase-js

### Community 117 - "snyk"
Cohesion: 0.40
Nodes (5): HAS_SNYK_TOKEN, snyk, env, name, runs-on

### Community 118 - "jest"
Cohesion: 0.50
Nodes (4): name, needs, runs-on, jest

### Community 119 - "playwright"
Cohesion: 0.50
Nodes (4): playwright, name, needs, runs-on

## Knowledge Gaps
- **16 isolated node(s):** `expo/tsconfig.base`, `MyCCS Code Agent`, `Supabase Architect Agent`, `Resend Custom SMTP (6-Digit Verification OTP)`, `Sensitive File Guard` (+11 more)
  These have ≤1 connection - possible missing edges or undocumented components. (Counts symbols only; 787 node(s) total have ≤1 connection when file, concept and rationale nodes are included.)
- **22 thin communities (<3 nodes) omitted from report** — run `graphify query` to explore isolated nodes.

## Suggested Questions
_Questions this graph is uniquely positioned to answer:_

- **Why does `Implementation Bug Log` connect `GMetrixImportPanel.tsx` to `import-gmetrix-keys/index.ts`, `gmetrix-crypto.ts`, `deptOrg.ts`, `AuthIdentityScreen.tsx`, `mobile-gmetrix-keys.test.ts`, `core.ts`, `Milestones & Per-Spec Checklist`, `Surfaces Touched`, `dept-org.ts`, `AdminDashboardShell.tsx`?**
  _High betweenness centrality (0.063) - this node is a cross-community bridge._
- **Are the 29 inferred relationships involving `Surfaces Touched` (e.g. with `MobileHubRoute` and `maskCertificationKey()`) actually correct?**
  _`Surfaces Touched` has 29 INFERRED edges - model-reasoned connections that need verification._
- **What connects `expo/tsconfig.base`, `MyCCS Code Agent`, `Supabase Architect Agent` to the rest of the system?**
  _16 weakly-connected nodes found - possible documentation gaps or missing edges._
- **Should `package.json` be split into smaller, more focused modules?**
  _Cohesion score 0.11594202898550725 - nodes in this community are weakly interconnected._
- **Why does `MyCCS OpenSpec SDD Roadmap, Spec Checklist & Bug Tracker` connect `Milestones & Per-Spec Checklist` to `MyCCS Repository Rules (rules.md)`, `GMetrixImportPanel.tsx`?**
  _High betweenness centrality (0.058) - this node is a cross-community bridge._
- **Are the 5 inferred relationships involving `MyCcsHubScreen()` (e.g. with `Surfaces Touched` and `Surfaces Touched`) actually correct?**
  _`MyCcsHubScreen()` has 5 INFERRED edges - model-reasoned connections that need verification._
- **Should `Governance, CI/CD & Agent Guides` be split into smaller, more focused modules?**
  _Cohesion score 0.1286549707602339 - nodes in this community are weakly interconnected._