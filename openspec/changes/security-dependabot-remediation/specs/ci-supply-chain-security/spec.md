## ADDED Requirements

### Requirement: Pre-merge CI jobs never receive privileged release or staging secrets
The CI/CD workflow (`CI/CD Spec §3–5`) SHALL withhold `EXPO_TOKEN` and `NEWMAN_ENV_FILE` from `pull_request` jobs, scoping `EXPO_TOKEN` strictly to post-merge `push` EAS builds and running `pull_request` Newman checks exclusively in secret-free synthetic contract-smoke mode.

#### Scenario: Pull request CI executes without EXPO_TOKEN or NEWMAN_ENV_FILE
- **WHEN** a `pull_request` workflow run triggers `jira-check`, `codeql`, `snyk`, `jest`, `newman`, or `playwright`
- **THEN** none of those jobs receive `EXPO_TOKEN` or `NEWMAN_ENV_FILE`, and the `newman` job validates collection contracts in `synthetic-contract-smoke` mode

#### Scenario: Post-merge push jobs receive their required scoped secrets
- **WHEN** code merges to `develop` or `main` on a `push` event
- **THEN** `newman` runs with `NEWMAN_ENV_FILE` against staging and `build` receives `EXPO_TOKEN` for EAS builds

### Requirement: Least-privilege token permissions and immutable CI supply-chain pinning
The CI/CD workflow SHALL declare read-only default `GITHUB_TOKEN` permissions at workflow root, pin third-party security actions executing with secrets to immutable commit SHAs, lockfile-pin `wrangler` in `devDependencies`, and install `newman` with exact immutable versions rather than floating tags.

#### Scenario: Workflow uses pinned Snyk action and pinned CLIs
- **WHEN** the CI/CD pipeline runs `snyk`, `newman`, or `deploy`
- **THEN** `snyk/actions/node` and `expo/expo-github-action` reference 40-character commit SHAs, `wrangler` runs from a lockfile-pinned version via `npx --no-install`, and `newman` installs exact pinned versions without introducing unfixable HIGH vulnerabilities into root Snyk SCA

### Requirement: Open Dependabot security advisories are resolved
The project SHALL remediate open npm Dependabot alerts (`terser` CVE-2026-140012, `minimatch` CVE-2026-141514, and `glob` CVE-2026-137196) in the root dependency graph and validate passing non-major Dependabot PRs through `coderabbit-pr-gate`.

#### Scenario: Security advisories closed with passing lockfile and tests
- **WHEN** Dependabot security updates for `terser`, `minimatch`, and `glob` are applied
- **THEN** zero open Dependabot alerts remain for runtime or dev dependencies in `package-lock.json` and Jest unit tests plus `security-release-audit.mjs` pass
