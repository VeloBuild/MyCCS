# MyCCS Micro-Interaction Spec (HIG + Material 3)

Tokens live in `src/theme/ccsCrest.ts` (`CCS_CREST_MOTION`, `M3_MOTION`, `M3_STATE_LAYERS`). Haptics: `src/utils/haptics.ts`. Reduce Motion: `useAppPreferences().reduceMotion` plus the system flag.

**Global rules.** Acknowledge input in under 100 ms. Transitions run 200-350 ms. Animate only `transform` and `opacity` with `useNativeDriver: true`. Hit areas are at least 44pt (iOS) and 48dp (Android). Reduce Motion replaces every spatial move or spring with a 150 ms opacity crossfade, or an instant change.

## 1. Press states (`AnimatedPressable`, `M3Button`)
- **Trigger:** touch down, touch up, or cancel by dragging out past `pressRetentionOffset`.
- **Rules & Timing:**
  - Scale to 0.97 with a spring (speed 38, bounciness 0).
  - Release springs back with bounciness 4.
  - The spring is interruptible and re-targets mid-flight.
  - Acknowledge in about one frame.
- **Visual & Haptic:**
  - iOS: scale and a subtle opacity dip, with a selection haptic on `onPress`.
  - Android: M3 state layer at 10% (`M3_STATE_LAYERS.pressed`), plus the scale.
  - Disabled: 38% content opacity, no scale, no haptic.
  - Icon toggles morph by crossfading the filled and outlined glyphs over 150 ms with a light haptic.
- **A11y:**
  - Reduce Motion: no scale, state layer only.
  - Role `button`, with `disabled` and `busy` in `accessibilityState`.

## 2. Async action lifecycle (`AsyncActionContent`)
Idle → Pressed → Pending → Resolved.
- **Trigger:** a submit press, then the promise settles.
- **Rules & Timing:**
  - Pressed is the press state above.
  - Pending locks duplicate taps with `disabled`, and the spinner replaces the label.
  - Content exits over 150 ms (`emphasizedAccelerate`) and enters over 250 ms (`emphasizedDecelerate`) from scale 0.8.
  - Success uses the bounce easing and a morphing checkmark.
  - Error is recoverable. It shows `!` plus "Try again", re-arms the button, and plays `ErrorShakeView`.
  - A new status interrupts the one in flight. The `finished` flag stops stale swaps.
- **Visual & Haptic:**
  - Success: `success` notification haptic.
  - Error: `error` haptic.
  - Pending: no haptic.
  - Never rely on color alone. Icon and text always accompany the state.
- **A11y:**
  - Reduce Motion: 150 ms opacity crossfade, no scale.
  - The wrapper is hidden from the accessibility tree, so the button's own `accessibilityLabel` carries the state.
  - `announceForAccessibility` speaks "Signing in…", "Done" or "Failed. Try again".

## 3. Navigation, sheets, tabs, back
- **Trigger:** push, tab switch, sheet drag, back gesture.
- **Rules & Timing:**
  - Container transform is 300 ms (`emphasized`).
  - Tab indicator slides with `translateX` over 250 ms (`standard`).
  - Sheet detents snap with a spring (speed 24, bounciness 0), and velocity picks the detent.
  - Back is gesture-tracked and cancelable. Never intercept the native back stack.
- **Visual & Haptic:**
  - iOS: edge-swipe tracks the finger and the sheet grabber is visible.
  - Android: predictive back scales the screen to 0.9 with a rounded-corner reveal.
  - A light haptic fires on each detent.
- **A11y:**
  - Reduce Motion: crossfade only.
  - Focus moves to the new screen title.

## 4. Controls and feedback
- **Switch:** thumb grows from 16 to 24dp on press and translates 150 ms. Checked state shows an icon, not just color. Selection haptic.
- **Segmented control:** the sliding indicator uses `translateX` over 250 ms.
- **Pull-to-refresh:** resistance is linear until the threshold, then rubber-band (distance × 0.5). A light haptic fires at threshold crossing. Release springs back.
- **Skeleton → content:** 200 ms opacity crossfade, no layout shift.
- **Inline validation:**
  - Field border changes color.
  - An error icon appears.
  - Helper text states the fix.
  - `ErrorShakeView` plays 4 × 80 ms segments.
  - `accessibilityLiveRegion="polite"` announces the error.
- **Reduce Motion:** no thumb growth or shake. State changes are instant or use a 150 ms fade.

## 5. Accessibility and performance checklist
- Visible focus ring (2dp, ≥3:1 contrast) on every focusable control.
- 200% text scale: no clipped labels (use `minHeight`, never fixed height).
- Re-check on a mid-range device at 60 fps. No `width`, `height`, `margin` or `top` animations.
