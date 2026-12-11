import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
  type AccessibilityActionEvent,
  type StyleProp,
  type ViewStyle,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_INTERACTION,
  CCS_CREST_SIZES,
} from '../theme/ccsCrest';
import { triggerHaptic } from '../utils/haptics';

/* ══ Rolling counter (MIT — bencho.dev/licence) ═══════════
   A number between a minus and a plus. Every digit is a strip
   of 0–9 behind a window, and changing the number rolls the
   strips to their new digits like an odometer.

   ── EACH COLUMN COUNTS, IT DOES NOT SHOW ───────────────
   A column's target is not its digit but the number of whole
   tens, hundreds… in the value: 1284 is 1284 for the ones
   column, 128 for the tens, 12 for the hundreds. So 9 → 10 is
   the ones column moving FORWARD one more step (9 → 0) and the
   tens moving forward one — never a strip running back down
   through eight digits to reach zero. The strip is 0–9 and a
   second 0, and where it sits is the count taken round ten.

   ── ONE SPRING PER COLUMN, AND THEY GO IN TURN ─────────
   A change reaches the ones first and each column to the left
   a little later — Stagger — so a carry reads as a carry,
   rippling up the number, rather than the whole row jumping.

   ── THREE WAYS TO CHANGE IT ────────────────────────────
   Press a button for one step; hold it and it repeats, faster
   and in bigger steps the longer you hold. Or take the number
   itself and drag it up or down, a step every few pixels; let
   go while it is moving and it keeps rolling and runs down. */

/* ── inlined from lab/spring ──────────────────────── */
/* The pair is chosen by DAMPING RATIO and then written back
   as stiffness and decay, because the ratio is the thing a
   person is actually setting and the two numbers on their own
   do not say what they add up to.

     zeta = -ln(d) / (2 * sqrt(k))

     0   → zeta ~0.85, heavy, arrives without a ring
     50  → zeta ~0.41, near where Humidity and Brightness sit
     100 → zeta ~0.20, lively, two visible rebounds */
const springOf = (tune: number) => ({
  /* stiffness: how hard it is pulled toward the target */
  k: 0.08 + (tune / 100) * 0.16,
  /* decay, per frame: how much of the velocity survives */
  d: 0.62 + (tune / 100) * 0.2,
});

const PLACES = 5;
const ABS_MAX = 10 ** PLACES - 1;
/* the window a digit is seen through, and the type in it */
const CELL = 40;
/* a step of drag, px */
const PX = 12;
/* the slab's inset round the buttons */
const PAD = 4;
const H = CELL + PAD * 2;
const STRIP_DIGITS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0] as const;

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));

type Col = {
  pos: number;
  vel: number;
  target: number;
  due: number[];
  next: number[];
};

export interface RollingCounterProps {
  value?: number;
  start?: number;
  min?: number;
  max?: number;
  step?: number;
  fastStep?: number;
  /* how lively a digit lands, 0..100 */
  bounce?: number;
  /* ms between one column moving and the next, 0..120 */
  stagger?: number;
  /* the slab's corner, px */
  corner?: number;
  label?: string;
  disabled?: boolean;
  onChange?: (value: number) => void;
  style?: StyleProp<ViewStyle>;
  testID?: string;
}

