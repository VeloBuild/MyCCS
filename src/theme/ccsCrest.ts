import { Easing, Platform, StatusBar } from 'react-native';
import { initialWindowMetrics } from 'react-native-safe-area-context';

export const CCS_CREST_COLORS = {
  // 60% Dominant: Official CCS Crest Ice-White Canvas & Elevated Paper Cards
  crestCanvas: '#F6F9FD',
  paperWhite: '#FFFFFF',
  slateWell: '#EDF2F9',
  studioBlue: '#E4ECF7',

  // 30% Structural: Deep Crest Navy & Circuit Royal Blue
  crestNavy: '#0B2E59',
  heroBlue: '#0B2E59',
  heroBlueDeep: '#0052CC',
  heroBlueGlow: 'rgba(0, 82, 204, 0.36)',
  heroCyanGlow: 'rgba(14, 165, 233, 0.16)',
  heroFrostBg: 'rgba(255, 255, 255, 0.14)',
  heroFrostBorder: 'rgba(255, 255, 255, 0.26)',
  circuitBlue: '#0052CC',
  circuitBlueDeep: '#003E9E',
  circuitTint: '#EBF3FF',
  circuitBorder: '#ADC9FA',
  shieldCyan: '#0EA5E9',

  // <=10% Official CCS Crest Laurel Gold & ISO-Strict Semantic Status
  laurelGold: '#D4A500',
  laurelGoldWeave: '#F4D03F',
  laurelGoldInk: '#856404',
  laurelGoldSoft: '#FEF9E2',
  laurelGoldBorder: '#EDD477',
  presentEmerald: '#067647',
  presentEmeraldSoft: '#ECFDF3',
  presentEmeraldBorder: '#ABEFC6',
  absentCrimson: '#B42318',
  absentCrimsonSoft: '#FEF3F2',
  absentCrimsonBorder: '#FECDCA',

  // Neutral Rules & Navy-Slate Typography Inks (>=4.5:1 AA contrast)
  crestRule: '#DCE5F2',
  crestRuleStrong: '#C2D1E5',
  inputBg: '#F8FAFD',
  inkPrimary: '#0B192C',
  inkSecondary: '#415166',
  inkMuted: '#5C6D82',

  // Auditorium Dark Mode (Offline QR Door Scanner)
  auditoriumNavy: '#0B2545',
  auditoriumElevated: '#133561',
  auditoriumBorder: '#244A7A',
  darkInk: '#F4F8FD',
  darkInkMuted: '#9DB7D8',
  scannerBeam: '#38BDF8',
  scannerGoldText: '#FDE047',
  scannerGoldBg: 'rgba(212, 165, 0, 0.22)',
  scannerGoldBorder: 'rgba(253, 224, 71, 0.5)',
} as const;

export const CCS_CREST_RADII = {
  xs: 8,
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  deck: 20,
  hero: 28,
  pill: 999,
} as const;

export const CCS_CREST_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

export const CCS_CREST_SIZES = {
  minTouchHeight: Platform.select({ android: 48, default: 44 }) ?? 44,
  primaryButtonHeight: 52,
  inputHeight: 50,
  bottomNavHeight: 64,
  floatingNavClearance: 108,
  maxContentWidth: 640,
  sheetGrabberWidth: 36,
  sheetGrabberHeight: 5,
} as const;

const FLAT_ZERO_SHADOW = Platform.select({
  ios: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
  },
  android: {
    elevation: 0,
  },
  default: {
    shadowColor: 'transparent',
    shadowOffset: { width: 0, height: 0 },
    shadowOpacity: 0,
    shadowRadius: 0,
  },
});

/**
 * Flat Minimalist elevation system: depth is expressed via tonal surface contrast
 * and 1px hairline borders rather than drop shadows.
 */
export const CCS_CREST_SHADOWS = {
  card: FLAT_ZERO_SHADOW,
  floating: FLAT_ZERO_SHADOW,
  primaryButton: FLAT_ZERO_SHADOW,
  bottomNav: FLAT_ZERO_SHADOW,
} as const;

export const CCS_CREST_MONO_FONT =
  Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }) ?? 'monospace';

