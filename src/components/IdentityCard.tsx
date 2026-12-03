import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as Brightness from 'expo-brightness';
import type { PublicProfileDto } from '../../shared/auth';
import type { MobileHubRoute } from '../../shared/dept-org';
import {
  BellIcon,
  ChevronIcon,
  CloseIcon,
  EventsIcon,
  ExpandIcon,
  FlipIcon,
  KeyIcon,
  LogOutIcon,
  QrMatrixSvg,
  ShieldIcon,
  SunIcon,
} from './AppIcons';
import { Lanyard, type LanyardHandle } from './Lanyard';
import { AnimatedPressable } from './MotionPrimitives';
import {
  CurvedHeroHeader,
  SegmentedControl,
  StatStripCard,
} from './UiPrimitives';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SAFE_AREA,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export type PassRenderMode = '2d' | '3d';

export interface IdentityHubStats {
  registeredEvents: number;
  myOrgs: number;
  unreadAlerts: number;
}

export interface IdentityCardProps {
  profile: PublicProfileDto;
  busy: boolean;
  errorMessage: string | null;
  onSignOut: () => void;
  stats?: IdentityHubStats;
  onNavigateTab?: (tab: MobileHubRoute['tab']) => void;
}

function getProfileInitial(fullName: string): string {
  const trimmed = fullName.trim();
  return trimmed.length > 0 ? trimmed.charAt(0).toUpperCase() : 'C';
}

function FlatDigitalPassCard({
  profile,
  flipped,
  large = false,
}: {
  profile: PublicProfileDto;
  flipped: boolean;
  large?: boolean;
}) {
  const qrSize = large ? 228 : 188;
  const roleLabel = profile.role.toUpperCase();

  return (
    <View
      style={[styles.flatPassCard, large && styles.flatPassCardLarge]}
      testID={large ? 'pass-2d-fullscreen-card' : 'pass-2d-card'}
    >
      <View style={styles.flatPassHeader}>
        <View style={styles.crestAccentBar} accessibilityElementsHidden>
          <View style={styles.crestCyanBar} />
          <View style={styles.crestGoldBar} />
        </View>
        <View style={styles.flatPassBrandRow}>
          <Text style={styles.flatPassBrand}>MYCCS DIGITAL ID</Text>
          <View style={styles.flatPassRolePill}>
            <Text style={styles.flatPassRoleText}>{roleLabel}</Text>
          </View>
        </View>
        <Text style={styles.flatPassName} numberOfLines={2}>
          {profile.fullName}
        </Text>
        <Text style={styles.flatPassEmail} numberOfLines={1}>
          {profile.email}
        </Text>
      </View>

      <View style={styles.flatPassBody}>
        {flipped ? (
          <View style={styles.flatPassBack} testID="pass-2d-back">
            <View style={styles.flatBackIconTile} accessibilityElementsHidden>
              <ShieldIcon size={24} color={CCS_CREST_COLORS.heroBlue} />
            </View>
            <Text style={styles.flatBackTitle}>Verified Offline Pass</Text>
            <Text style={styles.flatBackCopy}>
              This permanent QR carries an HMAC-signed opaque token with zero
              raw Student ID or personal data inside the barcode.
            </Text>
            <View style={styles.flatBackMetaGrid}>
              <View style={styles.flatBackMetaCell}>
                <Text style={styles.flatMetaMicro}>ROLE</Text>
                <Text style={styles.flatMetaValue}>{roleLabel}</Text>
              </View>
              <View style={styles.flatBackMetaCell}>
                <Text style={styles.flatMetaMicro}>MODE</Text>
                <Text style={styles.flatMetaValue}>2D Lightweight</Text>
              </View>
              <View style={styles.flatBackMetaCell}>
                <Text style={styles.flatMetaMicro}>PRIVACY</Text>
                <Text style={styles.flatMetaValue}>RA 10173</Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.flatQrWrap} testID="pass-2d-front">
            <View style={styles.qrFrame}>
              <QrMatrixSvg token={profile.qrToken} size={qrSize} />
            </View>
            <Text style={styles.flatQrCaption}>
              Show this code to an officer to check in or out
            </Text>
          </View>
        )}
      </View>
    </View>
  );
}