export function RollingCounter({
  value: controlledValue,
  start = 0,
  min = 0,
  max = ABS_MAX,
  step = 1,
  fastStep = 10,
  bounce = 45,
  stagger = 45,
  corner = 14,
  label = 'Count',
  disabled = false,
  onChange,
  style,
  testID,
}: RollingCounterProps) {
  const { colors, isDark, reduceMotion } = useAppPreferences();
  const upperBound = Math.min(max, ABS_MAX);
  const initialVal = clamp(
    controlledValue ?? start,
    min,
    upperBound
  );

  const [internalValue, setInternalValue] = useState(initialVal);
  const currentValue =
    controlledValue !== undefined
      ? clamp(controlledValue, min, upperBound)
      : internalValue;

  const valRef = useRef(currentValue);
  const colsRef = useRef<Col[]>(
    Array.from({ length: PLACES }, (_, p) => {
      const n = Math.floor(currentValue / 10 ** p);
      return { pos: n, vel: 0, target: n, due: [], next: [] };
    })
  );
  const stripY = useRef<Animated.Value[]>(
    Array.from({ length: PLACES }, (_, p) => {
      const m = Math.floor(currentValue / 10 ** p) % 10;
      return new Animated.Value(-m * CELL);
    })
  ).current;

  const rafRef = useRef(0);
  const knobsRef = useRef({
    bounce,
    stagger,
    min,
    upperBound,
    step,
    fastStep,
    reduceMotion,
    disabled,
    onChange,
  });
  knobsRef.current = {
    bounce,
    stagger,
    min,
    upperBound,
    step,
    fastStep,
    reduceMotion,
    disabled,
    onChange,
  };

  /* ── paint ─────────────────────────────────────────────── */
  const paint = useCallback(() => {
    colsRef.current.forEach((c, p) => {
      const m = ((c.pos % 10) + 10) % 10;
      stripY[p]?.setValue(-m * CELL);
    });
  }, [stripY]);

  const run = useCallback(() => {
    if (rafRef.current) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      const { k, d } = springOf(knobsRef.current.bounce);
      const now = Date.now();
      let busy = false;
      for (const c of colsRef.current) {
        /* targets that have waited their turn */
        while (c.due.length && c.due[0] <= now) {
          c.due.shift();
          c.target = c.next.shift()!;
        }
        if (c.due.length) busy = true;
        /* a column far from home jumps most of the way in whole
           turns first — it looks the same, and a flick does not
           leave the ones column spinning for a second */
        const gap = c.target - c.pos;
        if (Math.abs(gap) > 24) {
          c.pos += Math.round((gap - Math.sign(gap) * 24) / 10) * 10;
        }
        c.vel += (c.target - c.pos) * k * dt;
        c.vel *= Math.pow(d, dt);
        c.pos += c.vel * dt;
        if (Math.abs(c.target - c.pos) < 0.004 && Math.abs(c.vel) < 0.004) {
          c.pos = c.target;
          c.vel = 0;
        } else {
          busy = true;
        }
      }
      paint();
      rafRef.current = busy ? requestAnimationFrame(tick) : 0;
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [paint]);

  const syncColumnsTo = useCallback(
    (nextVal: number) => {
      const now = Date.now();
      const still = knobsRef.current.reduceMotion;
      colsRef.current.forEach((c, p) => {
        const to = Math.floor(nextVal / 10 ** p);
        if (still) {
          c.pos = c.target = to;
          c.vel = 0;
          c.due = [];
          c.next = [];
          return;
        }
        c.due.push(now + p * knobsRef.current.stagger);
        c.next.push(to);
      });
      if (still) {
        paint();
      } else {
        run();
      }
    },
    [paint, run]
  );

  // Sync external controlled value changes into the odometer strips.
  useEffect(() => {
    if (controlledValue === undefined) return;
    const clamped = clamp(controlledValue, min, upperBound);
    if (clamped !== valRef.current) {
      valRef.current = clamped;
      syncColumnsTo(clamped);
    }
  }, [controlledValue, min, syncColumnsTo, upperBound]);

  useEffect(() => {
    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, []);

  /* ── the one way the number changes ────────────────────── */
  const bump = useCallback(
    (delta: number) => {
      if (knobsRef.current.disabled) return;
      const nextVal = clamp(
        valRef.current + delta,
        knobsRef.current.min,
        knobsRef.current.upperBound
      );
      if (nextVal === valRef.current) return;
      valRef.current = nextVal;
      setInternalValue(nextVal);
      triggerHaptic('selection');
      knobsRef.current.onChange?.(nextVal);
      syncColumnsTo(nextVal);
    },
    [syncColumnsTo]
  );

  /* ── holding a button ──────────────────────────────────── */
  const holdRef = useRef<{ timer: ReturnType<typeof setTimeout> | null; since: number }>({
    timer: null,
    since: 0,
  });

  const releaseHold = useCallback(() => {
    if (holdRef.current.timer !== null) {
      clearTimeout(holdRef.current.timer);
      holdRef.current.timer = null;
    }
  }, []);

  useEffect(() => releaseHold, [releaseHold]);

  const startHold = useCallback(
    (dir: 1 | -1) => {
      if (knobsRef.current.disabled) return;
      releaseHold();
      holdRef.current.since = Date.now();
      const repeat = () => {
        const held = Date.now() - holdRef.current.since;
        /* ones (step), then tens (fastStep) after a second and a half */
        const amount = held > 1500 ? knobsRef.current.fastStep : knobsRef.current.step;
        bump(dir * amount);
        holdRef.current.timer = setTimeout(repeat, held > 900 ? 55 : 90);
      };
      holdRef.current.timer = setTimeout(repeat, 380);
    },
    [bump, releaseHold]
  );

  /* ── taking the number itself (vertical drag + coast) ──── */
  const dragRef = useRef<{ lastDy: number; acc: number; v: number; t: number }>({
    lastDy: 0,
    acc: 0,
    v: 0,
    t: 0,
  });
  const flingRef = useRef(0);

  useEffect(() => {
    return () => {
      if (flingRef.current) {
        cancelAnimationFrame(flingRef.current);
      }
    };
  }, []);

  const consumeSteps = useCallback(
    (acc: number) => {
      const n = acc > 0 ? Math.floor(acc / PX) : Math.ceil(acc / PX);
      if (n !== 0) {
        bump(n * knobsRef.current.step);
      }
      return acc - n * PX;
    },
    [bump]
  );

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => !knobsRef.current.disabled,
        onMoveShouldSetPanResponder: (_, g) =>
          !knobsRef.current.disabled && Math.abs(g.dy) > 4,
        onPanResponderGrant: () => {
          if (flingRef.current) {
            cancelAnimationFrame(flingRef.current);
            flingRef.current = 0;
          }
          dragRef.current = { lastDy: 0, acc: 0, v: 0, t: Date.now() };
        },
        onPanResponderMove: (_, g) => {
          const d = dragRef.current;
          const now = Date.now();
          /* up is more */
          const deltaY = -(g.dy - d.lastDy);
          d.lastDy = g.dy;
          const dt = Math.max(1, now - d.t);
          d.t = now;
          d.v = d.v * 0.6 + (deltaY / dt) * 0.4;
          d.acc = consumeSteps(d.acc + deltaY);
        },
        onPanResponderRelease: () => {
          const d = dragRef.current;
          if (knobsRef.current.reduceMotion) return;
          /* a hand that stopped before letting go threw nothing */
          let v = Date.now() - d.t > 90 ? 0 : d.v * 16.67;
          if (Math.abs(v) < 2) return;
          let acc = d.acc;
          const coast = () => {
            acc = consumeSteps(acc + v);
            v *= 0.94;
            if (Math.abs(v) > 0.4) {
              flingRef.current = requestAnimationFrame(coast);
            } else {
              flingRef.current = 0;
            }
          };
          flingRef.current = requestAnimationFrame(coast);
        },
        onPanResponderTerminate: () => {
          if (flingRef.current) {
            cancelAnimationFrame(flingRef.current);
            flingRef.current = 0;
          }
        },
      }),
    [consumeSteps]
  );

  const handleAccessibilityAction = useCallback(
    (event: AccessibilityActionEvent) => {
      if (event.nativeEvent.actionName === 'increment') {
        bump(step);
      } else if (event.nativeEvent.actionName === 'decrement') {
        bump(-step);
      }
    },
    [bump, step]
  );

  const shown = Math.max(1, String(currentValue).length);
  const r = clamp(corner, 0, H / 2);
  const inner = Math.max(0, r - PAD);
  const atMin = currentValue <= min;
  const atMax = currentValue >= upperBound;
  const keyBg = isDark ? 'rgba(255, 255, 255, 0.08)' : colors.slateWell;
  const keyBgPressed = isDark ? 'rgba(255, 255, 255, 0.16)' : colors.studioBlue;

  return (
    <View
      style={[
        styles.slab,
        {
          borderRadius: r,
          backgroundColor: colors.inputBg,
          borderColor: colors.crestRuleStrong,
        },
        disabled && styles.disabled,
        style,
      ]}
      testID={testID}
    >
      <Pressable
        style={({ pressed }) => [
          styles.key,
          {
            borderRadius: inner,
            backgroundColor: pressed ? keyBgPressed : keyBg,
          },
          atMin && styles.keyDisabled,
        ]}
        disabled={disabled || atMin}
        onPress={() => bump(-step)}
        onPressIn={() => startHold(-1)}
        onPressOut={releaseHold}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={`Decrease ${label}`}
        accessibilityHint={`Decreases ${label} by ${step}. Hold to repeat.`}
        testID={testID ? `${testID}-minus` : undefined}
      >
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
          <Path
            d="M5 12h14"
            stroke={colors.inkPrimary}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </Svg>
      </Pressable>

      <View
        style={styles.numWrap}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel={label}
        accessibilityValue={{ min, max: upperBound, now: currentValue }}
        accessibilityHint="Swipe up or down to adjust value"
        accessibilityActions={[
          { name: 'increment', label: `Increase ${label}` },
          { name: 'decrement', label: `Decrease ${label}` },
        ]}
        onAccessibilityAction={handleAccessibilityAction}
        testID={testID ? `${testID}-value` : undefined}
        {...panResponder.panHandlers}
      >
        {Array.from({ length: PLACES }, (_, i) => {
          const p = PLACES - 1 - i;
          if (p >= shown) return null;
          return (
            <View key={p} style={styles.pair}>
              <View style={styles.col}>
                <Animated.View
                  style={[
                    styles.strip,
                    { transform: [{ translateY: stripY[p] }] },
                  ]}
                >
                  {STRIP_DIGITS.map((d, j) => (
                    <Text
                      key={j}
                      style={[styles.digit, { color: colors.inkPrimary }]}
                      allowFontScaling={false}
                    >
                      {d}
                    </Text>
                  ))}
                </Animated.View>
              </View>
              {p === 3 && shown > 3 ? (
                <Text
                  style={[styles.sep, { color: colors.inkPrimary }]}
                  allowFontScaling={false}
                >
                  ,
                </Text>
              ) : null}
            </View>
          );
        })}
      </View>

      <Pressable
        style={({ pressed }) => [
          styles.key,
          {
            borderRadius: inner,
            backgroundColor: pressed ? keyBgPressed : keyBg,
          },
          atMax && styles.keyDisabled,
        ]}
        disabled={disabled || atMax}
        onPress={() => bump(step)}
        onPressIn={() => startHold(1)}
        onPressOut={releaseHold}
        hitSlop={4}
        accessibilityRole="button"
        accessibilityLabel={`Increase ${label}`}
        accessibilityHint={`Increases ${label} by ${step}. Hold to repeat.`}
        testID={testID ? `${testID}-plus` : undefined}
      >
        <Svg width={16} height={16} viewBox="0 0 24 24" fill="none">
          <Path
            d="M12 5v14M5 12h14"
            stroke={colors.inkPrimary}
            strokeWidth={2.2}
            strokeLinecap="round"
          />
        </Svg>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  slab: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: PAD,
    borderWidth: 0,
    borderCurve: 'continuous',
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  disabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  key: {
    width: 38,
    height: CELL,
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
    borderCurve: 'continuous',
  },
  keyDisabled: {
    opacity: 0.35,
  },
  numWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: CELL,
    paddingHorizontal: 4,
  },
  pair: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  col: {
    height: CELL,
    width: 13,
    overflow: 'hidden',
    alignItems: 'center',
  },
  strip: {
    alignItems: 'center',
  },
  digit: {
    height: CELL,
    lineHeight: CELL,
    fontSize: 19,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  sep: {
    height: CELL,
    lineHeight: CELL,
    fontSize: 18,
    fontWeight: '600',
  },
});