export const CCS_CREST_TYPOGRAPHY = {
  display: {
    fontSize: 26,
    fontWeight: '700' as const,
    lineHeight: 32,
    letterSpacing: -0.6,
  },
  headline: {
    fontSize: 18,
    fontWeight: '700' as const,
    lineHeight: 24,
    letterSpacing: -0.3,
  },
  title: {
    fontSize: 15,
    fontWeight: '700' as const,
    lineHeight: 21,
    letterSpacing: -0.15,
  },
  body: {
    fontSize: 14,
    fontWeight: '400' as const,
    lineHeight: 21,
  },
  label: {
    fontSize: 12,
    fontWeight: '600' as const,
    lineHeight: 16,
  },
  microLabel: {
    fontSize: 11,
    fontWeight: '700' as const,
    lineHeight: 14,
    letterSpacing: 0.8,
    textTransform: 'uppercase' as const,
  },
  dataMono: {
    fontFamily: CCS_CREST_MONO_FONT,
    fontSize: 13,
    fontWeight: '600' as const,
    lineHeight: 18,
    letterSpacing: 0.5,
  },
} as const;

export const CCS_CREST_INTERACTION = {
  pressedOpacity: 0.84,
  disabledOpacity: 0.48,
} as const;

export const CCS_CREST_MOTION = {
  duration: {
    stagger: 40,
    micro: 80,
    quick: 150,
    fast: 250,
    medium: 350,
    slow: 400,
    verySlow: 500,
  },
  easing: {
    smoothOut: Easing.bezier(0.22, 1, 0.36, 1),
    inOut: Easing.inOut(Easing.ease),
    out: Easing.out(Easing.ease),
    linear: Easing.linear,
    bounce: Easing.bezier(0.34, 1.36, 0.64, 1),
    bounceStrong: Easing.bezier(0.34, 3.85, 0.64, 1),
  },
  distance: {
    micro: 4,
    small: 6,
    base: 8,
    medium: 12,
    large: 30,
  },
  scale: {
    large: 0.96,
    medium: 0.97,
    small: 0.98,
    tiny: 0.99,
  },
  blur: {
    small: 2,
    medium: 3,
    large: 8,
  },
  spring: {
    snappy: { speed: 38, bounciness: 0 },
    interactive: { speed: 34, bounciness: 4 },
    sheet: { speed: 24, bounciness: 0 },
  },
} as const;

/**
 * Launch-time device safe-area insets (status bar / Dynamic Island / notch on
 * top, home indicator or gesture bar on bottom) read from the native
 * `initialWindowMetrics`. The app is portrait-locked, so launch insets stay
 * valid for static StyleSheets; live chrome should prefer `useSafeInsets()`.
 * Platform defaults remain only as a fallback for hosts without native
 * metrics (unit tests, web).
 */
const NATIVE_INSETS = initialWindowMetrics?.insets ?? null;

export const CCS_CREST_SAFE_AREA = {
  top:
    NATIVE_INSETS?.top ??
    Platform.select({
      ios: 50,
      android: StatusBar.currentHeight ?? 30,
      default: 0,
    }) ??
    0,
  bottom: NATIVE_INSETS
    ? Math.max(NATIVE_INSETS.bottom, 8)
    : (Platform.select({
        ios: 24,
        android: 14,
        default: 0,
      }) ?? 0),
} as const;

/**
 * Material Design 3 (M3) Shape Scale (dp).
 * https://m3.material.io/styles/shape/shape-scale-tokens
 */
export const M3_SHAPE = {
  none: 0,
  extraSmall: 4,
  small: 8,
  medium: 12,
  large: 16,
  extraLarge: 28,
  full: 9999,
} as const;

/**
 * Material Design 3 (M3) Component Sizing Tokens (dp).
 * Preserves >=44pt (iOS) / >=48dp (Android) touch target floors.
 */
export const M3_SIZES = {
  minTouchTarget: Platform.select({ android: 48, default: 44 }) ?? 44,
  navBarHeight: 80,
  navIndicatorWidth: 64,
  navIndicatorHeight: 32,
  topAppBarHeight: 64,
  searchBarHeight: 56,
  buttonHeight: 48,
  buttonCompactHeight: 40,
  textFieldHeight: 56,
  chipHeight: 32,
  fabSize: 56,
  dragHandleWidth: 32,
  dragHandleHeight: 4,
} as const;

/**
 * Material Design 3 (M3) State Layer Opacities.
 * https://m3.material.io/foundations/interaction/states/state-layers
 */
export const M3_STATE_LAYERS = {
  hover: 0.08,
  focus: 0.1,
  pressed: 0.1,
  dragged: 0.16,
  disabledContainer: 0.12,
  disabledContent: 0.38,
} as const;

