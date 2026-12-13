import { classifyCheckInStatus } from '../../shared/attendance-engine';
import { EventCreateInputSchema } from '../../shared/events';
import {
  applyEventTimeOfDay,
  defaultEventWindow,
  parseManilaWallClock,
  shiftEndWithStart,
  toManilaIso,
} from '../../src/utils/eventTime';

const ORG_ID = '11111111-1111-4111-8111-111111111111';

describe('event time helpers (Asia/Manila)', () => {
  it('round-trips PHT wall clock to UTC ISO', () => {
    const iso = toManilaIso({ year: 2026, month: 11, day: 13, hours: 0, minutes: 45 });
    expect(iso).toBe('2026-12-12T16:45:00.000Z');
    expect(parseManilaWallClock(iso)).toEqual({
      year: 2026,
      month: 11,
      day: 13,
      hours: 0,
      minutes: 45,
    });
  });

  it('defaults new events to the next hour from now, not a hardcoded date', () => {
    const now = Date.parse('2026-12-12T16:20:00.000Z'); // 00:20 PHT Dec 13
    const window = defaultEventWindow(now);
    expect(window.startsAt).toBe('2026-12-12T17:00:00.000Z');
    expect(window.endsAt).toBe('2026-12-12T20:00:00.000Z');
    expect(parseManilaWallClock(window.startsAt)?.day).toBe(13);
  });

  it('rolls an end time at/before the start into the next day (23:45 -> 00:00)', () => {
    const startsAt = toManilaIso({ year: 2026, month: 11, day: 13, hours: 23, minutes: 45 });
    const endsAt = toManilaIso({ year: 2026, month: 11, day: 13, hours: 23, minutes: 55 });
    const next = applyEventTimeOfDay('ends', 0, startsAt, endsAt);
    expect(next?.endsAt).toBe(
      toManilaIso({ year: 2026, month: 11, day: 14, hours: 0, minutes: 0 })
    );
    const parsed = EventCreateInputSchema.safeParse({
      organization_id: ORG_ID,
      title: 'Midnight event',
      description: '',
      flyer_url: null,
      modality: 'onsite',
      meeting_url: null,
      capacity: null,
      starts_at: next?.startsAt,
      ends_at: next?.endsAt,
      on_time_grace_mins: 15,
      late_window_mins: 30,
      cooldown_secs: 300,
      auto_checkout_mins: 120,
      status: 'published',
    });
    expect(parsed.success).toBe(true);
  });

  it('keeps a same-day end time when it is after the start', () => {
    const startsAt = toManilaIso({ year: 2026, month: 11, day: 13, hours: 9, minutes: 0 });
    const endsAt = toManilaIso({ year: 2026, month: 11, day: 13, hours: 12, minutes: 0 });
    const next = applyEventTimeOfDay('ends', 10 * 60 + 30, startsAt, endsAt);
    expect(next?.endsAt).toBe(
      toManilaIso({ year: 2026, month: 11, day: 13, hours: 10, minutes: 30 })
    );
  });

  it('moving the start preserves the duration (end follows start)', () => {
    const startsAt = toManilaIso({ year: 2026, month: 11, day: 13, hours: 9, minutes: 0 });
    const endsAt = toManilaIso({ year: 2026, month: 11, day: 13, hours: 12, minutes: 0 });
    const next = applyEventTimeOfDay('starts', 23 * 60 + 45, startsAt, endsAt);
    expect(next?.startsAt).toBe(
      toManilaIso({ year: 2026, month: 11, day: 13, hours: 23, minutes: 45 })
    );
    expect(next?.endsAt).toBe(
      toManilaIso({ year: 2026, month: 11, day: 14, hours: 2, minutes: 45 })
    );
    expect(shiftEndWithStart(startsAt, startsAt, startsAt)).toBe(
      new Date(Date.parse(startsAt) + 3 * 3_600_000).toISOString()
    );
  });
});

describe('classifyCheckInStatus', () => {
  const rules = {
    startsAt: toManilaIso({ year: 2026, month: 11, day: 13, hours: 0, minutes: 45 }),
    onTimeGraceMins: 15,
    lateWindowMins: 30,
  };
  const at = (mins: number) =>
    new Date(Date.parse(rules.startsAt) + mins * 60_000).toISOString();

  it('classifies the reported scan (00:45 PHT on the event day) as present', () => {
    expect(classifyCheckInStatus(rules, '2026-12-12T16:45:02.900Z')).toBe('present');
  });

  it('present within grace, late within late window, absent after', () => {
    expect(classifyCheckInStatus(rules, at(-10))).toBe('present');
    expect(classifyCheckInStatus(rules, at(15))).toBe('present');
    expect(classifyCheckInStatus(rules, at(16))).toBe('late');
    expect(classifyCheckInStatus(rules, at(45))).toBe('late');
    expect(classifyCheckInStatus(rules, at(46))).toBe('absent');
  });

  it('handles events starting before midnight with scans after midnight', () => {
    const lateNight = {
      ...rules,
      startsAt: toManilaIso({ year: 2026, month: 11, day: 13, hours: 23, minutes: 45 }),
    };
    const ms = Date.parse(lateNight.startsAt);
    expect(classifyCheckInStatus(lateNight, new Date(ms + 10 * 60_000).toISOString())).toBe(
      'present'
    );
    expect(classifyCheckInStatus(lateNight, new Date(ms + 30 * 60_000).toISOString())).toBe(
      'late'
    );
  });

  it('reproduces the bug: event saved on stale default date makes on-time scan absent', () => {
    const staleRules = { ...rules, startsAt: '2026-12-09T16:45:00.000Z' };
    expect(classifyCheckInStatus(staleRules, '2026-12-12T16:45:02.900Z')).toBe('absent');
  });
});
