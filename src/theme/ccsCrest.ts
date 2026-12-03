import { Platform, StatusBar } from 'react-native';

export const CCS_CREST_COLORS = {
  crestCanvas: '#F6F9FD',
  paperWhite: '#FFFFFF',
  slateWell: '#EDF2F9',
  studioBlue: '#E4ECF7',
  crestNavy: '#0B2E59',
  circuitBlue: '#0052CC',
  circuitBlueDeep: '#003E9E',
  circuitTint: '#EBF3FF',
  circuitBorder: '#ADC9FA',
  shieldCyan: '#0EA5E9',
  laurelGold: '#D4A500',
  laurelGoldWeave: '#F4D03F',
  laurelGoldInk: '#856404',
  laurelGoldSoft: '#FEF9E2',
  laurelGoldBorder: '#EDD477',
  presentEmerald: '#067647',
  presentEmeraldSoft: '#ECFDF3',
  absentCrimson: '#B42318',
  absentCrimsonSoft: '#FEF3F2',
  crestRule: '#DCE5F2',
  crestRuleStrong: '#C2D1E5',
  inkPrimary: '#0B192C',
  inkSecondary: '#415166',
  inkMuted: '#5C6D82',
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
  sm: 8,
  md: 12,
  lg: 18,
  deck: 20,
  pill: 999,
} as const;

export const CCS_CREST_SPACING = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
} as const;

export const CCS_CREST_SIZES = {
  minTouchHeight: Platform.select({ android: 48, default: 44 }) ?? 44,
  bottomNavHeight: 64,
  maxContentWidth: 640,
} as const;

export const CCS_CREST_MONO_FONT =
  Platform.select({
    ios: 'Menlo',
    android: 'monospace',
    default: 'monospace',
  }) ?? 'monospace';

export const CCS_CREST_TYPOGRAPHY = {
  display: {
    fontSize: 24,
    fontWeight: '700' as const,
    lineHeight: 29,
    letterSpacing: -0.6,
  },
  headline: {
    fontSize: 17,
    fontWeight: '700' as const,
    lineHeight: 22,
    letterSpacing: -0.25,
  },
  title: {
    fontSize: 15,
    fontWeight: '700' as const,
    lineHeight: 20,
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
  dataMono: {
    fontFamily: CCS_CREST_MONO_FONT,
    fontSize: 13,
    fontWeight: '600' as const,
    lineHeight: 18,
    letterSpacing: 0.5,
  },
} as const;

export const CCS_CREST_INTERACTION = {
  pressedOpacity: 0.78,
  disabledOpacity: 0.5,
} as const;

export const CCS_CREST_SAFE_AREA = {
  top:
    Platform.select({
      ios: 48,
      android: StatusBar.currentHeight ?? 28,
      default: 0,
    }) ?? 0,
  bottom:
    Platform.select({
      ios: 24,
      android: 16,
      default: 0,
    }) ?? 0,
} as const;
