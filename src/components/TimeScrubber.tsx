import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Animated,
  Easing,
  Modal,
  PanResponder,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  type CcsCrestPalette,
  useAppPreferences,
} from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_MOTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';
import { AnimatedPressable } from './MotionPrimitives';

/* ══ Time scrubber (MIT — bencho.dev/licence) ═══════════════
   A time over a ruler. Drag the ruler under the centre mark and
   the time runs with it; fling it and it coasts, then settles on
   the nearest step.

   ── ONE SPRING FOR THE THROW AND THE SNAP ───────────────
   On release the landing is decided at once: where the ruler
   would coast to at the speed it was let go, rounded to the
   nearest step. Then one spring carries it there, starting with
   the hand's own velocity — so a flick coasts and a slow
   release just settles, and there is no seam between "gliding"
   and "snapping" because they are the same motion.

   ── A DIAL SEEN FROM THE FRONT ──────────────────────────
   Ticks at the centre stand tall and dark and fall away toward
   the edges, in height and in ink, which is what makes a flat
   strip read as the face of a wheel. Only the ticks near the
   window are drawn at all, so a day of them costs thirty. */

const W = 300;
/* px per minute along the ruler */
const PX = 2;
const HALF = (W - 36) / 2;
const DAY = 1440;
const DIGIT_CELL_HEIGHT = 44;
const DIGIT_ROLL_EASING = Easing.bezier(0.24, 1.34, 0.38, 1);

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const wrap = (m: number) => ((m % DAY) + DAY) % DAY;

function formatTimeLabel(m: number, h24: boolean) {
  const t = wrap(Math.round(m));
  const h = Math.floor(t / 60);
  const mm = String(t % 60).padStart(2, '0');
  if (h24) {
    return { time: `${String(h).padStart(2, '0')}:${mm}`, mer: '' };
  }
  return { time: `${h % 12 || 12}:${mm}`, mer: h < 12 ? 'AM' : 'PM' };
}

/* ── a digit that rolls through a tall cell window ──────── */
function RollingDigit({
  digit,
  color,
  reduceMotion,
}: {
  digit: string;
  color: string;
  reduceMotion: boolean;
}) {
  const numeric = Number(digit) || 0;
  const translateY = useRef(
    new Animated.Value(-numeric * DIGIT_CELL_HEIGHT)
  ).current;

  useEffect(() => {
    const target = -numeric * DIGIT_CELL_HEIGHT;
    if (reduceMotion) {
      translateY.setValue(target);
      return;
    }
    Animated.timing(translateY, {
      toValue: target,
      duration: 220,
      easing: DIGIT_ROLL_EASING,
      useNativeDriver: true,
    }).start();
  }, [numeric, reduceMotion, translateY]);

  return (
    <View style={digitStyles.col}>
      <Animated.View style={{ transform: [{ translateY }] }}>
        {'0123456789'.split('').map((n) => (
          <Text
            key={n}
            style={[digitStyles.char, { color }]}
            allowFontScaling={false}
          >
            {n}
          </Text>
        ))}
      </Animated.View>
    </View>
  );
}

