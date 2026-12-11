import { useEffect, useMemo } from 'react';
import {
  BackHandler,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import {
  ACCOUNT_DELETION_WEB_URL,
  PRIVACY_POLICY_DPO_EMAIL,
  PRIVACY_POLICY_JURISDICTION,
  PRIVACY_POLICY_LAST_UPDATED,
  PRIVACY_POLICY_SECTIONS,
  PRIVACY_POLICY_VERSION,
} from '../legal/privacyPolicyContent';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';
import { useSafeInsets } from '../theme/safeArea';
import { BackIcon, ShieldIcon } from './AppIcons';

export interface PrivacyPolicyViewProps {
  onBack: () => void;
  embeddedInHub?: boolean;
}

export function PrivacyPolicyView({
  onBack,
  embeddedInHub = false,
}: PrivacyPolicyViewProps) {
  const { colors, fontMultiplier, highContrast } = useAppPreferences();
  const safeInsets = useSafeInsets();
  const borderWidth = highContrast ? 2 : 0;

  useEffect(() => {
    if (typeof BackHandler?.addEventListener !== 'function') {
      return;
    }
    const subscription = BackHandler.addEventListener(
      'hardwareBackPress',
      () => {
        onBack();
        return true;
      }
    );
    return () => {
      subscription?.remove?.();
    };
  }, [onBack]);

  const scaled = useMemo(
    () => ({
      headline: Math.round(
        CCS_CREST_TYPOGRAPHY.headline.fontSize * fontMultiplier
      ),
      title: Math.round(CCS_CREST_TYPOGRAPHY.title.fontSize * fontMultiplier),
      body: Math.round(CCS_CREST_TYPOGRAPHY.body.fontSize * fontMultiplier),
      label: Math.round(CCS_CREST_TYPOGRAPHY.label.fontSize * fontMultiplier),
      micro: Math.round(
        CCS_CREST_TYPOGRAPHY.microLabel.fontSize * fontMultiplier
      ),
    }),
    [fontMultiplier]
  );

  return (
    <View
      style={[styles.root, { backgroundColor: colors.crestCanvas }]}
      testID="privacy-policy-view"
    >
      <View
        style={[
          styles.header,
          {
            backgroundColor: colors.paperWhite,
            borderBottomColor: colors.crestRule,
            borderBottomWidth: borderWidth,
            paddingTop: embeddedInHub
              ? CCS_CREST_SPACING.md
              : safeInsets.top + CCS_CREST_SPACING.md,
          },
        ]}
      >
        <Pressable
          onPress={onBack}
          accessibilityRole="button"
          accessibilityLabel="Close privacy policy"
          testID="privacy-policy-back-button"
          style={({ pressed }) => [
            styles.backButton,
            {
              backgroundColor: colors.slateWell,
              borderColor: colors.crestRule,
              borderWidth,
              opacity: pressed ? CCS_CREST_INTERACTION.pressedOpacity : 1,
            },
          ]}
        >
          <BackIcon size={20} color={colors.inkPrimary} />
        </Pressable>

        <View style={styles.headerTextWrap}>
          <Text
            style={[
              styles.headerTitle,
              { color: colors.inkPrimary, fontSize: scaled.headline },
            ]}
          >
            Privacy Policy
          </Text>
          <Text
            style={[
              styles.headerSubtitle,
              { color: colors.inkSecondary, fontSize: scaled.label },
            ]}
            testID="privacy-policy-version-label"
          >
            Version {PRIVACY_POLICY_VERSION} · Last Updated{' '}
            {PRIVACY_POLICY_LAST_UPDATED}
          </Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: embeddedInHub
              ? safeInsets.bottom +
                CCS_CREST_SIZES.floatingNavClearance +
                CCS_CREST_SPACING.md
              : safeInsets.bottom + CCS_CREST_SPACING.xxxl,
          },
        ]}
      >
        <View style={styles.contentColumn}>
          <View
            style={[
              styles.metaBanner,
              {
                backgroundColor: colors.circuitTint,
                borderColor: colors.circuitBorder,
                borderWidth: highContrast ? 2 : 1,
              },
            ]}
          >
            <View style={styles.metaRow}>
              <ShieldIcon size={16} color={colors.circuitBlue} />
              <Text
                style={[
                  styles.metaTitle,
                  { color: colors.circuitBlue, fontSize: scaled.micro },
                ]}
              >
                {PRIVACY_POLICY_JURISDICTION}
              </Text>
            </View>
            <Text
              selectable
              style={[
                styles.metaBody,
                { color: colors.inkSecondary, fontSize: scaled.label },
              ]}
            >
              Bundled for offline reading. DPO Contact:{' '}
              {PRIVACY_POLICY_DPO_EMAIL} · Web Deletion Portal:{' '}
              {ACCOUNT_DELETION_WEB_URL}
            </Text>
          </View>

          {PRIVACY_POLICY_SECTIONS.map((section) => (
            <View
              key={section.id}
              style={[
                styles.card,
                {
                  backgroundColor: colors.paperWhite,
                  borderColor: colors.crestRule,
                  borderWidth,
                },
              ]}
            >
              <Text
                style={[
                  styles.sectionTitle,
                  { color: colors.inkPrimary, fontSize: scaled.title },
                ]}
              >
                {section.title}
              </Text>

              {section.paragraphs.map((paragraph, index) => (
                <Text
                  key={`${section.id}-p-${index}`}
                  selectable
                  style={[
                    styles.bodyText,
                    { color: colors.inkSecondary, fontSize: scaled.body },
                  ]}
                >
                  {paragraph}
                </Text>
              ))}

              {section.bullets ? (
                <View style={styles.bulletList}>
                  {section.bullets.map((bullet, index) => (
                    <View
                      key={`${section.id}-b-${index}`}
                      style={styles.bulletRow}
                    >
                      <Text
                        style={[
                          styles.bulletDot,
                          { color: colors.circuitBlue, fontSize: scaled.body },
                        ]}
                      >
                        •
                      </Text>
                      <Text
                        selectable
                        style={[
                          styles.bulletText,
                          { color: colors.inkSecondary, fontSize: scaled.body },
                        ]}
                      >
                        {bullet}
                      </Text>
                    </View>
                  ))}
                </View>
              ) : null}
            </View>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
  },
  backButton: {
    width: CCS_CREST_SIZES.minTouchHeight,
    height: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: Math.round(CCS_CREST_SIZES.minTouchHeight / 2),
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTextWrap: {
    flex: 1,
    gap: 2,
  },
  headerTitle: {
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  headerSubtitle: {
    fontWeight: '500',
  },
  scrollContent: {
    padding: CCS_CREST_SPACING.lg,
    alignItems: 'center',
  },
  contentColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    gap: CCS_CREST_SPACING.md,
  },
  metaBanner: {
    borderRadius: CCS_CREST_RADII.lg,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.xs,
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.xs,
  },
  metaTitle: {
    flex: 1,
    fontWeight: '700',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  metaBody: {
    lineHeight: 19,
  },
  card: {
    borderRadius: 20,
    padding: CCS_CREST_SPACING.lg,
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  sectionTitle: {
    fontWeight: '700',
  },
  bodyText: {
    lineHeight: 21,
  },
  bulletList: {
    gap: CCS_CREST_SPACING.xs,
    paddingTop: 2,
  },
  bulletRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CCS_CREST_SPACING.sm,
  },
  bulletDot: {
    fontWeight: '700',
    lineHeight: 21,
  },
  bulletText: {
    flex: 1,
    lineHeight: 21,
  },
});
