---
name: mobile-ux-audit
description: Mobile UX guidelines and audit checklist for MyCCS. Use before finishing any task that creates or modifies mobile screens, UI components, or user flows.
---

# Mobile UX Guidelines & Principles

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

