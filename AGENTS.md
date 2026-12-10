<!-- lean-ctx -->

Always use the tools provided by the mcp lean-ctx.


[Refernce](../LEAN-CTX.md)

<!-- /lean-ctx -->

## Local Mobile Testing (Android + `agent-device`)

- Run `agent-device` commands (`boot`, `open`, `snapshot -i`, `close`) in a **single `BypassSandbox: true` command** on Windows; separate command calls tear down the `agent-device` daemon and emulator on exit.
- Boot Android headless with `agent-device boot --platform android --headless` and verify `adb devices` shows `device`.
- If Expo Go is missing or outdated, fetch the latest SDK APK from `https://api.expo.dev/v2/versions` (`sdkVersions.<latest>.androidClientUrl`) and install via `adb install -r -d`.
- Open Expo Go by package name (`agent-device open host.exp.exponent --platform android`) or launch a running dev/tunnel URL via `adb shell am start -a android.intent.action.VIEW -d "<exp|exps>://..."`.
- Verify UI changes using `agent-device snapshot -i` (`@e*` element refs) and take screenshots (`agent-device screenshot`) for verification of agent work or debugging/testing sessions, then run `agent-device close`.
- Never run `--eas` or cloud simulator commands (Expo Free Plan — keep all emulation, bundling, and builds strictly local).

# MyCCS Agent Instructions

## Project Shape

- **Mobile App (root):** Expo React Native app in TypeScript (`index.ts` registers `App.tsx`).
- **Web Admin (`web-admin/`):** Standalone Vite + React SPA for faculty/admin GMetrix CSV key distribution, deployed independently to Cloudflare Pages and excluded from the mobile bundle.
- **Shared Contracts (`shared/`):** Shared TypeScript types and Zod schemas.
- **Backend (`supabase/`):** PostgreSQL 17 (RLS + explicit `GRANT`s), `@lpunetwork.edu.ph` Email/Password/OTP Auth (server-side domain hook + Resend SMTP), Storage, and Deno 2 Edge Functions.

## Common Commands

- Start mobile app: `npm start`
- Run Android / iOS / Web: `npm run android` | `npm run ios` | `npm run web`
- Run unit tests: `npm test`

## Directory Guides & Rules

- Repo-wide rules: [rules.md](rules.md)
- Documentation SSOT: [docs/AGENTS.md](docs/AGENTS.md)
- Supabase backend & migrations: [supabase/AGENTS.md](supabase/AGENTS.md)
- Testing (Jest, Newman, Playwright): [tests/AGENTS.md](tests/AGENTS.md)
- Repo automation scripts: [scripts/AGENTS.md](scripts/AGENTS.md)
- GitHub workflows & agents: [.github/AGENTS.md](.github/AGENTS.md)

## Authoritative Docs

- [PRD (`docs/jira/PRD_MyCCS.md`)](docs/jira/PRD_MyCCS.md) for confirmed product requirements and MVP cutline.
- [Software Architecture Baseline (`SCRUM-9`)](docs/jira/Software_Architecture_Baseline.md) for system diagrams, ERD, RBAC, offline sync, encryption/blind index, and ADRs.
- [Agile Project Brief](docs/jira/College%20Department%20App%20-%20Agile%20Project%20Brief_Proposal.md) for stakeholder goals, SMART metrics, and 4-sprint plan.
- [CI/CD Pipeline Specification](docs/jira/CI_CD%20Pipeline%20Specification_%20Centralized%20Department%20Mobile%20App.md) for DevSecOps gates and post-merge CD.
- [Git Branching & Version Control Strategy](docs/jira/Git%20Branching%20%26%20Version%20Control%20Strategy.md) for `SCRUM-*` branches, Conventional Commits, and atomic commits.

## Editing Guidance

