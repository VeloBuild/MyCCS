import { memo, useMemo } from 'react';
import QRCode from 'qrcode';
import Svg, { Circle, Line, Path, Rect } from 'react-native-svg';
import { useAppPreferences } from '../theme/appPreferences';
import { CCS_CREST_COLORS } from '../theme/ccsCrest';

export interface IconProps {
  size?: number;
  color?: string;
  strokeWidth?: number;
}

export const HomeIcon = memo(function HomeIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 10L12 3L21 10V20A2 2 0 0 1 19 22H5A2 2 0 0 1 3 20Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M9 22V12H15V22"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const ShieldIcon = memo(function ShieldIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 22S20 18 20 12V5L12 2L4 5V12C4 18 12 22 12 22Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const OrgsIcon = memo(function OrgsIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M16 21V19A4 4 0 0 0 12 15H6A4 4 0 0 0 2 19V21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle
        cx={9}
        cy={7}
        r={4}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M22 21V19A4 4 0 0 0 19 15.13"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M16 3.13A4 4 0 0 1 16 10.88"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const EventsIcon = memo(function EventsIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={4}
        width={18}
        height={18}
        rx={2}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M16 2V6M8 2V6M3 10H21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const CertsIcon = memo(function CertsIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={12}
        cy={8}
        r={6}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M15.48 12.89L17 22L12 19L7 22L8.52 12.89"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const PersonIcon = memo(function PersonIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={12}
        cy={7}
        r={4}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M19 21V19A4 4 0 0 0 15 15H9A4 4 0 0 0 5 19V21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const PencilIcon = memo(function PencilIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M17 3A2.828 2.828 0 1 1 21 7L7.5 20.5 2 22L3.5 16.5L17 3Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const QrIcon = memo(function QrIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={3}
        width={7}
        height={7}
        rx={1}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Rect
        x={14}
        y={3}
        width={7}
        height={7}
        rx={1}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Rect
        x={3}
        y={14}
        width={7}
        height={7}
        rx={1}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M14 14H17V17H14ZM18 18H21V21H18ZM18 14H21M14 18V21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const ScanIcon = memo(function ScanIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 7V5A2 2 0 0 1 5 3H7M17 3H19A2 2 0 0 1 21 5V7M21 17V19A2 2 0 0 1 19 21H17M7 21H5A2 2 0 0 1 3 19V17"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Line
        x1={7}
        y1={12}
        x2={17}
        y2={12}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const KeyIcon = memo(function KeyIcon({
  size = 18,
  color = CCS_CREST_COLORS.inkPrimary,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={7.5}
        cy={15.5}
        r={5.5}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M21 2L11.4 11.6M15.5 7.5L19 11"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const RefreshIcon = memo(function RefreshIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkPrimary,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M21 12A9 9 0 1 1 18.36 5.64L21 8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M21 3V8H16"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const BackIcon = memo(function BackIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkPrimary,
  strokeWidth = 2,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 18L9 12L15 6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const ChevronIcon = memo(function ChevronIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 2,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 18L15 12L9 6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const FlipIcon = memo(function FlipIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkPrimary,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 12A9 9 0 0 1 18.74 5.74L21 8M21 3V8H16M21 12A9 9 0 0 1 5.26 18.26L3 16M8 16H3V21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const SunIcon = memo(function SunIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkPrimary,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={4} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M12 2V4M12 20V22M4.93 4.93L6.34 6.34M17.66 17.66L19.07 19.07M2 12H4M20 12H22M6.34 17.66L4.93 19.07M19.07 4.93L17.66 6.34"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const BellIcon = memo(function BellIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkPrimary,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M6 8A6 6 0 0 1 18 8C18 15 21 17 21 17H3S6 15 6 8Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10.3 21A1.94 1.94 0 0 0 13.7 21"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const LockIcon = memo(function LockIcon({
  size = 15,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={3}
        y={11}
        width={18}
        height={11}
        rx={2}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M7 11V7A5 5 0 0 1 17 7V11"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const MailIcon = memo(function MailIcon({
  size = 15,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={2}
        y={4}
        width={20}
        height={16}
        rx={2}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Path
        d="M22 7L13.03 12.7A1.94 1.94 0 0 1 10.97 12.7L2 7"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const MapPinIcon = memo(function MapPinIcon({
  size = 15,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M20 10C20 16 12 22 12 22S4 16 4 10A8 8 0 0 1 20 10Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={10} r={3} stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
});

export const MegaphoneIcon = memo(function MegaphoneIcon({
  size = 16,
  color = CCS_CREST_COLORS.circuitBlue,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 11L21 6V18L3 14V11Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M11.6 16.8A3 3 0 1 1 5.8 15.2"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const PlusIcon = memo(function PlusIcon({
  size = 16,
  color = CCS_CREST_COLORS.paperWhite,
  strokeWidth = 2.2,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M12 5V19M5 12H19"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const LogOutIcon = memo(function LogOutIcon({
  size = 16,
  color = CCS_CREST_COLORS.absentCrimson,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M9 21H5A2 2 0 0 1 3 19V5A2 2 0 0 1 5 3H9M16 17L21 12L16 7M21 12H9"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const CheckCircleIcon = memo(function CheckCircleIcon({
  size = 16,
  color = CCS_CREST_COLORS.presentEmerald,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={10} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M9 12L11 14L15 10"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const SearchIcon = memo(function SearchIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.9,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={11} cy={11} r={7} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M20 20L16.65 16.65"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const UserIcon = memo(function UserIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={8} r={4} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M4 20A8 8 0 0 1 20 20"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const IdCardIcon = memo(function IdCardIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={2}
        y={5}
        width={20}
        height={14}
        rx={2.5}
        stroke={color}
        strokeWidth={strokeWidth}
      />
      <Circle cx={8} cy={11} r={2} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M5.5 16C6.1 14.8 7 14.3 8 14.3C9 14.3 9.9 14.8 10.5 16M14 10H18.5M14 14H17"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const EyeIcon = memo(function EyeIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M2 12C4.2 7.8 7.8 5.5 12 5.5C16.2 5.5 19.8 7.8 22 12C19.8 16.2 16.2 18.5 12 18.5C7.8 18.5 4.2 16.2 2 12Z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Circle cx={12} cy={12} r={3} stroke={color} strokeWidth={strokeWidth} />
    </Svg>
  );
});

export const EyeOffIcon = memo(function EyeOffIcon({
  size = 16,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 3L21 21M10.6 10.6A2.8 2.8 0 0 0 13.4 13.4M9.9 5.8A10 10 0 0 1 12 5.5C16.2 5.5 19.8 7.8 22 12A13.5 13.5 0 0 1 19.1 15.8M6.6 7.3A13.5 13.5 0 0 0 2 12C4.2 16.2 7.8 18.5 12 18.5C13.6 18.5 15.1 18.1 16.5 17.4"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const ClockIcon = memo(function ClockIcon({
  size = 16,
  color = CCS_CREST_COLORS.circuitBlue,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle cx={12} cy={12} r={9} stroke={color} strokeWidth={strokeWidth} />
      <Path
        d="M12 7V12L15.5 14"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const CloseIcon = memo(function CloseIcon({
  size = 14,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 2,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M18 6L6 18M6 6L18 18"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const ExpandIcon = memo(function ExpandIcon({
  size = 16,
  color = CCS_CREST_COLORS.paperWhite,
  strokeWidth = 1.9,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M15 3H21V9M9 21H3V15M21 3L14 10M3 21L10 14"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});

export const CcsCrestMark = memo(function CcsCrestMark({
  size = 38,
  tone = 'auto',
  color,
}: {
  size?: number;
  tone?: 'auto' | 'onDark';
  color?: string;
}) {
  const { isDark } = useAppPreferences();
  const fillColor =
    color ??
    (tone === 'onDark' ? '#FFFFFF' : isDark ? '#60A5FA' : '#0B2E59');

  return (
    <Svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Path
        d="M50 28H98A22 22 0 0 1 120 50V64H86A10 10 0 0 0 86 84H120V98A22 22 0 0 1 98 120H50A22 22 0 0 1 28 98V50A22 22 0 0 1 50 28Z"
        fill={fillColor}
      />
      <Path
        d="M158 28H206A22 22 0 0 1 228 50V64H194A10 10 0 0 0 194 84H228V98A22 22 0 0 1 206 120H158A22 22 0 0 1 136 98V50A22 22 0 0 1 158 28Z"
        fill={fillColor}
      />
      <Path
        d="M50 136H109.67A20 20 0 0 0 146.33 136H206A22 22 0 0 1 227.9 156H114A8 8 0 0 0 114 172H228V206A22 22 0 0 1 206 228H50A22 22 0 0 1 28.1 208H142A8 8 0 0 0 142 192H28V158A22 22 0 0 1 50 136Z"
        fill={fillColor}
      />
      <Circle cx={128} cy={128} r={12} fill={fillColor} />
    </Svg>
  );
});

/**
 * Standards-compliant ISO/IEC 18004 scannable QR Code SVG encoding the opaque signed token (zero PII).
 */
export const QrMatrixSvg = memo(function QrMatrixSvg({
  token,
  size = 188,
}: {
  token: string;
  size?: number;
}) {
  const { pathData, totalModules } = useMemo(() => {
    const safeValue = token.trim().length > 0 ? token : 'v1.invalid';
    const qr = QRCode.create(safeValue, { errorCorrectionLevel: 'M' });
    const count = qr.modules.size;
    const quietZone = 2;
    const parts: string[] = [];

    for (let r = 0; r < count; r++) {
      for (let c = 0; c < count; c++) {
        if (qr.modules.get(r, c)) {
          parts.push(`M${c + quietZone},${r + quietZone}h1v1h-1z`);
        }
      }
    }

    return {
      pathData: parts.join(''),
      totalModules: count + quietZone * 2,
    };
  }, [token]);

  return (
    <Svg
      width={size}
      height={size}
      viewBox={`0 0 ${totalModules} ${totalModules}`}
      accessibilityLabel="Scannable permanent personal QR code"
      testID="qr-code-svg"
    >
      <Rect
        x={0}
        y={0}
        width={totalModules}
        height={totalModules}
        fill={CCS_CREST_COLORS.paperWhite}
      />
      <Path d={pathData} fill={CCS_CREST_COLORS.inkPrimary} />
    </Svg>
  );
});

export const ArchiveIcon = memo(function ArchiveIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Rect
        x={2}
        y={3}
        width={20}
        height={5}
        rx={1}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M4 8V19A2 2 0 0 0 6 21H18A2 2 0 0 0 20 19V8"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10 13H14"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const TrashIcon = memo(function TrashIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Path
        d="M3 6H21M8 6V4A2 2 0 0 1 10 2H14A2 2 0 0 1 16 4V6M6 6V20A2 2 0 0 0 8 22H16A2 2 0 0 0 18 20V6"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M10 11V17M14 11V17"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
    </Svg>
  );
});

export const SettingsIcon = memo(function SettingsIcon({
  size = 20,
  color = CCS_CREST_COLORS.inkMuted,
  strokeWidth = 1.8,
}: IconProps) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none">
      <Circle
        cx={12}
        cy={12}
        r={3}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <Path
        d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 0 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 0 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 0 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z"
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </Svg>
  );
});
