/**
 * Asia/Manila (PHT, fixed UTC+08:00, no DST) wall-clock helpers for the
 * event create/edit form. All values are persisted as full UTC ISO
 * timestamps so server/Zod `ends_at > starts_at` checks stay authoritative.
 */
export const MANILA_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;
export const DEFAULT_EVENT_DURATION_MS = 3 * HOUR_MS;

export interface ManilaWallClock {
  year: number;
  month: number;
  day: number;
  hours: number;
  minutes: number;
}

export function parseManilaWallClock(iso: string): ManilaWallClock | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) {
    return null;
  }
  const shifted = new Date(ms + MANILA_OFFSET_MS);
  return {
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth(),
    day: shifted.getUTCDate(),
    hours: shifted.getUTCHours(),
    minutes: shifted.getUTCMinutes(),
  };
}

export function toManilaIso(wall: ManilaWallClock): string {
  return new Date(
    Date.UTC(wall.year, wall.month, wall.day, wall.hours, wall.minutes) -
      MANILA_OFFSET_MS
  ).toISOString();
}

/**
 * Default create-form window: starts at the next whole hour (PHT) after
 * `nowMs` and lasts three hours. Replaces a hardcoded calendar date that
 * silently saved events on the wrong day when only times were edited.
 */
export function defaultEventWindow(nowMs: number): {
  startsAt: string;
  endsAt: string;
} {
  const startMs = Math.floor(nowMs / HOUR_MS) * HOUR_MS + HOUR_MS;
  return {
    startsAt: new Date(startMs).toISOString(),
    endsAt: new Date(startMs + DEFAULT_EVENT_DURATION_MS).toISOString(),
  };
}

/**
 * Applies a picked PHT time-of-day (minutes since midnight) to the event.
 *
 * - `starts`: keeps the start date, and shifts the end to preserve the
 *   current duration (falls back to the default duration if invalid).
 * - `ends`: keeps the end's PHT date; if the resulting time is not after the
 *   start, it rolls forward one day at a time (e.g. 23:45 → 00:00 next day).
 */
export function applyEventTimeOfDay(
  field: 'starts' | 'ends',
  totalMinutes: number,
  startsAt: string,
  endsAt: string
): { startsAt: string; endsAt: string } | null {
  const startWall = parseManilaWallClock(startsAt);
  if (!startWall) {
    return null;
  }
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hours = Math.floor(normalized / 60);
  const minutes = normalized % 60;

  if (field === 'starts') {
    const nextStart = toManilaIso({ ...startWall, hours, minutes });
    return { startsAt: nextStart, endsAt: shiftEndWithStart(startsAt, endsAt, nextStart) };
  }

  const endWall = parseManilaWallClock(endsAt) ?? startWall;
  const startMs = Date.parse(startsAt);
  let endMs = Date.parse(toManilaIso({ ...endWall, hours, minutes }));
  if (endMs <= startMs) {
    // Re-anchor on the start date, then roll to the next day if needed.
    endMs = Date.parse(toManilaIso({ ...startWall, hours, minutes }));
    if (endMs <= startMs) {
      endMs += DAY_MS;
    }
  }
  return { startsAt, endsAt: new Date(endMs).toISOString() };
}

/** Keeps the previous duration when the start moves. */
export function shiftEndWithStart(
  prevStartsAt: string,
  prevEndsAt: string,
  nextStartsAt: string
): string {
  const prevDuration = Date.parse(prevEndsAt) - Date.parse(prevStartsAt);
  const duration =
    Number.isFinite(prevDuration) && prevDuration > 0
      ? prevDuration
      : DEFAULT_EVENT_DURATION_MS;
  return new Date(Date.parse(nextStartsAt) + duration).toISOString();
}