- Follow [rules.md](rules.md) and the directory-specific `AGENTS.md` before modifying files.
- Before Squash & Merge on any open PR, run the `coderabbit-pr-gate` skill (`.agents/skills/coderabbit-pr-gate/scripts/trigger-coderabbit-review.sh [PR_NUMBER] --wait`) to trigger `@coderabbitai review` and inspect findings.
- At the end of any `ship` workflow, keep the feature branch checked out until its PR is merged (since `gh-ship.sh` finishes before merge and `gh-pr.sh merge` without an explicit PR number targets the current branch's PR); once the feature PR is squash-merged, always check out `develop` and run `git pull --rebase origin develop` to synchronize the local `develop` branch.
- Keep agent prompts, skill signatures, and hook contracts in sync across `.agents/` and `.github/agents/`.
- Link to the docs above instead of repeating their contents.

## Mobile UX Guidelines & Principles

> **Audit Directive:** Before finishing any task that creates or modifies mobile screens, UI components, or user flows, audit your changes against every rule below.

### Navigation Architecture & Information Hierarchy

- **Do** keep primary bottom navigation to **3–5 top-level destinations**; **Don't** hide core sections inside a hamburger/drawer menu (reserve overflow menus for infrequent items like Settings or Help).
- **Do** preserve native platform back behavior on every screen (Android predictive system back gesture; iOS top-left Back button + edge-swipe); **Don't** override or break expected back-navigation stacks.
- **Do** use single-column layouts with **one primary filled CTA button per screen**, toning down secondary actions as outlined buttons, text links, or subsequent steps; **Don't** crowd a screen with competing filled buttons or banners.
- **Do** prioritize the user's primary task at the top of the hierarchy and design for the smallest mobile viewport first; **Don't** port desktop side panels or non-essential extras onto mobile screens.
- **Do** keep all interactive controls and hints permanently visible; **Don't** rely on hover states or hidden triggers to reveal menus or actions.

### Touch Targets, Spacing & Thumb-Zone Ergonomics

- **Do** enforce a minimum tappable hit area of **44×44 pt on iOS** and **48×48 dp on Android** (at least **24×24 CSS px** floor on mobile web, aiming for 44 px) on every button, icon, chip, and standalone link (add padding or `hitSlop` when the visual icon is smaller).
- **Do** maintain at least **8 dp** of spacing between adjacent interactive targets; **Don't** pack chips, icon buttons, or list actions tightly enough to cause mis-taps.
- **Do** place the primary action button in the **center or lower portion** of the screen for one-handed reach and center-screen accuracy; **Don't** place primary CTAs in hard-to-reach top corners.
- **Do** enlarge interactive targets positioned near screen edges or corners (~12 mm vs ~7 mm in the center).

### Onboarding, Forms & Input Friction Reduction

- **Do** show product value before gating behind sign-up or permissions; **Don't** prompt for account creation, ratings, or OS permissions on the first launch screen.
- **Do** request OS permissions (notifications, location, camera) **only in context** when the user invokes the feature that needs them, explaining why before triggering the system prompt.
- **Do** minimize form fields and replace typing with taps wherever possible (date pickers, suggestion lists, camera/QR scans).
- **Do** set the exact `keyboardType` / `inputMode` (email keyboard with `@`/`.`, numeric pad for PINs/phones) and `autoComplete` / `textContentType` autofill hints on every input field.
- **Do** support passwordless/low-friction auth (OTP, passkeys, or password-manager autofill) and keep mobile web input font sizes **≥16 px** to prevent iOS Safari auto-zoom; **Don't** block autofill or require manual password re-entry when avoidable.
- **Do** persist half-finished form state across interruptions (app backgrounding, calls, navigation); **Don't** discard user input on transient interruptions.

### Gestures, Micro-Interactions & System Feedback States

- **Do** provide immediate visual feedback (pressed/active state + loading/disabled state) on **every** interactive control to prevent rage taps.
- **Do** ensure anything styled to look tappable (icons, cards, badges, labels) is interactive, and remove or restyle non-interactive lookalikes; **Don't** leave static elements looking like buttons.
- **Do** support expected touch interactions cleanly and use standard platform gestures without conflicting custom swipes.
- **Do** write actionable, accurate error messages stating **what happened** and **what to do next**; **Don't** display vague errors, misleading unavailability notices, or false rejection states.
- **Do** implement explicit **loading, empty, and offline/syncing states**: keep already-loaded content visible on weak/lost connections, queue outbound mutations until connectivity returns, and show clear status (`Saved`, `Syncing`, `Offline`).

### Visual Clarity, Content Prioritization & Mobile Accessibility

- **Do** enforce WCAG **4.5:1 minimum contrast** for normal text in both **light and dark modes**, and verify legibility beneath floating/translucent bars (e.g., iOS Liquid Glass or scrolled headers).
- **Do** support **200% dynamic text scaling** without clipping, overlapping, or truncating controls; **Don't** hardcode fixed heights on text containers or disable pinch-to-zoom (`user-scalable=no`) on mobile web.
- **Do** provide descriptive `accessibilityLabel` / `aria-label` attributes on every interactive control and icon-only button; **Don't** ship unlabeled icon controls.
- **Do** test modified screens with the largest system font size and a screen reader before completing UI work.

### Cross-Screen Consistency & Perceived Performance

- **Do** keep structural IA consistent across iOS and Android while using native platform conventions for navigation, back handling, and safe-area/edge-to-edge insets (Android 16+ edge-to-edge and adaptive orientation on large/foldable screens).
- **Do** treat startup and render speed as hard UI constraints: target **Android cold start <5 s**, **iOS first frame ≤400 ms**, and **mobile web LCP ≤2.5 s, INP ≤200 ms, CLS ≤0.1**.
- **Do** keep bundle/page weights lean, avoid main-thread UI freezes, and verify responsiveness on mid-range devices rather than only flagship hardware or desktop simulators.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

When the user types `/graphify`, use the installed graphify skill or instructions before doing anything else.

Rules:

- When graphify-out/graph.json exists, run `graphify query "<question>"` before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. Read raw files only for lines the graph or an earlier read already located. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- Dirty graphify-out/ files are expected after hooks or incremental updates; dirty graph files are not a reason to skip graphify. Only skip graphify if the task is about stale or incorrect graph output, or the user explicitly says not to use it.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.

<!-- lean-ctx -->

## lean-ctx

lean-ctx is active — the MCP tools replace native equivalents.
Full rules: LEAN-CTX.md (open on demand — do not auto-load).

<!-- /lean-ctx -->

## Local Mobile Testing (Android + `agent-device`)

- Run `agent-device` commands (`boot`, `open`, `snapshot -i`, `close`) in a **single `BypassSandbox: true` command** on Windows; separate command calls tear down the `agent-device` daemon and emulator on exit.
- Boot Android headless with `agent-device boot --platform android --headless` and verify `adb devices` shows `device`.
- If Expo Go is missing or outdated, fetch the latest SDK APK from `https://api.expo.dev/v2/versions` (`sdkVersions.<latest>.androidClientUrl`) and install via `adb install -r -d`.
- Open Expo Go by package name (`agent-device open host.exp.exponent --platform android`) or launch a running dev/tunnel URL via `adb shell am start -a android.intent.action.VIEW -d "<exp|exps>://..."`.
- Verify UI changes using `agent-device snapshot -i` (`@e*` element refs) and take screenshots (`agent-device screenshot`) for verification of agent work or debugging/testing sessions, then run `agent-device close`.
- Never run `--eas` or cloud simulator commands (Expo Free Plan — keep all emulation, bundling, and builds strictly local).
