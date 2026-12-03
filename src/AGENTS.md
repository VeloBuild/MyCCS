# Mobile App Source Agent Instructions (`src/`)

## Purpose

Contains the Expo React Native mobile app source (`components/`, `hooks/`, `lib/`, `screens/`, `services/`, `theme/`).

## Mandatory UI/UX Skills Rule

Whenever the user asks or assigns a task to modify, edit, design, or review the UI/UX of the Mobile App (screens, components, themes, layouts, navigation, animations, or visual styling), you **MUST** read and apply all of the following skills before making changes:

1. `impeccable` (`C:\Users\Admin\.gemini\skills\impeccable\SKILL.md`)
2. `ui-ux-pro-max` (`.agents/skills/ui-ux-pro-max/SKILL.md`)
3. `frontend-design` (`.agents/skills/frontend-design/SKILL.md`)
4. `mobile-app-ui-design` (`.agents/skills/mobile-app-ui-design/SKILL.md`)

## Mandatory Rules

1. **Strict TypeScript:** Keep `strict: true` and avoid untyped `any` across components, hooks, and service boundaries.
2. **Monorepo Boundaries:** Never import from `web-admin/`; share cross-app types and Zod schemas via `shared/`.
3. **Security & Privacy:** Never embed secrets or raw PII in QR payloads or push notification payloads (see [Repo Rules](../rules.md)).

## References

- [Root Agent Instructions](../AGENTS.md)
- [Repo Rules](../rules.md)
- [Software Architecture Baseline (`SCRUM-9`)](../docs/jira/Software_Architecture_Baseline.md)
- [MyCCS PRD](../docs/jira/PRD_MyCCS.md)
- [User Journeys](../docs/user-journey/MyCCS-Screens-User-Journeys.pdf)
- [Demo UI](../docs/user-journey/demo/index.html)