export function IdentityCard({
  profile,
  busy,
  errorMessage,
  onSignOut,
  stats,
  onNavigateTab,
}: IdentityCardProps) {
  const inlineLanyardRef = useRef<LanyardHandle | null>(null);
  const fullScreenLanyardRef = useRef<LanyardHandle | null>(null);
  const previousBrightnessRef = useRef<number | null>(null);
  const wasUsingSystemBrightnessRef = useRef<boolean>(false);
  const [passMode, setPassMode] = useState<PassRenderMode>('2d');
  const [fullScreen, setFullScreen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [maxBrightness, setMaxBrightness] = useState(false);
  const [lanyardDragging, setLanyardDragging] = useState(false);

  // Respect system Reduce Motion preference by keeping lightweight 2D card active
  useEffect(() => {
    let active = true;
    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduced) => {
        if (active && reduced) {
          setPassMode('2d');
        }
      })
      .catch(() => {
        // Non-fatal where AccessibilityInfo is unavailable.
      });
    return () => {
      active = false;
    };
  }, []);

  const restoreBrightness = async () => {
    const useSystem = wasUsingSystemBrightnessRef.current;
    const saved = previousBrightnessRef.current;
    wasUsingSystemBrightnessRef.current = false;
    previousBrightnessRef.current = null;
    try {
      if (Platform.OS === 'android' && useSystem) {
        await Brightness.restoreSystemBrightnessAsync();
      } else if (saved !== null && saved >= 0 && saved <= 1) {
        await Brightness.setBrightnessAsync(saved);
      } else if (Platform.OS === 'android') {
        await Brightness.restoreSystemBrightnessAsync();
      }
    } catch {
      // Non-fatal on simulators/web where native brightness API is unavailable.
    }
  };

  // Restore original hardware screen brightness when leaving Identity screen
  useEffect(() => {
    return () => {
      if (
        wasUsingSystemBrightnessRef.current ||
        previousBrightnessRef.current !== null
      ) {
        void restoreBrightness();
      }
    };
  }, []);

  const handleToggleBrightness = async () => {
    const next = !maxBrightness;
    setMaxBrightness(next);
    try {
      if (next) {
        if (Platform.OS === 'android') {
          const usingSystem = await Brightness.isUsingSystemBrightnessAsync();
          wasUsingSystemBrightnessRef.current = usingSystem;
          if (!usingSystem) {
            const current = await Brightness.getBrightnessAsync();
            previousBrightnessRef.current =
              current >= 0 && current <= 1 ? current : null;
          }
        } else {
          const current = await Brightness.getBrightnessAsync();
          previousBrightnessRef.current =
            current >= 0 && current <= 1 ? current : null;
        }
        await Brightness.setBrightnessAsync(1);
      } else {
        await restoreBrightness();
      }
    } catch {
      // Non-fatal on simulators/web where native brightness API is unavailable.
    }
  };

  const handleFlipPress = () => {
    setFlipped((prev) => !prev);
    if (passMode === '3d') {
      if (fullScreen) {
        fullScreenLanyardRef.current?.flip();
      } else {
        inlineLanyardRef.current?.flip();
      }
    }
  };

  const handleChangePassMode = (nextMode: PassRenderMode) => {
    setPassMode(nextMode);
    setFlipped(false);
    setLanyardDragging(false);
  };

  const initial = getProfileInitial(profile.fullName);
  const statItems = stats
    ? [
        { value: stats.registeredEvents, label: 'Events' },
        { value: stats.myOrgs, label: 'Orgs' },
        { value: stats.unreadAlerts, label: 'Alerts' },
      ]
    : [
        { value: profile.role.toUpperCase(), label: 'Role' },
        { value: 'Offline', label: 'QR Pass' },
        { value: 'Verified', label: 'Status' },
      ];

  return (
    <ScrollView
      style={styles.screen}
      contentContainerStyle={styles.scrollContent}
      scrollEnabled={!lanyardDragging}
      testID="identity-card"
    >
      {/* Screen-reader & test accessible QR token without cluttering the QR badge */}
      <Text
        style={styles.visuallyHidden}
        numberOfLines={1}
        testID="qr-token-text"
      >
        {profile.qrToken}
      </Text>

      <CurvedHeroHeader>
        <View style={styles.heroCenter}>
          <Text style={styles.heroTopLabel}>Profile</Text>
          <View style={styles.avatarRing} accessibilityElementsHidden>
            <Text style={styles.avatarLetter}>{initial}</Text>
          </View>
          <Text style={styles.heroName}>{profile.fullName}</Text>
          <Text style={styles.heroEmail}>{profile.email}</Text>
        </View>
      </CurvedHeroHeader>

      <View style={styles.bodyColumn}>
        <StatStripCard items={statItems} style={styles.statOverlap} />

        <View style={styles.passCard}>
          <View style={styles.passHeader}>
            <View style={styles.passHeaderText}>
              <Text style={styles.passMicroLabel}>PERMANENT QR PASS</Text>
              <Text style={styles.passSubLabel}>
                {passMode === '3d'
                  ? 'Drag to swing · Tap 3D badge to flip'
                  : 'Lightweight 2D pass · Optimized for any device'}
              </Text>
            </View>
            <View style={styles.verifiedPill}>
              <Text style={styles.verifiedPillText}>OFFLINE READY</Text>
            </View>
          </View>

          <SegmentedControl
            value={passMode}
            onChange={handleChangePassMode}
            options={[
              { id: '2d', label: '2D Card', testID: 'pass-mode-2d' },
              { id: '3d', label: '3D Lanyard', testID: 'pass-mode-3d' },
            ]}
          />

          {passMode === '3d' ? (
            <View
              style={styles.lanyardStage}
              onTouchStart={() => setLanyardDragging(true)}
              onTouchEnd={() => setLanyardDragging(false)}
              onTouchCancel={() => setLanyardDragging(false)}
              testID="lanyard-stage"
            >
              {!fullScreen ? (
                <Lanyard
                  ref={inlineLanyardRef}
                  fullName={profile.fullName}
                  email={profile.email}
                  role={profile.role}
                  qrToken={profile.qrToken}
                  orientation="portrait"
                  finish="glossy"
                  cornerRadius={0.3}
                  size={0.72}
                  anchor="center"
                  strapLength={0.34}
                  strapWidth={0.68}
                  metal="gold"
                  gravity={1}
                  damping={0.5}
                  elasticity={0.5}
                  breeze={0.45}
                  intro
                  onFlipChange={setFlipped}
                  onDragChange={setLanyardDragging}
                  style={styles.lanyardCanvas}
                  testID="lanyard-interactive"
                />
              ) : null}
            </View>
          ) : (
            <FlatDigitalPassCard profile={profile} flipped={flipped} />
          )}

          <View style={styles.perforationRule} accessibilityElementsHidden />

          <View style={styles.lanyardActions}>
            <AnimatedPressable
              containerStyle={styles.actionFlex}
              style={({ pressed }) => [
                styles.utilityButton,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={handleFlipPress}
              accessibilityRole="button"
              accessibilityState={{ expanded: flipped }}
              testID="lanyard-flip-button"
            >
              <FlipIcon size={15} color={CCS_CREST_COLORS.heroBlue} />
              <Text style={styles.utilityButtonText}>
                {flipped ? 'Show QR' : 'Flip card'}
              </Text>
            </AnimatedPressable>

            <AnimatedPressable
              containerStyle={styles.actionFlex}
              style={({ pressed }) => [
                styles.utilityButton,
                maxBrightness && styles.utilityButtonActive,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => void handleToggleBrightness()}
              accessibilityRole="button"
              accessibilityState={{ selected: maxBrightness }}
              testID="lanyard-brightness-button"
            >
              <SunIcon
                size={15}
                color={
                  maxBrightness
                    ? CCS_CREST_COLORS.paperWhite
                    : CCS_CREST_COLORS.heroBlue
                }
              />
              <Text
                style={[
                  styles.utilityButtonText,
                  maxBrightness && styles.utilityButtonTextActive,
                ]}
              >
                {maxBrightness ? 'Max brightness on' : 'Max brightness'}
              </Text>
            </AnimatedPressable>
          </View>

          <AnimatedPressable
            containerStyle={styles.fullWidth}
            style={({ pressed }) => [
              styles.fullScreenButton,
              pressed && styles.fullScreenButtonPressed,
            ]}
            onPress={() => {
              setLanyardDragging(false);
              setFullScreen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Show ID pass in full screen"
            testID="pass-fullscreen-button"
          >
            <ExpandIcon size={16} color={CCS_CREST_COLORS.paperWhite} />
            <Text style={styles.fullScreenButtonText}>Show Full Screen</Text>
          </AnimatedPressable>
        </View>

        {onNavigateTab ? (
          <View style={styles.menuStack}>
            <AnimatedPressable
              scaleTo={0.985}
              style={({ pressed }) => [
                styles.menuCard,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => onNavigateTab('events')}
              accessibilityRole="button"
            >
              <View style={styles.menuIconTile}>
                <EventsIcon size={18} color={CCS_CREST_COLORS.heroBlue} />
              </View>
              <Text style={styles.menuLabel}>My Events</Text>
              <ChevronIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
            </AnimatedPressable>

            <AnimatedPressable
              scaleTo={0.985}
              style={({ pressed }) => [
                styles.menuCard,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => onNavigateTab('keys')}
              accessibilityRole="button"
            >
              <View style={styles.menuIconTile}>
                <KeyIcon size={18} color={CCS_CREST_COLORS.heroBlue} />
              </View>
              <Text style={styles.menuLabel}>GMetrix Keys & Alerts</Text>
              <ChevronIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
            </AnimatedPressable>

            <AnimatedPressable
              scaleTo={0.985}
              style={({ pressed }) => [
                styles.menuCard,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => onNavigateTab('feed')}
              accessibilityRole="button"
            >
              <View style={styles.menuIconTile}>
                <BellIcon size={18} color={CCS_CREST_COLORS.heroBlue} />
              </View>
              <Text style={styles.menuLabel}>Announcements</Text>
              <ChevronIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
            </AnimatedPressable>
          </View>
        ) : null}

        {errorMessage ? (
          <View
            style={styles.errorBanner}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Text style={styles.error} testID="error-text">
              {errorMessage}
            </Text>
          </View>
        ) : null}

        <AnimatedPressable
          containerStyle={styles.fullWidth}
          style={({ pressed }) => [
            styles.signOutButton,
            pressed && styles.signOutButtonPressed,
            busy && styles.buttonDisabled,
          ]}
          onPress={onSignOut}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          testID="signout-button"
        >
          <LogOutIcon size={16} color={CCS_CREST_COLORS.absentCrimson} />
          <Text style={styles.signOutButtonText}>
            {busy ? 'Signing out...' : 'Sign Out'}
          </Text>
        </AnimatedPressable>
      </View>

      <Modal
        visible={fullScreen}
        animationType="slide"
        presentationStyle="fullScreen"
        statusBarTranslucent
        onRequestClose={() => setFullScreen(false)}
      >
        <View style={styles.modalScreen} testID="pass-fullscreen-modal">
          <CurvedHeroHeader compact>
            <View style={styles.modalHeaderRow}>
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.modalCloseButton,
                  pressed && styles.utilityButtonPressed,
                ]}
                onPress={() => setFullScreen(false)}
                accessibilityRole="button"
                accessibilityLabel="Close full screen pass"
                testID="pass-fullscreen-close-button"
              >
                <CloseIcon size={18} color={CCS_CREST_COLORS.paperWhite} />
              </AnimatedPressable>
              <View style={styles.modalHeaderCenter}>
                <Text style={styles.modalTitle}>Digital ID Pass</Text>
                <Text style={styles.modalSubtitle} numberOfLines={1}>
                  {profile.fullName}
                </Text>
              </View>
              <View style={styles.modalHeaderSpacer} />
            </View>
          </CurvedHeroHeader>

          <View style={styles.modalBody}>
            <View style={styles.modalModeWrap}>
              <SegmentedControl
                value={passMode}
                onChange={handleChangePassMode}
                options={[
                  {
                    id: '2d',
                    label: '2D Card',
                    testID: 'modal-pass-mode-2d',
                  },
                  {
                    id: '3d',
                    label: '3D Lanyard',
                    testID: 'modal-pass-mode-3d',
                  },
                ]}
              />
            </View>

            <View style={styles.modalStage}>
              {passMode === '3d' ? (
                <Lanyard
                  ref={fullScreenLanyardRef}
                  fullName={profile.fullName}
                  email={profile.email}
                  role={profile.role}
                  qrToken={profile.qrToken}
                  orientation="portrait"
                  finish="glossy"
                  cornerRadius={0.3}
                  size={0.78}
                  anchor="center"
                  strapLength={0.34}
                  strapWidth={0.68}
                  metal="gold"
                  gravity={1}
                  damping={0.5}
                  elasticity={0.5}
                  breeze={0.45}
                  intro
                  onFlipChange={setFlipped}
                  style={styles.lanyardCanvas}
                  testID="lanyard-fullscreen-interactive"
                />
              ) : (
                <ScrollView
                  contentContainerStyle={styles.modal2dScroll}
                  showsVerticalScrollIndicator={false}
                >
                  <FlatDigitalPassCard
                    profile={profile}
                    flipped={flipped}
                    large
                  />
                </ScrollView>
              )}
            </View>

            <View style={styles.modalFooter}>
              <View style={styles.lanyardActions}>
                <AnimatedPressable
                  containerStyle={styles.actionFlex}
                  style={({ pressed }) => [
                    styles.utilityButton,
                    pressed && styles.utilityButtonPressed,
                  ]}
                  onPress={handleFlipPress}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: flipped }}
                  testID="modal-lanyard-flip-button"
                >
                  <FlipIcon size={15} color={CCS_CREST_COLORS.heroBlue} />
                  <Text style={styles.utilityButtonText}>
                    {flipped ? 'Show QR' : 'Flip card'}
                  </Text>
                </AnimatedPressable>

                <AnimatedPressable
                  containerStyle={styles.actionFlex}
                  style={({ pressed }) => [
                    styles.utilityButton,
                    maxBrightness && styles.utilityButtonActive,
                    pressed && styles.utilityButtonPressed,
                  ]}
                  onPress={() => void handleToggleBrightness()}
                  accessibilityRole="button"
                  accessibilityState={{ selected: maxBrightness }}
                  testID="modal-lanyard-brightness-button"
                >
                  <SunIcon
                    size={15}
                    color={
                      maxBrightness
                        ? CCS_CREST_COLORS.paperWhite
                        : CCS_CREST_COLORS.heroBlue
                    }
                  />
                  <Text
                    style={[
                      styles.utilityButtonText,
                      maxBrightness && styles.utilityButtonTextActive,
                    ]}
                  >
                    {maxBrightness ? 'Max brightness on' : 'Max brightness'}
                  </Text>
                </AnimatedPressable>
              </View>
            </View>
          </View>
        </View>
      </Modal>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  screen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
  },
  scrollContent: {
    paddingBottom: CCS_CREST_SPACING.xxxl,
  },
  visuallyHidden: {
    position: 'absolute',
    width: 1,
    height: 1,
    overflow: 'hidden',
    left: -9999,
  },
  heroCenter: {
    alignItems: 'center',
    gap: 6,
  },
  heroTopLabel: {
    fontSize: 14,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.9)',
    marginBottom: 6,
  },
  avatarRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderWidth: 2,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  avatarLetter: {
    fontSize: 28,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
  },
  heroName: {
    fontSize: 22,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
    textAlign: 'center',
  },
  heroEmail: {
    fontSize: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.82)',
    textAlign: 'center',
  },
  bodyColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.md,
  },
  statOverlap: {
    marginTop: -22,
  },
  passCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  passHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  passHeaderText: {
    flex: 1,
  },
  passMicroLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
  },
  passSubLabel: {
    fontSize: 12,
    color: CCS_CREST_COLORS.inkSecondary,
    marginTop: 2,
  },
  verifiedPill: {
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  verifiedPillText: {
    fontSize: 10.5,
    fontWeight: '800',
    color: CCS_CREST_COLORS.presentEmerald,
    letterSpacing: 0.4,
  },
  lanyardStage: {
    width: '100%',
    height: 360,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.inputBg,
    overflow: 'hidden',
  },
  lanyardCanvas: {
    flex: 1,
    height: '100%',
  },
  flatPassCard: {
    width: '100%',
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    overflow: 'hidden',
  },
  flatPassCardLarge: {
    ...CCS_CREST_SHADOWS.floating,
  },
  flatPassHeader: {
    backgroundColor: CCS_CREST_COLORS.crestNavy,
    padding: CCS_CREST_SPACING.lg,
    gap: 4,
  },
  crestAccentBar: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: 4,
  },
  crestCyanBar: {
    width: 32,
    height: 3.5,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.shieldCyan,
  },
  crestGoldBar: {
    width: 18,
    height: 3.5,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.laurelGold,
  },
  flatPassBrandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  flatPassBrand: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.9,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  flatPassRolePill: {
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  flatPassRoleText: {
    fontSize: 10,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
    letterSpacing: 0.5,
  },
  flatPassName: {
    fontSize: 19,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
  },
  flatPassEmail: {
    fontSize: 12.5,
    color: 'rgba(255, 255, 255, 0.82)',
  },
  flatPassBody: {
    padding: CCS_CREST_SPACING.xl,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 260,
  },
  flatQrWrap: {
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  qrFrame: {
    padding: CCS_CREST_SPACING.md,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
  },
  flatQrCaption: {
    fontSize: 12.5,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
    textAlign: 'center',
  },
  flatPassBack: {
    width: '100%',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  flatBackIconTile: {
    width: 50,
    height: 50,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flatBackTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  flatBackCopy: {
    fontSize: 13.5,
    lineHeight: 20,
    color: CCS_CREST_COLORS.inkSecondary,
    textAlign: 'center',
  },
  flatBackMetaGrid: {
    width: '100%',
    flexDirection: 'row',
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    paddingTop: CCS_CREST_SPACING.md,
    marginTop: CCS_CREST_SPACING.xs,
    gap: CCS_CREST_SPACING.sm,
  },
  flatBackMetaCell: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  flatMetaMicro: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    fontSize: 10,
    color: CCS_CREST_COLORS.inkMuted,
  },
  flatMetaValue: {
    fontSize: 12,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
    textAlign: 'center',
  },
  perforationRule: {
    borderTopWidth: 1,
    borderStyle: 'dashed',
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
  },
  lanyardActions: {
    width: '100%',
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  actionFlex: {
    flex: 1,
  },
  utilityButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    minHeight: 46,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    paddingHorizontal: CCS_CREST_SPACING.md,
  },
  utilityButtonActive: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
  },
  utilityButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  utilityButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.heroBlue,
  },
  utilityButtonTextActive: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  fullScreenButton: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: CCS_CREST_SPACING.sm,
    minHeight: CCS_CREST_SIZES.primaryButtonHeight,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  fullScreenButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  fullScreenButtonText: {
    fontSize: 14.5,
    fontWeight: '700',
    color: CCS_CREST_COLORS.paperWhite,
  },
  menuStack: {
    gap: CCS_CREST_SPACING.sm,
  },
  menuCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    minHeight: 62,
    ...CCS_CREST_SHADOWS.card,
  },
  menuIconTile: {
    width: 40,
    height: 40,
    borderRadius: CCS_CREST_RADII.sm,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  menuLabel: {
    flex: 1,
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  errorBanner: {
    width: '100%',
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    padding: CCS_CREST_SPACING.md,
  },
  error: {
    ...CCS_CREST_TYPOGRAPHY.label,
    color: CCS_CREST_COLORS.absentCrimson,
  },
  fullWidth: {
    width: '100%',
  },
  signOutButton: {
    width: '100%',
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
    backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
    borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    borderWidth: 1,
    minHeight: CCS_CREST_SIZES.primaryButtonHeight,
    borderRadius: CCS_CREST_RADII.lg,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: CCS_CREST_SPACING.lg,
  },
  signOutButtonPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  signOutButtonText: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.absentCrimson,
  },
  modalScreen: {
    flex: 1,
    backgroundColor: CCS_CREST_COLORS.crestCanvas,
  },
  modalHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.md,
  },
  modalCloseButton: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.heroFrostBorder,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHeaderCenter: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  modalTitle: {
    fontSize: 17,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
  },
  modalSubtitle: {
    fontSize: 12.5,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.84)',
  },
  modalHeaderSpacer: {
    width: 42,
  },
  modalBody: {
    flex: 1,
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingTop: CCS_CREST_SPACING.lg,
    paddingBottom: CCS_CREST_SAFE_AREA.bottom + CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.md,
  },
  modalModeWrap: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: 6,
    ...CCS_CREST_SHADOWS.card,
  },
  modalStage: {
    flex: 1,
    borderRadius: CCS_CREST_RADII.xl,
    overflow: 'hidden',
  },
  modal2dScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: CCS_CREST_SPACING.sm,
  },
  modalFooter: {
    paddingTop: CCS_CREST_SPACING.xs,
  },
});
