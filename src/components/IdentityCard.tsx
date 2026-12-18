import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  KeyboardAvoidingView,
  Modal,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import * as Brightness from 'expo-brightness';
import type { PublicProfileDto } from '../../shared/auth';
import { SignupRequestSchema } from '../../shared/auth';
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
  PencilIcon,
  QrMatrixSvg,
  SettingsIcon,
  ShieldIcon,
  SunIcon,
} from './AppIcons';
import { Lanyard, type LanyardHandle } from './Lanyard';
import { AnimatedPressable } from './MotionPrimitives';
import { NotificationBellButton } from './NotificationBellButton';
import {
  buildRefreshControl,
  CurvedHeroHeader,
  SegmentedControl,
  StatStripCard,
} from './UiPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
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
  onUpdateProfileName?: (fullName: string) => Promise<PublicProfileDto>;
  stats?: IdentityHubStats;
  onNavigateTab?: (tab: MobileHubRoute['tab']) => void;
  onOpenNotifications?: () => void;
  onOpenSettings?: () => void;
  hideHeader?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  onCollapseChange?: (collapsed: boolean) => void;
}

const FullNameInputSchema = SignupRequestSchema.shape.fullName;

export function ProfileHeroContent({
  profile,
  onUpdateProfileName,
  unreadAlertsCount = 0,
  onOpenNotifications,
  onOpenSettings,
}: {
  profile: PublicProfileDto;
  onUpdateProfileName?: (fullName: string) => Promise<PublicProfileDto>;
  unreadAlertsCount?: number;
  onOpenNotifications?: () => void;
  onOpenSettings?: () => void;
}) {
  const { colors, isDark } = useAppPreferences();
  const accentColor = isDark ? colors.circuitBlue : colors.heroBlue;
  const initial = getProfileInitial(profile.fullName);
  const [editNameVisible, setEditNameVisible] = useState(false);
  const [nameDraft, setNameDraft] = useState('');
  const [nameBusy, setNameBusy] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);

  const closeEditName = () => {
    if (!nameBusy) {
      setEditNameVisible(false);
    }
  };

  const openEditName = () => {
    setNameDraft(profile.fullName);
    setNameError(null);
    setEditNameVisible(true);
  };

  const handleSaveName = async () => {
    if (!onUpdateProfileName || nameBusy) {
      return;
    }
    const parsed = FullNameInputSchema.safeParse(nameDraft);
    if (!parsed.success) {
      setNameError(
        parsed.error.issues[0]?.message ?? 'Please enter your full name.'
      );
      return;
    }
    if (parsed.data === profile.fullName) {
      setEditNameVisible(false);
      return;
    }
    setNameBusy(true);
    setNameError(null);
    try {
      await onUpdateProfileName(parsed.data);
      setEditNameVisible(false);
    } catch (err) {
      setNameError(
        formatUserFacingError(
          err,
          'We could not update your name. Please try again.'
        )
      );
    } finally {
      setNameBusy(false);
    }
  };

  return (
    <View style={styles.heroCenter}>
      <View style={styles.heroTopBarRow}>
        <View style={styles.heroTopBarSpacer} />
        <Text style={styles.heroTopLabel}>Profile</Text>
        <View style={styles.heroTopBarActions}>
          {onOpenNotifications ? (
            <NotificationBellButton
              unreadCount={unreadAlertsCount}
              active={false}
              variant="hero"
              onPress={onOpenNotifications}
              testID="header-notifications-bell"
            />
          ) : null}
          {onOpenSettings ? (
            <AnimatedPressable
              style={({ pressed }) => [
                styles.heroTopIconButton,
                pressed && styles.heroNameRowPressed,
              ]}
              haptic="selection"
              onPress={onOpenSettings}
              accessibilityRole="button"
              accessibilityLabel="Open settings"
              accessibilityHint="Opens appearance, accessibility, and account security settings"
              testID="header-settings-button"
            >
              <SettingsIcon size={18} color={CCS_CREST_COLORS.paperWhite} />
            </AnimatedPressable>
          ) : null}
        </View>
      </View>
      <View style={styles.avatarRing} accessibilityElementsHidden>
        <Text style={styles.avatarLetter}>{initial}</Text>
      </View>
      {onUpdateProfileName ? (
        <AnimatedPressable
          style={({ pressed }) => [
            styles.heroNameRow,
            pressed && styles.heroNameRowPressed,
          ]}
          onPress={openEditName}
          accessibilityRole="button"
          accessibilityLabel={`Edit name, currently ${profile.fullName}`}
          testID="profile-edit-name-button"
        >
          <Text style={styles.heroName} numberOfLines={2}>
            {profile.fullName}
          </Text>
          <View style={styles.heroNameEditBadge}>
            <PencilIcon size={13} color={CCS_CREST_COLORS.paperWhite} />
          </View>
        </AnimatedPressable>
      ) : (
        <Text style={styles.heroName} numberOfLines={2}>
          {profile.fullName}
        </Text>
      )}
      <Text style={styles.heroEmail}>{profile.email}</Text>

      <Modal
        visible={editNameVisible}
        transparent
        animationType="fade"
        statusBarTranslucent
        onRequestClose={closeEditName}
      >
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.editNameBackdrop}
        >
          <AnimatedPressable
            style={styles.editNameBackdropTouchable}
            onPress={closeEditName}
            accessibilityRole="button"
            accessibilityLabel="Close name editor"
            accessibilityElementsHidden
            importantForAccessibility="no-hide-descendants"
          >
            <View />
          </AnimatedPressable>
          <View
            style={[styles.editNameCard, { backgroundColor: colors.paperWhite }]}
            testID="edit-name-modal"
          >
            <Text style={[styles.editNameTitle, { color: colors.inkPrimary }]}>
              Edit name
            </Text>
            <Text
              style={[styles.editNameSubtitle, { color: colors.inkSecondary }]}
            >
              Shown on your profile and digital ID.
            </Text>
            <TextInput
              value={nameDraft}
              onChangeText={(next) => {
                setNameDraft(next);
                if (nameError) {
                  setNameError(null);
                }
              }}
              style={[
                styles.editNameInput,
                {
                  backgroundColor: colors.inputBg,
                  borderColor: nameError
                    ? colors.absentCrimson
                    : colors.crestRule,
                  color: colors.inkPrimary,
                },
              ]}
              placeholderTextColor={colors.inkMuted}
              editable={!nameBusy}
              maxLength={120}
              autoCapitalize="words"
              autoComplete="name"
              textContentType="name"
              returnKeyType="done"
              onSubmitEditing={() => void handleSaveName()}
              accessibilityLabel="Full name"
              testID="edit-name-input"
            />
            {nameError ? (
              <Text
                style={[styles.editNameError, { color: colors.absentCrimson }]}
                testID="edit-name-error"
              >
                {nameError}
              </Text>
            ) : null}
            <View style={styles.editNameActions}>
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.editNameSecondaryButton,
                  pressed && styles.utilityButtonPressed,
                ]}
                onPress={closeEditName}
                disabled={nameBusy}
                accessibilityRole="button"
                testID="edit-name-cancel-button"
              >
                <Text
                  style={[
                    styles.editNameCancelText,
                    { color: colors.inkSecondary },
                  ]}
                >
                  Cancel
                </Text>
              </AnimatedPressable>
              <AnimatedPressable
                style={({ pressed }) => [
                  styles.editNamePrimaryButton,
                  { backgroundColor: accentColor },
                  nameBusy && styles.editNameButtonDisabled,
                  pressed && !nameBusy && styles.utilityButtonPressed,
                ]}
                onPress={() => void handleSaveName()}
                disabled={nameBusy}
                accessibilityRole="button"
                accessibilityState={{ disabled: nameBusy }}
                testID="edit-name-save-button"
              >
                <Text
                  style={[
                    styles.editNameSaveText,
                    {
                      color: isDark
                        ? colors.auditoriumNavy
                        : colors.paperWhite,
                    },
                  ]}
                >
                  {nameBusy ? 'Saving…' : 'Save'}
                </Text>
              </AnimatedPressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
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
  const { colors, isDark } = useAppPreferences();
  const accentColor = isDark ? colors.circuitBlue : colors.heroBlue;
  const qrSize = large ? 228 : 188;
  const roleLabel = profile.role.toUpperCase();

  return (
    <View
      style={[
        styles.flatPassCard,
        { backgroundColor: colors.paperWhite, borderColor: colors.crestRule },
        large && styles.flatPassCardLarge,
      ]}
      testID={large ? 'pass-2d-fullscreen-card' : 'pass-2d-card'}
    >
      <View
        style={[
          styles.flatPassHeader,
          { backgroundColor: colors.crestNavy },
        ]}
      >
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
            <View
              style={[
                styles.flatBackIconTile,
                { backgroundColor: colors.circuitTint },
              ]}
              accessibilityElementsHidden
            >
              <ShieldIcon size={24} color={accentColor} />
            </View>
            <Text style={[styles.flatBackTitle, { color: colors.inkPrimary }]}>
              Personal Campus Pass
            </Text>
            <Text style={[styles.flatBackCopy, { color: colors.inkSecondary }]}>
              Your QR code stays private—your student ID and personal details
              are never stored inside the code.
            </Text>
            <View
              style={[
                styles.flatBackMetaGrid,
                { borderTopColor: colors.crestRule },
              ]}
            >
              <View style={styles.flatBackMetaCell}>
                <Text
                  style={[styles.flatMetaMicro, { color: colors.inkMuted }]}
                >
                  ROLE
                </Text>
                <Text
                  style={[styles.flatMetaValue, { color: colors.inkPrimary }]}
                >
                  {roleLabel}
                </Text>
              </View>
              <View style={styles.flatBackMetaCell}>
                <Text
                  style={[styles.flatMetaMicro, { color: colors.inkMuted }]}
                >
                  VIEW
                </Text>
                <Text
                  style={[styles.flatMetaValue, { color: colors.inkPrimary }]}
                >
                  Standard Card
                </Text>
              </View>
              <View style={styles.flatBackMetaCell}>
                <Text
                  style={[styles.flatMetaMicro, { color: colors.inkMuted }]}
                >
                  PRIVACY
                </Text>
                <Text
                  style={[styles.flatMetaValue, { color: colors.inkPrimary }]}
                >
                  Protected
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <View style={styles.flatQrWrap} testID="pass-2d-front">
            <View style={[styles.qrFrame, { borderColor: colors.crestRule }]}>
              <QrMatrixSvg token={profile.qrToken} size={qrSize} />
            </View>
            <Text style={[styles.flatQrCaption, { color: colors.inkMuted }]}>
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
  onUpdateProfileName,
  stats,
  onNavigateTab,
  onOpenNotifications,
  onOpenSettings,
  hideHeader = false,
  refreshing = false,
  onRefresh,
  onCollapseChange,
}: IdentityCardProps) {
  const { colors, isDark } = useAppPreferences();
  const accentColor = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionPressedBg = isDark
    ? colors.circuitBlueDeep
    : colors.heroBlueDeep;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const cardSurfaceStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRule,
  };
  const inlineLanyardRef = useRef<LanyardHandle | null>(null);
  const fullScreenLanyardRef = useRef<LanyardHandle | null>(null);
  const previousBrightnessRef = useRef<number | null>(null);
  const wasUsingSystemBrightnessRef = useRef<boolean>(false);
  const [passMode, setPassMode] = useState<PassRenderMode>('2d');
  const [fullScreen, setFullScreen] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [maxBrightness, setMaxBrightness] = useState(false);
  const [lanyardDragging, setLanyardDragging] = useState(false);
  const collapsedRef = useRef(false);
  const collapseCooldownRef = useRef(0);
  // Collapse once scrolled past the threshold; expand only when scrolled fully
  // back to the top. The collapse relayouts the scroll view (the header shrinks),
  // so ignore scroll events for the morph's duration to avoid a shrink/grow loop.
  const handleScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!onCollapseChange) {
      return;
    }
    const now = Date.now();
    if (now < collapseCooldownRef.current) {
      return;
    }
    const y = event.nativeEvent.contentOffset.y;
    const next = collapsedRef.current ? y > 2 : y > 40;
    if (next !== collapsedRef.current) {
      collapsedRef.current = next;
      collapseCooldownRef.current = now + 320;
      onCollapseChange(next);
    }
  };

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
        setMaxBrightness(true);
      } else {
        await restoreBrightness();
        setMaxBrightness(false);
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
        { value: stats.registeredEvents, label: 'Events', tone: 'success' as const },
        { value: stats.myOrgs, label: 'Orgs', tone: 'info' as const },
        { value: stats.unreadAlerts, label: 'Alerts', tone: 'warning' as const },
      ]
    : [
        { value: profile.role.toUpperCase(), label: 'Role' },
        { value: 'Offline', label: 'QR Pass' },
        { value: 'Verified', label: 'Status' },
      ];

  return (
    <ScrollView
      style={[
        styles.screen,
        { backgroundColor: hideHeader ? 'transparent' : colors.crestCanvas },
      ]}
      contentContainerStyle={[
        styles.scrollContent,
        hideHeader && styles.scrollContentEmbedded,
      ]}
      scrollEnabled={!lanyardDragging}
      refreshControl={buildRefreshControl(refreshing, onRefresh)}
      onScroll={onCollapseChange ? handleScroll : undefined}
      scrollEventThrottle={16}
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

      {!hideHeader ? (
        <CurvedHeroHeader>
          <ProfileHeroContent
            profile={profile}
            onUpdateProfileName={onUpdateProfileName}
            unreadAlertsCount={stats?.unreadAlerts ?? 0}
            onOpenNotifications={onOpenNotifications}
            onOpenSettings={onOpenSettings}
          />
        </CurvedHeroHeader>
      ) : null}

      <View style={styles.bodyColumn}>
        <StatStripCard
          items={statItems}
          style={hideHeader ? styles.statOverlapFlush : styles.statOverlap}
        />

        <View style={[styles.passCard, cardSurfaceStyle]}>
          <View style={styles.passHeader}>
            <View style={styles.passHeaderText}>
              <Text style={[styles.passMicroLabel, { color: colors.inkMuted }]}>
                PERMANENT QR PASS
              </Text>
              <Text
                style={[styles.passSubLabel, { color: colors.inkSecondary }]}
              >
                {passMode === '3d'
                  ? 'Drag to swing · Tap 3D badge to flip'
                  : 'Lightweight 2D pass · Optimized for any device'}
              </Text>
            </View>
            <View
              style={[
                styles.verifiedPill,
                { backgroundColor: colors.presentEmeraldSoft },
              ]}
            >
              <Text
                style={[
                  styles.verifiedPillText,
                  { color: colors.presentEmerald },
                ]}
              >
                OFFLINE READY
              </Text>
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
              style={[
                styles.lanyardStage,
                { backgroundColor: colors.inputBg },
              ]}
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

          <View
            style={[
              styles.perforationRule,
              { borderColor: colors.crestRuleStrong },
            ]}
            accessibilityElementsHidden
          />

          <View style={styles.lanyardActions}>
            <AnimatedPressable
              containerStyle={styles.actionFlex}
              style={({ pressed }) => [
                styles.utilityButton,
                { backgroundColor: colors.circuitTint },
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={handleFlipPress}
              accessibilityRole="button"
              accessibilityState={{ expanded: flipped }}
              testID="lanyard-flip-button"
            >
              <FlipIcon size={15} color={accentColor} />
              <Text style={[styles.utilityButtonText, { color: accentColor }]}>
                {flipped ? 'Show QR' : 'Flip card'}
              </Text>
            </AnimatedPressable>

            <AnimatedPressable
              containerStyle={styles.actionFlex}
              style={({ pressed }) => [
                styles.utilityButton,
                { backgroundColor: colors.circuitTint },
                maxBrightness && [
                  styles.utilityButtonActive,
                  { backgroundColor: primaryActionBg },
                ],
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => void handleToggleBrightness()}
              accessibilityRole="button"
              accessibilityState={{ selected: maxBrightness }}
              testID="lanyard-brightness-button"
            >
              <SunIcon
                size={15}
                color={maxBrightness ? primaryActionInk : accentColor}
              />
              <Text
                style={[
                  styles.utilityButtonText,
                  { color: accentColor },
                  maxBrightness && [
                    styles.utilityButtonTextActive,
                    { color: primaryActionInk },
                  ],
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
              { backgroundColor: primaryActionBg },
              pressed && [
                styles.fullScreenButtonPressed,
                { backgroundColor: primaryActionPressedBg },
              ],
            ]}
            onPress={() => {
              setLanyardDragging(false);
              setFullScreen(true);
            }}
            accessibilityRole="button"
            accessibilityLabel="Show ID pass in full screen"
            testID="pass-fullscreen-button"
          >
            <ExpandIcon size={16} color={primaryActionInk} />
            <Text
              style={[styles.fullScreenButtonText, { color: primaryActionInk }]}
            >
              Show Full Screen
            </Text>
          </AnimatedPressable>
        </View>

        {onNavigateTab ? (
          <View style={styles.menuStack}>
            <AnimatedPressable
              scaleTo={0.985}
              style={({ pressed }) => [
                styles.menuCard,
                cardSurfaceStyle,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => onNavigateTab('events')}
              accessibilityRole="button"
            >
              <View
                style={[
                  styles.menuIconTile,
                  { backgroundColor: colors.circuitTint },
                ]}
              >
                <EventsIcon size={18} color={accentColor} />
              </View>
              <Text style={[styles.menuLabel, { color: colors.inkPrimary }]}>
                My Events
              </Text>
              <ChevronIcon size={16} color={colors.inkMuted} />
            </AnimatedPressable>

            <AnimatedPressable
              scaleTo={0.985}
              style={({ pressed }) => [
                styles.menuCard,
                cardSurfaceStyle,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => onNavigateTab('keys')}
              accessibilityRole="button"
            >
              <View
                style={[
                  styles.menuIconTile,
                  { backgroundColor: colors.circuitTint },
                ]}
              >
                <KeyIcon size={18} color={accentColor} />
              </View>
              <Text style={[styles.menuLabel, { color: colors.inkPrimary }]}>
                Access Keys & Alerts
              </Text>
              <ChevronIcon size={16} color={colors.inkMuted} />
            </AnimatedPressable>

            <AnimatedPressable
              scaleTo={0.985}
              style={({ pressed }) => [
                styles.menuCard,
                cardSurfaceStyle,
                pressed && styles.utilityButtonPressed,
              ]}
              onPress={() => onNavigateTab('feed')}
              accessibilityRole="button"
            >
              <View
                style={[
                  styles.menuIconTile,
                  { backgroundColor: colors.circuitTint },
                ]}
              >
                <BellIcon size={18} color={accentColor} />
              </View>
              <Text style={[styles.menuLabel, { color: colors.inkPrimary }]}>
                Announcements
              </Text>
              <ChevronIcon size={16} color={colors.inkMuted} />
            </AnimatedPressable>

            {onOpenSettings ? (
              <AnimatedPressable
                scaleTo={0.985}
                style={({ pressed }) => [
                  styles.menuCard,
                  cardSurfaceStyle,
                  pressed && styles.utilityButtonPressed,
                ]}
                onPress={onOpenSettings}
                accessibilityRole="button"
                accessibilityLabel="Open settings and preferences"
                testID="profile-settings-button"
              >
                <View
                  style={[
                    styles.menuIconTile,
                    { backgroundColor: colors.circuitTint },
                  ]}
                >
                  <SettingsIcon size={18} color={accentColor} />
                </View>
                <Text style={[styles.menuLabel, { color: colors.inkPrimary }]}>
                  Settings & Preferences
                </Text>
                <ChevronIcon size={16} color={colors.inkMuted} />
              </AnimatedPressable>
            ) : null}
          </View>
        ) : null}

        {errorMessage ? (
          <View
            style={[
              styles.errorBanner,
              {
                backgroundColor: colors.absentCrimsonSoft,
                borderColor: colors.absentCrimsonBorder,
              },
            ]}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
          >
            <Text
              style={[styles.error, { color: colors.absentCrimson }]}
              testID="error-text"
            >
              {errorMessage}
            </Text>
          </View>
        ) : null}

        <AnimatedPressable
          containerStyle={styles.fullWidth}
          style={({ pressed }) => [
            styles.signOutButton,
            {
              backgroundColor: colors.absentCrimsonSoft,
              borderColor: colors.absentCrimsonBorder,
            },
            pressed && styles.signOutButtonPressed,
            busy && styles.buttonDisabled,
          ]}
          onPress={onSignOut}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          testID="signout-button"
        >
          <LogOutIcon size={16} color={colors.absentCrimson} />
          <Text
            style={[styles.signOutButtonText, { color: colors.absentCrimson }]}
          >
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
        <View
          style={[styles.modalScreen, { backgroundColor: colors.crestCanvas }]}
          testID="pass-fullscreen-modal"
        >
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
            <View style={[styles.modalModeWrap, cardSurfaceStyle]}>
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
                    { backgroundColor: colors.circuitTint },
                    pressed && styles.utilityButtonPressed,
                  ]}
                  onPress={handleFlipPress}
                  accessibilityRole="button"
                  accessibilityState={{ expanded: flipped }}
                  testID="modal-lanyard-flip-button"
                >
                  <FlipIcon size={15} color={accentColor} />
                  <Text
                    style={[styles.utilityButtonText, { color: accentColor }]}
                  >
                    {flipped ? 'Show QR' : 'Flip card'}
                  </Text>
                </AnimatedPressable>

                <AnimatedPressable
                  containerStyle={styles.actionFlex}
                  style={({ pressed }) => [
                    styles.utilityButton,
                    { backgroundColor: colors.circuitTint },
                    maxBrightness && [
                      styles.utilityButtonActive,
                      { backgroundColor: primaryActionBg },
                    ],
                    pressed && styles.utilityButtonPressed,
                  ]}
                  onPress={() => void handleToggleBrightness()}
                  accessibilityRole="button"
                  accessibilityState={{ selected: maxBrightness }}
                  testID="modal-lanyard-brightness-button"
                >
                  <SunIcon
                    size={15}
                    color={maxBrightness ? primaryActionInk : accentColor}
                  />
                  <Text
                    style={[
                      styles.utilityButtonText,
                      { color: accentColor },
                      maxBrightness && [
                        styles.utilityButtonTextActive,
                        { color: primaryActionInk },
                      ],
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
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
  },
  scrollContentEmbedded: {
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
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
  heroTopBarRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  heroTopBarSpacer: {
    width: 96,
  },
  heroTopBarActions: {
    width: 96,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    gap: CCS_CREST_SPACING.sm,
  },
  heroTopIconButton: {
    minWidth: CCS_CREST_SIZES.minTouchHeight,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: CCS_CREST_COLORS.heroFrostBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTopLabel: {
    fontSize: 15,
    fontWeight: '700',
    color: 'rgba(255, 255, 255, 0.94)',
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
  heroNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    minHeight: 48,
    paddingHorizontal: 10,
    borderRadius: 14,
  },
  heroNameRowPressed: {
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  heroNameEditBadge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroName: {
    fontSize: 22,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
    textAlign: 'center',
    flexShrink: 1,
  },
  editNameBackdrop: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: CCS_CREST_SPACING.xl,
    backgroundColor: 'rgba(8, 20, 38, 0.62)',
  },
  editNameBackdropTouchable: {
    ...StyleSheet.absoluteFill,
  },
  editNameCard: {
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  editNameTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  editNameSubtitle: {
    fontSize: 13,
    fontWeight: '500',
  },
  editNameInput: {
    minHeight: 48,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 16,
    fontWeight: '600',
  },
  editNameError: {
    fontSize: 13,
    fontWeight: '600',
  },
  editNameActions: {
    flexDirection: 'row',
    justifyContent: 'flex-end',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    marginTop: CCS_CREST_SPACING.xs,
  },
  editNameSecondaryButton: {
    minHeight: 48,
    paddingHorizontal: 16,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editNameCancelText: {
    fontSize: 15,
    fontWeight: '700',
  },
  editNamePrimaryButton: {
    minHeight: 48,
    paddingHorizontal: 20,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  editNameButtonDisabled: {
    opacity: 0.6,
  },
  editNameSaveText: {
    fontSize: 15,
    fontWeight: '800',
    color: CCS_CREST_COLORS.paperWhite,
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
  statOverlapFlush: {
    marginTop: 0,
  },
  passCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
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
    borderWidth: 0,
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
    borderWidth: 0,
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
    borderWidth: 0,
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
    borderWidth: 0,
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
    borderWidth: 0,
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
    borderWidth: 0,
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
    borderWidth: 0,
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
