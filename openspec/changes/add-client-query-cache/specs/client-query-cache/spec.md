# Spec Delta

## Purpose

Give the mobile app a device-side cached data layer: read responses are cached on-device, rendered instantly (stale-while-revalidate), refreshed in the background, persisted across cold starts, and wiped on sign-out so cached data never leaks across accounts on a shared device.

## ADDED Requirements

### Requirement: Cached reads render immediately

The app SHALL render a screen's read data from the on-device cache as soon as it is available, without blocking on the network, for all mobile read paths (department/org content, announcements, events and attendance views, certification keys, forms). (Serves FR-DEPT, FR-ORG, FR-EVT, FR-ATT, FR-CERT, FR-FORM.)

#### Scenario: Cold start on slow campus WiFi

- **WHEN** the app is launched with previously cached read data while the network is slow or unreachable
- **THEN** each screen renders its cached content immediately instead of an indefinite loading spinner, and the app does not wait for a network response to show content

### Requirement: Cache persists across app restarts

The app SHALL persist cached read data on-device so it survives a full app process restart, within a bounded retention window (default 24 hours). (Serves FR-DEPT, FR-EVT, FR-CERT, FR-FORM.)

#### Scenario: Kill and relaunch with no connectivity

- **WHEN** the user loads their certification keys or events, force-closes the app, and relaunches it with no connectivity
- **THEN** the previously loaded content is rendered from the persisted cache

#### Scenario: Retention window expiry

- **WHEN** the persisted cache has not been refreshed within the retention window
- **THEN** the app discards the stale persisted cache rather than rendering indefinitely old data

### Requirement: Stale-while-revalidate freshness

The app SHALL treat cached data as a rendering source and freshness as a background concern: when a screen mounts or regains focus with cache present and the cache entry is older than its freshness window, the app SHALL refetch in the background and converge the UI to the fresh data without blanking already-rendered content. (Serves FR-DEPT, FR-ORG, FR-EVT, FR-CERT, FR-FORM.)

#### Scenario: Background refresh converges UI

- **WHEN** a user opens the Keys screen with cached data older than the freshness window and the fetch succeeds
- **THEN** the screen transitions from cached to fresh data without replacing rendered content with a spinner

#### Scenario: Pull-to-refresh forces revalidation

- **WHEN** the user triggers an explicit refresh gesture
- **THEN** the app refetches regardless of the freshness window and keeps the current content visible until fresh data arrives

### Requirement: Refetch failure keeps cached content

The app SHALL keep already-rendered cached content visible when a background refetch fails, and SHALL surface a recoverable error or sync status instead of replacing content with an error screen or wiping data. (Serves FR-DEPT, FR-EVT, FR-ATT, FR-CERT, FR-FORM; per AGENTS.md offline/syncing-state rule.)

#### Scenario: Refetch fails on weak connection

- **WHEN** a background refetch fails while cached content is displayed
- **THEN** the cached content remains visible and the app shows an actionable error or retry affordance without navigating away or clearing the cache

### Requirement: Sign-out invalidates all cached user data

The app SHALL clear all cached read data and the persisted cache when the user signs out, and on any account switch, before another profile renders. This is a shared-device privacy requirement: no cached keys, events, attendance, forms, or profile data from one account may be visible to a different account on the same device. (Serves FR-AUTH, FR-CERT; RA 10173 data-minimization posture.)

#### Scenario: Shared device account switch

- **WHEN** user A signs out and user B signs in on the same device
- **THEN** no screen renders data that user A had cached; the first fetch for user B loads fresh data

#### Scenario: Sign-out while offline

- **WHEN** the user signs out while offline
- **THEN** the persisted cache is still removed so user A's data is not on disk for the next user

### Requirement: Single-flight concurrent fetches

The app SHALL coalesce concurrent triggers for the same cached read (remount, deep link, refresh gesture, focus change) into a single in-flight network fetch per query while one is already running, and SHALL apply only the latest result so an earlier slow response never overwrites a newer one. (Serves FR-EVT, FR-CERT; eliminates the BUG-019/BUG-022/BUG-028 request-race class.)

#### Scenario: Two rapid refresh triggers

- **WHEN** the user taps refresh twice in quick succession or a deep link lands while a mount refetch is in flight
- **THEN** only one network request runs for that read, and the UI ends on the most recent data with no flicker or stale overwrite
