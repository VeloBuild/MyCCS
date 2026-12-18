import { memo, useCallback, useMemo, useState } from 'react';
import { FlatList, Image, StyleSheet, Text, View } from 'react-native';
import type { Organization, OrgMembership } from '../../shared/core-schema';
import {
  buildOrganizationTree,
  getMembershipForOrg,
  getOrgInitials,
  type OrganizationTreeNode,
} from '../../shared/dept-org';
import { ChevronIcon, OrgsIcon, ShieldIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { buildRefreshControl, SearchField } from './UiPrimitives';
import {
  type CcsCrestPalette,
  useAppPreferences,
} from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface OrgDirectoryViewProps {
  organizations: readonly Organization[];
  memberships: readonly OrgMembership[];
  onSelectOrg: (orgId: string) => void;
  onOpenDepartment?: () => void;
  refreshing?: boolean;
  onRefresh?: () => void;
}

interface MembershipBadgeConfig {
  label: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
}

export function resolveMembershipBadge(
  membership: OrgMembership | null,
  palette: CcsCrestPalette = CCS_CREST_COLORS,
  isDark = false
): MembershipBadgeConfig | null {
  if (!membership) {
    return null;
  }

  if (membership.status === 'pending') {
    return {
      label: 'Pending',
      backgroundColor: palette.laurelGoldSoft,
      textColor: palette.laurelGoldInk,
      borderColor: palette.laurelGoldBorder,
    };
  }

  if (membership.status === 'rejected') {
    return {
      label: 'Rejected',
      backgroundColor: palette.absentCrimsonSoft,
      textColor: palette.absentCrimson,
      borderColor: palette.absentCrimsonBorder,
    };
  }

  if (membership.role === 'officer') {
    return {
      label: 'Officer',
      backgroundColor: palette.circuitTint,
      textColor: isDark ? palette.circuitBlue : palette.heroBlue,
      borderColor: palette.circuitBorder,
    };
  }

  return {
    label: 'Member',
    backgroundColor: palette.presentEmeraldSoft,
    textColor: palette.presentEmerald,
    borderColor: palette.presentEmeraldBorder,
  };
}

const OrgRow = memo(function OrgRow({
  org,
  membership,
  isSubOrg,
  onSelectOrg,
}: {
  org: Organization;
  membership: OrgMembership | null;
  isSubOrg: boolean;
  onSelectOrg: (orgId: string) => void;
}) {
  const { colors, isDark } = useAppPreferences();
  const badge = resolveMembershipBadge(membership, colors, isDark);
  const accentColor = colors.primaryActionBg;

  return (
    <AnimatedPressable
      scaleTo={0.985}
      style={({ pressed }) => [
        styles.orgRow,
        pressed && styles.orgRowPressed,
      ]}
      onPress={() => onSelectOrg(org.id)}
      accessibilityRole="button"
      testID={`org-row-${org.id}`}
    >
      {org.logo_url ? (
        <Image
          source={{ uri: org.logo_url }}
          style={[styles.logoImage, { borderColor: colors.crestRule }]}
          accessible
          alt={`${org.name} logo`}
          accessibilityLabel={`${org.name} logo`}
          testID={`org-logo-image-${org.id}`}
        />
      ) : (
        <View
          style={[
            styles.monogramBadge,
            styles.mainOrgMonogram,
            {
              backgroundColor: isDark ? colors.crestNavy : colors.heroBlue,
            },
          ]}
          testID={`org-monogram-${org.id}`}
        >
          <Text
            style={[
              styles.monogramText,
              styles.mainOrgMonogramText,
            ]}
          >
            {getOrgInitials(org.name)}
          </Text>
        </View>
      )}

      <View style={styles.orgMeta}>
        <View style={styles.titleRow}>
          <Text style={[styles.orgName, { color: colors.inkPrimary }]}>
            {org.name}
          </Text>
          {badge ? (
            <View
              style={[
                styles.membershipBadge,
                {
                  backgroundColor: badge.backgroundColor,
                  borderColor: badge.borderColor,
                },
              ]}
              testID={`org-membership-badge-${org.id}`}
            >
              <Text
                style={[styles.membershipBadgeText, { color: badge.textColor }]}
              >
                {badge.label}
              </Text>
            </View>
          ) : null}
        </View>
        <Text style={[styles.tierLabel, { color: colors.inkMuted }]}>
          {isSubOrg ? 'Sub-organization' : 'Main organization'}
        </Text>
        {org.details.trim().length > 0 ? (
          <Text
            style={[styles.detailsPreview, { color: colors.inkSecondary }]}
            numberOfLines={2}
          >
            {org.details}
          </Text>
        ) : null}
      </View>
      <View style={styles.chevronWrap} accessibilityElementsHidden>
        <ChevronIcon size={16} color={colors.inkMuted} />
      </View>
    </AnimatedPressable>
  );
});

const OrgGroupRow = memo(function OrgGroupRow({
  node,
  memberships,
  onSelectOrg,
}: {
  node: OrganizationTreeNode;
  memberships: readonly OrgMembership[];
  onSelectOrg: (orgId: string) => void;
}) {
  const { colors } = useAppPreferences();
  const cardSurfaceStyle = {
    backgroundColor: colors.cardSurface,
    borderColor: colors.cardSurfaceBorder,
  };

  return (
    <View style={styles.orgGroup}>
      <View
        style={[styles.card, cardSurfaceStyle]}
        testID={`org-tree-group-${node.org.id}`}
      >
        <OrgRow
          org={node.org}
          membership={getMembershipForOrg(memberships, node.org.id)}
          isSubOrg={false}
          onSelectOrg={onSelectOrg}
        />
      </View>
      {node.subOrgs.length > 0 ? (
        <View
          style={styles.groupDivider}
          accessible
          accessibilityRole="header"
          accessibilityLabel={`${node.org.name} sub-organizations`}
          testID={`org-divider-${node.org.id}`}
        >
          <View
            style={[
              styles.groupDividerLine,
              { backgroundColor: colors.crestRuleStrong },
            ]}
          />
          <Text
            style={[styles.groupDividerLabel, { color: colors.inkSecondary }]}
          >
            {`SUB-ORGANIZATIONS · ${node.subOrgs.length}`}
          </Text>
          <View
            style={[
              styles.groupDividerLine,
              { backgroundColor: colors.crestRuleStrong },
            ]}
          />
        </View>
      ) : null}
      {node.subOrgs.map((subOrg) => (
        <View key={subOrg.id} style={[styles.card, cardSurfaceStyle]}>
          <OrgRow
            org={subOrg}
            membership={getMembershipForOrg(memberships, subOrg.id)}
            isSubOrg
            onSelectOrg={onSelectOrg}
          />
        </View>
      ))}
    </View>
  );
});

const OrgGroupSeparator = memo(function OrgGroupSeparator() {
  return <View style={styles.orgGroupGap} />;
});

const OrgDirectoryEmptyState = memo(function OrgDirectoryEmptyState() {
  const { colors } = useAppPreferences();
  return (
    <View
      style={[
        styles.emptyCard,
        {
          backgroundColor: colors.cardSurface,
          borderColor: colors.cardSurfaceBorder,
        },
      ]}
      testID="org-directory-empty"
    >
      <View
        style={[styles.emptyIconCircle, { backgroundColor: colors.circuitTint }]}
        accessibilityElementsHidden
      >
        <OrgsIcon size={22} color={colors.primaryActionBg} />
      </View>
      <Text style={[styles.emptyText, { color: colors.inkMuted }]}>
        No active organizations found.
      </Text>
    </View>
  );
});

// Virtualization tuning: render the first batch of org groups up front and
// mount the rest while scrolling long directories.
const DIRECTORY_INITIAL_NUM_TO_RENDER = 12;

export function OrgDirectoryView({
  organizations,
  memberships,
  onSelectOrg,
  onOpenDepartment,
  refreshing = false,
  onRefresh,
}: OrgDirectoryViewProps) {
  const { colors } = useAppPreferences();
  const [query, setQuery] = useState('');
  const cardSurfaceStyle = {
    backgroundColor: colors.cardSurface,
    borderColor: colors.cardSurfaceBorder,
  };

  const tree = useMemo(() => {
    const fullTree = buildOrganizationTree(organizations);
    const q = query.trim().toLowerCase();
    if (q.length === 0) {
      return fullTree;
    }
    return fullTree
      .map((node) => {
        const parentMatches =
          node.org.name.toLowerCase().includes(q) ||
          node.org.details.toLowerCase().includes(q);
        const matchingSubs = node.subOrgs.filter(
          (sub) =>
            sub.name.toLowerCase().includes(q) ||
            sub.details.toLowerCase().includes(q)
        );
        if (parentMatches) {
          return node;
        }
        if (matchingSubs.length > 0) {
          return { ...node, subOrgs: matchingSubs };
        }
        return null;
      })
      .filter((entry): entry is NonNullable<typeof entry> => entry !== null);
  }, [organizations, query]);

  const renderOrgGroup = useCallback(
    ({ item }: { item: OrganizationTreeNode }) => (
      <OrgGroupRow
        node={item}
        memberships={memberships}
        onSelectOrg={onSelectOrg}
      />
    ),
    [memberships, onSelectOrg]
  );

  return (
    <FlatList
      style={{ backgroundColor: colors.crestCanvas }}
      data={tree}
      keyExtractor={(item) => item.org.id}
      renderItem={renderOrgGroup}
      ItemSeparatorComponent={OrgGroupSeparator}
      ListEmptyComponent={OrgDirectoryEmptyState}
      contentContainerStyle={[styles.content, styles.directoryColumn]}
      refreshControl={buildRefreshControl(refreshing, onRefresh)}
      removeClippedSubviews
      initialNumToRender={DIRECTORY_INITIAL_NUM_TO_RENDER}
      testID="org-directory-view"
      ListHeaderComponent={
        <View style={styles.directoryHeader}>
          {onOpenDepartment ? (
            <AnimatedPressable
              style={[styles.deptBannerCard, cardSurfaceStyle]}
              onPress={onOpenDepartment}
              accessibilityRole="button"
              accessibilityLabel="Open CCS Department info"
              testID="open-department-button"
            >
              <View
                style={[
                  styles.deptBannerIcon,
                  { backgroundColor: colors.circuitTint },
                ]}
                accessibilityElementsHidden
              >
                <ShieldIcon size={20} color={colors.primaryActionBg} />
              </View>
              <View style={styles.deptBannerTextCol}>
                <Text
                  style={[styles.deptBannerTitle, { color: colors.inkPrimary }]}
                >
                  CCS Department
                </Text>
                <Text
                  style={[styles.deptBannerSubtitle, { color: colors.inkMuted }]}
                >
                  Mission, vision, leadership & contacts
                </Text>
              </View>
              <View style={styles.chevronWrap} accessibilityElementsHidden>
                <ChevronIcon size={16} color={colors.inkMuted} />
              </View>
            </AnimatedPressable>
          ) : null}

          <View style={styles.searchGroup}>
            <SearchField
              value={query}
              onChangeText={setQuery}
              placeholder="Search CCS organizations..."
              testID="org-search-input"
            />
          </View>
        </View>
      }
    />
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingTop: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
  },
  directoryHeader: {
    gap: CCS_CREST_SPACING.md,
    paddingBottom: CCS_CREST_SPACING.md,
  },
  directoryColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
  },
  orgGroupGap: {
    height: CCS_CREST_SPACING.md,
  },
  searchGroup: {
    width: '100%',
  },
  deptBannerCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  deptBannerIcon: {
    width: 42,
    height: 42,
    borderRadius: 12,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  deptBannerTextCol: {
    flex: 1,
    gap: 2,
  },
  deptBannerTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  deptBannerSubtitle: {
    fontSize: 12.5,
    color: CCS_CREST_COLORS.inkMuted,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    overflow: 'hidden',
    ...CCS_CREST_SHADOWS.card,
  },
  emptyCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingVertical: CCS_CREST_SPACING.xxxl,
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    ...CCS_CREST_SHADOWS.card,
  },
  emptyIconCircle: {
    width: 50,
    height: 50,
    borderRadius: 25,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  orgRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.lg,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  orgRowPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  orgGroup: {
    gap: CCS_CREST_SPACING.sm,
  },
  groupDivider: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
  },
  groupDividerLine: {
    flex: 1,
    height: 2,
    borderRadius: 1,
  },
  groupDividerLabel: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  subOrgRow: {
    paddingVertical: CCS_CREST_SPACING.md,
  },
  logoImage: {
    width: 48,
    height: 48,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
  },
  monogramBadge: {
    width: 52,
    height: 52,
    borderRadius: CCS_CREST_RADII.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  mainOrgMonogram: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
  },
  subOrgMonogram: {
    backgroundColor: CCS_CREST_COLORS.circuitTint,
  },
  monogramText: {
    fontSize: 15,
    fontWeight: '800',
  },
  mainOrgMonogramText: {
    color: CCS_CREST_COLORS.paperWhite,
  },
  subOrgMonogramText: {
    color: CCS_CREST_COLORS.heroBlue,
  },
  orgMeta: {
    flex: 1,
    gap: 2,
  },
  chevronWrap: {
    paddingLeft: CCS_CREST_SPACING.xs,
    alignSelf: 'center',
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    justifyContent: 'center',
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  orgName: {
    ...CCS_CREST_TYPOGRAPHY.title,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  tierLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  detailsPreview: {
    fontSize: 13,
    lineHeight: 19,
    color: CCS_CREST_COLORS.inkSecondary,
    marginTop: 2,
  },
  membershipBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 0,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  membershipBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  emptyText: {
    textAlign: 'center',
    fontSize: 14,
    color: CCS_CREST_COLORS.inkMuted,
  },
});