/**
 * Material Design 3 (M3) Elevation Scale (Levels 0–5) in Flat Minimalist mode.
 * Levels 0–2 carry zero drop shadow (pure tonal surface separation + 1px rules).
 * Levels 3–5 reserve an ultra-subtle hairline shadow strictly for transient overlays.
 */
export const M3_ELEVATION = {
  level0: FLAT_ZERO_SHADOW,
  level1: FLAT_ZERO_SHADOW,
  level2: FLAT_ZERO_SHADOW,
  level3: Platform.select({
    ios: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 4,
    },
    android: { elevation: 1 },
    default: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 1 },
      shadowOpacity: 0.05,
      shadowRadius: 4,
    },
  }),
  level4: Platform.select({
    ios: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
    },
    android: { elevation: 2 },
    default: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.06,
      shadowRadius: 6,
    },
  }),
  level5: Platform.select({
    ios: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
    },
    android: { elevation: 3 },
    default: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 3 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
    },
  }),
} as const;

/**
 * Material Design 3 (M3) 15-Role Type Scale using the preserved MyCCS font stack
 * (Public Sans / system sans + JetBrains Mono / platform monospace for verifiable data).
 */
export const M3_TYPOGRAPHY = {
  displayLarge: {
    fontSize: 57,
    fontWeight: '400' as const,
    lineHeight: 64,
    letterSpacing: -0.25,
  },
  displayMedium: {
    fontSize: 45,
    fontWeight: '400' as const,
    lineHeight: 52,
    letterSpacing: 0,
  },
  displaySmall: {
    fontSize: 36,
    fontWeight: '400' as const,
    lineHeight: 44,
    letterSpacing: 0,
  },
  headlineLarge: {
    fontSize: 32,
    fontWeight: '600' as const,
    lineHeight: 40,
    letterSpacing: -0.25,
  },
  headlineMedium: {
    fontSize: 28,
    fontWeight: '600' as const,
    lineHeight: 36,
    letterSpacing: -0.2,
  },
  headlineSmall: {
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 32,
    letterSpacing: -0.15,
  },
  titleLarge: {
    fontSize: 22,
    fontWeight: '600' as const,
    lineHeight: 28,
    letterSpacing: -0.1,
  },
  titleMedium: {
    fontSize: 16,
    fontWeight: '600' as const,
    lineHeight: 24,
    letterSpacing: 0.15,
  },
  titleSmall: {
    fontSize: 14,
    fontWeight: '600' as const,
    lineHeight: 20,
    letterSpacing: 0.1,
  },
  bodyLarge: {
    fontSize: 16,
    fontWeight: '400' as const,
    lineHeight: 24,
    letterSpacing: 0.5,
  },
  bodyMedium: {
    fontSize: 14,
    fontWeight: '400' as const,
    lineHeight: 20,
    letterSpacing: 0.25,
  },
  bodySmall: {
    fontSize: 12,
    fontWeight: '400' as const,
    lineHeight: 16,
    letterSpacing: 0.4,
  },
  labelLarge: {
    fontSize: 14,
    fontWeight: '600' as const,
    lineHeight: 20,
    letterSpacing: 0.1,
  },
  labelMedium: {
    fontSize: 12,
    fontWeight: '600' as const,
    lineHeight: 16,
    letterSpacing: 0.5,
  },
  labelSmall: {
    fontSize: 11,
    fontWeight: '600' as const,
    lineHeight: 16,
    letterSpacing: 0.5,
  },
  dataMono: {
    fontFamily: CCS_CREST_MONO_FONT,
    fontSize: 13,
    fontWeight: '600' as const,
    lineHeight: 18,
    letterSpacing: 0.5,
  },
} as const;

/**
 * Material Design 3 (M3) Motion Easing & Duration Tokens.
 * https://m3.material.io/styles/motion/easing-and-duration/tokens-specs
 */
export const M3_MOTION = {
  duration: {
    short1: 50,
    short2: 100,
    short3: 150,
    short4: 200,
    medium1: 250,
    medium2: 300,
    medium3: 350,
    medium4: 400,
    long1: 450,
    long2: 500,
  },
  easing: {
    standard: Easing.bezier(0.2, 0, 0, 1),
    standardDecelerate: Easing.bezier(0, 0, 0, 1),
    standardAccelerate: Easing.bezier(0.3, 0, 1, 1),
    emphasized: Easing.bezier(0.2, 0, 0, 1),
    emphasizedDecelerate: Easing.bezier(0.05, 0.7, 0.1, 1),
    emphasizedAccelerate: Easing.bezier(0.3, 0, 0.8, 0.15),
    linear: Easing.linear,
  },
} as const;
