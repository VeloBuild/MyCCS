import { Platform, StatusBar } from 'react-native';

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
  bottomNavHeight: 68,
  maxContentWidth: 640,
} as const;

export const CCS_CREST_SHADOWS = {
  card: Platform.select({
    ios: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.06,
      shadowRadius: 16,
    },
    android: {
      elevation: 2,
    },
    default: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.06,
      shadowRadius: 16,
    },
  }),
  floating: Platform.select({
    ios: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 22,
    },
    android: {
      elevation: 4,
    },
    default: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 10 },
      shadowOpacity: 0.1,
      shadowRadius: 22,
    },
  }),
  primaryButton: Platform.select({
    ios: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.22,
      shadowRadius: 12,
    },
    android: {
      elevation: 3,
    },
    default: {
      shadowColor: '#0B2E59',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.22,
      shadowRadius: 12,
    },
  }),
  bottomNav: Platform.select({
    ios: {
      shadowColor: '#0B192C',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.05,
      shadowRadius: 14,
    },
    android: {
      elevation: 8,
    },
    default: {
      shadowColor: '#0B192C',
      shadowOffset: { width: 0, height: -4 },
      shadowOpacity: 0.05,
      shadowRadius: 14,
    },
  }),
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

export const CCS_CREST_SAFE_AREA = {
  top:
    Platform.select({
      ios: 50,
      android: StatusBar.currentHeight ?? 30,
      default: 0,
    }) ?? 0,
  bottom:
    Platform.select({
      ios: 24,
      android: 14,
      default: 0,
    }) ?? 0,
} as const;