const digitStyles = StyleSheet.create({
  col: {
    height: DIGIT_CELL_HEIGHT,
    overflow: 'hidden',
    alignItems: 'center',
  },
  char: {
    height: DIGIT_CELL_HEIGHT,
    lineHeight: DIGIT_CELL_HEIGHT,
    fontSize: 32,
    fontWeight: '600',
    letterSpacing: -0.6,
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
});

export interface TimeScrubberProps {
  /* what it settles on, minutes */
  step?: number;
  /* how far a fling carries, 0..100 */
  momentum?: number;
  format?: '12h' | '24h';
  corner?: number;
  /* initial minutes from midnight (0..1439) */
  start?: number;
  onChange?: (minutes: number) => void;
  testID?: string;
}

export function TimeScrubber({
  step = 15,
  momentum = 50,
  format = '12h',
  corner = 20,
  start = 570,
  onChange,
  testID = 'time-scrubber',
}: TimeScrubberProps) {
  const { colors, isDark, reduceMotion } = useAppPreferences();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [pos, setPos] = useState(start);
  const p = useRef({ x: start, v: 0, to: start });
  const raf = useRef<number>(0);
  const knobs = useRef({ step: Math.max(1, step), momentum, reduceMotion });
  knobs.current = { step: Math.max(1, step), momentum, reduceMotion };
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;

  const set = (x: number) => {
    p.current.x = x;
    setPos(x);
  };

  const run = () => {
    if (raf.current) return;
    let prev = 0;
    const tick = (t: number) => {
      const dt = prev ? clamp((t - prev) / 16.67, 0, 2.5) : 1;
      prev = t;
      const c = p.current;
      /* near-critical: glides in and lands with a hint of give,
         no swing back and no slow creep at the end */
      c.v += ((c.to - c.x) * 0.022 - c.v * 0.26) * dt;
      const x = c.x + c.v * dt;
      if (Math.abs(c.to - x) < 0.01 && Math.abs(c.v) < 0.01) {
        c.v = 0;
        set(c.to);
        onChangeRef.current?.(wrap(Math.round(c.to)));
        raf.current = 0;
        return;
      }
      set(x);
      raf.current = requestAnimationFrame(tick);
    };
    raf.current = requestAnimationFrame(tick);
  };

  useEffect(
    () => () => {
      if (raf.current) {
        cancelAnimationFrame(raf.current);
        raf.current = 0;
      }
    },
    []
  );

  /* go to a time, by the spring */
  const goTo = (to: number, v = p.current.v) => {
    p.current.to = to;
    p.current.v = v;
    if (knobs.current.reduceMotion) {
      p.current.v = 0;
      set(to);
      onChangeRef.current?.(wrap(Math.round(to)));
      return;
    }
    run();
  };

  const dragRef = useRef<{ lastDx: number; t: number; v: number } | null>(null);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => true,
        onMoveShouldSetPanResponder: (_, gs) =>
          Math.abs(gs.dx) > Math.abs(gs.dy) && Math.abs(gs.dx) > 2,
        onPanResponderGrant: () => {
          if (raf.current) {
            cancelAnimationFrame(raf.current);
            raf.current = 0;
          }
          dragRef.current = { lastDx: 0, t: Date.now(), v: 0 };
          p.current.v = 0;
        },
        onPanResponderMove: (_, gs) => {
          const g = dragRef.current;
          if (!g) return;
          const now = Date.now();
          /* left is later: the ruler moves under a fixed mark */
          const dm = -(gs.dx - g.lastDx) / PX;
          const dt = Math.max(1, now - g.t) / 16.67;
          g.v = g.v * 0.5 + (dm / dt) * 0.5;
          g.lastDx = gs.dx;
          g.t = now;
          const next = p.current.x + dm;
          set(next);
          onChangeRef.current?.(wrap(Math.round(next)));
        },
        onPanResponderRelease: () => {
          const g = dragRef.current;
          dragRef.current = null;
          if (!g) return;
          /* a hand that stopped before letting go threw nothing */
          /* capped, so a flick spins it hours, never days */
          const v = Date.now() - g.t > 80 ? 0 : clamp(g.v, -14, 14);
          const s = knobs.current.step;
          const carry = 6 + (clamp(knobs.current.momentum, 0, 100) / 100) * 30;
          const land = Math.round((p.current.x + v * carry) / s) * s;
          /* the landing already includes the throw, so the spring starts
             with only part of the hand's speed — the whole of it on top
             would carry it well past the step and swing back */
          goTo(land, v * 0.6);
        },
        onPanResponderTerminate: () => {
          dragRef.current = null;
          const s = knobs.current.step;
          goTo(Math.round(p.current.x / s) * s, 0);
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  /* ── the ticks in the window ───────────────────────────── */
  const ticks: {
    m: number;
    x: number;
    f: number;
    kind: 'hour' | 'quarter' | 'five';
  }[] = [];
  const span = HALF / PX + 10;
  for (let m = Math.ceil((pos - span) / 5) * 5; m <= pos + span; m += 5) {
    const x = (m - pos) * PX;
    const f = clamp(1 - Math.pow(Math.abs(x) / HALF, 2), 0, 1);
    const w = wrap(m);
    ticks.push({
      m,
      x,
      f,
      kind: w % 60 === 0 ? 'hour' : w % 15 === 0 ? 'quarter' : 'five',
    });
  }

  const h24 = format === '24h';
  const { time, mer } = formatTimeLabel(pos, h24);
  const s = Math.max(1, step);

  const nudgeStep = (deltaSteps: number) => {
    const target = Math.round(p.current.to / s) * s + deltaSteps * s;
    goTo(target, 0);
  };

  return (
    <View
      style={[styles.card, { borderRadius: Math.max(0, corner) }]}
      testID={testID}
    >
      <View
        style={styles.readRow}
        accessibilityLiveRegion="polite"
        accessibilityLabel={`${time}${mer ? ` ${mer}` : ''}`}
      >
        <AnimatedPressable
          style={({ pressed }) => [
            styles.stepButton,
            pressed && styles.pressed,
          ]}
          onPress={() => nudgeStep(-1)}
          accessibilityRole="button"
          accessibilityLabel={`Decrease time by ${s} minutes`}
          testID={`${testID}-decrement`}
        >
          <Text style={styles.stepButtonText}>−</Text>
        </AnimatedPressable>

        <View style={styles.timeReadout} testID={`${testID}-readout`}>
          <View style={styles.digitsRow}>
            {time.split('').map((c, i) =>
              c === ':' ? (
                <Text
                  key={`c${i}`}
                  style={styles.colon}
                  allowFontScaling={false}
                >
                  :
                </Text>
              ) : (
                <RollingDigit
                  key={`d-${time.length - i}`}
                  digit={c}
                  color={colors.inkPrimary}
                  reduceMotion={reduceMotion}
                />
              )
            )}
          </View>
          {mer ? <Text style={styles.merText}>{mer}</Text> : null}
        </View>

        <AnimatedPressable
          style={({ pressed }) => [
            styles.stepButton,
            pressed && styles.pressed,
          ]}
          onPress={() => nudgeStep(1)}
          accessibilityRole="button"
          accessibilityLabel={`Increase time by ${s} minutes`}
          testID={`${testID}-increment`}
        >
          <Text style={styles.stepButtonText}>+</Text>
        </AnimatedPressable>
      </View>

      <View
        style={styles.ruler}
        accessible
        accessibilityRole="adjustable"
        accessibilityLabel="Time ruler"
        accessibilityValue={{
          min: 0,
          max: DAY - 1,
          now: wrap(Math.round(pos)),
          text: `${time}${mer ? ` ${mer}` : ''}`,
        }}
        testID={`${testID}-ruler`}
        {...panResponder.panHandlers}
      >
        <View style={styles.track} pointerEvents="none">
          {ticks.map((t) => {
            const baseHeight =
              t.kind === 'hour' ? 25 : t.kind === 'quarter' ? 17 : 10;
            return (
              <View
                key={t.m}
                style={[
                  styles.tick,
                  {
                    height: baseHeight,
                    opacity: 0.18 + 0.82 * t.f,
                    transform: [
                      { translateX: t.x },
                      { scaleY: 0.55 + 0.45 * t.f },
                    ],
                  },
                ]}
              />
            );
          })}
          {ticks
            .filter((t) => t.kind === 'hour')
            .map((t) => {
              const h = Math.floor(wrap(t.m) / 60);
              return (
                <Text
                  key={`l${t.m}`}
                  style={[
                    styles.hourLabel,
                    {
                      opacity: 0.15 + 0.85 * t.f,
                      transform: [{ translateX: t.x - 22 }],
                    },
                  ]}
                  allowFontScaling={false}
                >
                  {h24
                    ? String(h).padStart(2, '0')
                    : `${h % 12 || 12} ${h < 12 ? 'AM' : 'PM'}`}
                </Text>
              );
            })}
        </View>
        <View style={styles.centerMark} pointerEvents="none" />
      </View>
    </View>
  );
}

export interface TimeScrubberSheetProps {
  visible: boolean;
  title: string;
  subtitle?: string;
  initialMinutes: number;
  step?: number;
  format?: '12h' | '24h';
  onConfirm: (minutes: number) => void;
  onDismiss: () => void;
  testID?: string;
}

const SHEET_TRAVEL_Y = 320;
const SHEET_DISMISS_DRAG_Y = 88;
const SHEET_DISMISS_VELOCITY_Y = 0.65;

/**
 * iPhone Human Interface Guidelines-inspired bottom Sheet hosting TimeScrubber.
 * Full-width top drag handle supports interactive swipe-to-dismiss with iOS
 * rubber-band upward resistance and transitions-polish open/close asymmetry:
 * - Enter / snap-back: 250ms (--duration-fast) smooth-out
 * - Exit / drag-dismiss: 150ms (--duration-quick) smooth-out, zero delay
 * - Reduce Motion: instant mount/unmount with zero travel
 */
export function TimeScrubberSheet({
  visible,
  title,
  subtitle = 'Philippine Time',
  initialMinutes,
  step = 15,
  format = '12h',
  onConfirm,
  onDismiss,
  testID = 'time-scrubber-sheet',
}: TimeScrubberSheetProps) {
  const { colors, isDark, reduceMotion } = useAppPreferences();
  const styles = useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const [mounted, setMounted] = useState(visible);
  const [draftMinutes, setDraftMinutes] = useState(initialMinutes);
  const slideY = useRef(
    new Animated.Value(visible || reduceMotion ? 0 : SHEET_TRAVEL_Y)
  ).current;
  const backdropOpacity = useRef(new Animated.Value(visible ? 1 : 0)).current;
  const sheetScale = useRef(
    new Animated.Value(visible || reduceMotion ? 1 : CCS_CREST_MOTION.scale.tiny)
  ).current;
  const animRef = useRef<Animated.CompositeAnimation | null>(null);
  const dismissingFromDragRef = useRef(false);
  const onDismissRef = useRef(onDismiss);
  onDismissRef.current = onDismiss;
  const reduceMotionRef = useRef(reduceMotion);
  reduceMotionRef.current = reduceMotion;

  const animateToRest = () => {
    animRef.current?.stop();
    if (reduceMotionRef.current) {
      slideY.setValue(0);
      backdropOpacity.setValue(1);
      sheetScale.setValue(1);
      return;
    }
    const snapAnim = Animated.parallel([
      Animated.timing(slideY, {
        toValue: 0,
        duration: CCS_CREST_MOTION.duration.fast,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 1,
        duration: CCS_CREST_MOTION.duration.fast,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
      Animated.timing(sheetScale, {
        toValue: 1,
        duration: CCS_CREST_MOTION.duration.fast,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
    ]);
    animRef.current = snapAnim;
    snapAnim.start();
  };

  const animateExitAndFinish = (notifyDismiss: boolean) => {
    animRef.current?.stop();
    if (reduceMotionRef.current) {
      slideY.setValue(SHEET_TRAVEL_Y);
      backdropOpacity.setValue(0);
      sheetScale.setValue(CCS_CREST_MOTION.scale.tiny);
      setMounted(false);
      if (notifyDismiss) {
        dismissingFromDragRef.current = true;
        onDismissRef.current();
      }
      return;
    }
    if (notifyDismiss) {
      dismissingFromDragRef.current = true;
    }
    const exitAnim = Animated.parallel([
      Animated.timing(slideY, {
        toValue: SHEET_TRAVEL_Y,
        duration: CCS_CREST_MOTION.duration.quick,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
      Animated.timing(backdropOpacity, {
        toValue: 0,
        duration: CCS_CREST_MOTION.duration.quick,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
      Animated.timing(sheetScale, {
        toValue: CCS_CREST_MOTION.scale.tiny,
        duration: CCS_CREST_MOTION.duration.quick,
        easing: CCS_CREST_MOTION.easing.smoothOut,
        useNativeDriver: true,
      }),
    ]);
    animRef.current = exitAnim;
    exitAnim.start(({ finished }) => {
      if (finished) {
        setMounted(false);
        if (notifyDismiss) {
          onDismissRef.current();
        }
      }
    });
  };

  const sheetPanResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gs) =>
          Math.abs(gs.dy) > 4 && Math.abs(gs.dy) > Math.abs(gs.dx) * 1.2,
        onPanResponderGrant: () => {
          animRef.current?.stop();
          animRef.current = null;
        },
        onPanResponderMove: (_, gs) => {
          if (gs.dy >= 0) {
            const clampedY = Math.min(SHEET_TRAVEL_Y, gs.dy);
            const progress = clamp(clampedY / SHEET_TRAVEL_Y, 0, 1);
            slideY.setValue(clampedY);
            backdropOpacity.setValue(1 - progress);
            sheetScale.setValue(
              1 - (1 - CCS_CREST_MOTION.scale.tiny) * progress
            );
          } else {
            /* iOS HIG rubber-band resistance on upward pull */
            const resisted = Math.max(-18, gs.dy * 0.14);
            slideY.setValue(resisted);
            backdropOpacity.setValue(1);
            sheetScale.setValue(1);
          }
        },
        onPanResponderRelease: (_, gs) => {
          if (
            gs.dy >= SHEET_DISMISS_DRAG_Y ||
            gs.vy >= SHEET_DISMISS_VELOCITY_Y
          ) {
            animateExitAndFinish(true);
            return;
          }
          animateToRest();
        },
        onPanResponderTerminate: () => {
          animateToRest();
        },
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  useEffect(() => {
    if (visible) {
      dismissingFromDragRef.current = false;
      setMounted(true);
      setDraftMinutes(initialMinutes);
      if (reduceMotion) {
        slideY.setValue(0);
        backdropOpacity.setValue(1);
        sheetScale.setValue(1);
        return;
      }
      slideY.setValue(SHEET_TRAVEL_Y);
      backdropOpacity.setValue(0);
      sheetScale.setValue(CCS_CREST_MOTION.scale.tiny);
      animateToRest();
      return;
    }

    if (!mounted) {
      return;
    }

    if (dismissingFromDragRef.current) {
      dismissingFromDragRef.current = false;
      return;
    }

    animateExitAndFinish(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialMinutes, mounted, reduceMotion, visible]);

  useEffect(
    () => () => {
      animRef.current?.stop();
    },
    []
  );

  if (!mounted) {
    return null;
  }

  return (
    <Modal
      visible={mounted}
      transparent
      animationType="none"
      onRequestClose={onDismiss}
      statusBarTranslucent
    >
      <View style={styles.sheetBackdropWrap} testID={testID}>
        <Animated.View
          style={[styles.sheetBackdrop, { opacity: backdropOpacity }]}
        >
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={onDismiss}
            accessibilityRole="button"
            accessibilityLabel="Dismiss time picker"
            testID={`${testID}-backdrop`}
          />
        </Animated.View>
        <Animated.View
          style={[
            styles.sheetContainer,
            {
              transform: [{ translateY: slideY }, { scale: sheetScale }],
            },
          ]}
        >
          <View
            style={styles.sheetDragHandle}
            testID={`${testID}-drag-handle`}
            {...sheetPanResponder.panHandlers}
          >
            <View style={styles.grabberRow} accessibilityElementsHidden>
              <View style={styles.grabberPill} />
            </View>

            <View style={styles.sheetHeader}>
              <Pressable
                style={({ pressed }) => [
                  styles.sheetHeaderAction,
                  pressed && styles.pressed,
                ]}
                onPress={onDismiss}
                accessibilityRole="button"
                accessibilityLabel="Cancel time selection"
                testID={`${testID}-cancel`}
              >
                <Text style={styles.sheetCancelText}>Cancel</Text>
              </Pressable>

              <View style={styles.sheetTitleCol}>
                <Text style={styles.sheetTitle} numberOfLines={1}>
                  {title}
                </Text>
                {subtitle ? (
                  <Text style={styles.sheetSubtitle} numberOfLines={1}>
                    {subtitle}
                  </Text>
                ) : null}
              </View>

              <AnimatedPressable
                style={({ pressed }) => [
                  styles.sheetDoneButton,
                  pressed && styles.pressed,
                ]}
                onPress={() => onConfirm(wrap(Math.round(draftMinutes)))}
                accessibilityRole="button"
                accessibilityLabel="Confirm selected time"
                testID={`${testID}-done`}
              >
                <Text style={styles.sheetDoneText}>Done</Text>
              </AnimatedPressable>
            </View>
          </View>

          <View style={styles.sheetBody}>
            <TimeScrubber
              key={`scrubber-${initialMinutes}`}
              start={initialMinutes}
              step={step}
              format={format}
              onChange={setDraftMinutes}
              testID={`${testID}-scrubber`}
            />
            <Text style={styles.sheetHint}>
              Drag the ruler or tap − / + to adjust by {step} min
            </Text>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

function createStyles(colors: CcsCrestPalette, isDark: boolean) {
  const primaryBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;

  return StyleSheet.create({
    card: {
      width: W,
      maxWidth: '100%',
      alignSelf: 'center',
      paddingTop: 20,
      paddingHorizontal: 18,
      paddingBottom: 16,
      backgroundColor: isDark ? colors.slateWell : colors.inputBg,
      borderWidth: 0,
      borderColor: colors.crestRule,
    },
    readRow: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: CCS_CREST_SPACING.sm,
    },
    stepButton: {
      width: CCS_CREST_SIZES.minTouchHeight,
      height: CCS_CREST_SIZES.minTouchHeight,
      borderRadius: CCS_CREST_RADII.pill,
      backgroundColor: colors.paperWhite,
      borderWidth: 0,
      borderColor: colors.crestRuleStrong,
      alignItems: 'center',
      justifyContent: 'center',
    },
    stepButtonText: {
      fontSize: 20,
      fontWeight: '700',
      color: colors.inkPrimary,
      lineHeight: 22,
    },
    timeReadout: {
      flexDirection: 'row',
      alignItems: 'baseline',
      justifyContent: 'center',
      gap: 6,
    },
    digitsRow: {
      flexDirection: 'row',
      alignItems: 'center',
    },
    colon: {
      fontSize: 30,
      fontWeight: '600',
      color: colors.inkPrimary,
      paddingHorizontal: 1,
      lineHeight: DIGIT_CELL_HEIGHT,
    },
    merText: {
      fontSize: 14,
      fontWeight: '600',
      color: colors.inkMuted,
      letterSpacing: -0.1,
    },
    ruler: {
      position: 'relative',
      height: 60,
      marginTop: 14,
      overflow: 'hidden',
      justifyContent: 'flex-start',
    },
    track: {
      position: 'absolute',
      left: '50%',
      top: 0,
      bottom: 0,
    },
    tick: {
      position: 'absolute',
      left: -1,
      top: 8,
      width: 2,
      borderRadius: 1,
      backgroundColor: colors.inkPrimary,
    },
    hourLabel: {
      position: 'absolute',
      left: 0,
      top: 38,
      width: 44,
      fontSize: 11,
      fontWeight: '500',
      color: colors.inkMuted,
      textAlign: 'center',
    },
    /* the fixed mark the ruler runs under */
    centerMark: {
      position: 'absolute',
      left: '50%',
      top: 2,
      width: 3,
      height: 32,
      marginLeft: -1.5,
      borderRadius: 2,
      backgroundColor: '#e5484d',
    },
    sheetBackdropWrap: {
      flex: 1,
      justifyContent: 'flex-end',
    },
    sheetBackdrop: {
      position: 'absolute',
      top: 0,
      right: 0,
      bottom: 0,
      left: 0,
      backgroundColor: 'rgba(8, 20, 38, 0.52)',
    },
    sheetContainer: {
      backgroundColor: colors.paperWhite,
      borderTopLeftRadius: 28,
      borderTopRightRadius: 28,
      borderTopWidth: 1,
      borderLeftWidth: 1,
      borderRightWidth: 1,
      borderColor: colors.crestRule,
      paddingBottom: Math.max(CCS_CREST_SAFE_AREA.bottom, 20) + 8,
      ...CCS_CREST_SHADOWS.floating,
    },
    sheetDragHandle: {
      width: '100%',
    },
    grabberRow: {
      width: '100%',
      alignItems: 'center',
      paddingTop: 12,
      paddingBottom: 6,
    },
    grabberPill: {
      width: 36,
      height: 5,
      borderRadius: CCS_CREST_RADII.pill,
      backgroundColor: colors.crestRuleStrong,
    },
    sheetHeader: {
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
      paddingHorizontal: CCS_CREST_SPACING.lg,
      paddingVertical: CCS_CREST_SPACING.sm,
      borderBottomWidth: 1,
      borderBottomColor: colors.crestRule,
      gap: CCS_CREST_SPACING.sm,
    },
    sheetHeaderAction: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      paddingHorizontal: CCS_CREST_SPACING.sm,
      justifyContent: 'center',
    },
    sheetCancelText: {
      ...CCS_CREST_TYPOGRAPHY.body,
      fontWeight: '600',
      color: colors.inkSecondary,
    },
    sheetTitleCol: {
      flex: 1,
      alignItems: 'center',
      gap: 2,
    },
    sheetTitle: {
      ...CCS_CREST_TYPOGRAPHY.title,
      color: colors.inkPrimary,
    },
    sheetSubtitle: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.inkMuted,
    },
    sheetDoneButton: {
      minHeight: CCS_CREST_SIZES.minTouchHeight,
      paddingHorizontal: CCS_CREST_SPACING.lg,
      borderRadius: CCS_CREST_RADII.pill,
      backgroundColor: primaryBg,
      alignItems: 'center',
      justifyContent: 'center',
    },
    sheetDoneText: {
      ...CCS_CREST_TYPOGRAPHY.label,
      fontSize: 14,
      fontWeight: '700',
      color: primaryInk,
    },
    sheetBody: {
      paddingHorizontal: CCS_CREST_SPACING.xl,
      paddingTop: CCS_CREST_SPACING.xl,
      paddingBottom: CCS_CREST_SPACING.md,
      alignItems: 'center',
      gap: CCS_CREST_SPACING.md,
    },
    sheetHint: {
      ...CCS_CREST_TYPOGRAPHY.label,
      color: colors.inkMuted,
      textAlign: 'center',
    },
    pressed: {
      opacity: CCS_CREST_INTERACTION.pressedOpacity,
    },
  });
}

export const Scrub = TimeScrubber;
