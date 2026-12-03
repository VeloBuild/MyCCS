import { useMemo, useState } from 'react';
import { Image, ScrollView, StyleSheet, Text, View } from 'react-native';
import type { Organization, OrgMembership } from '../../shared/core-schema';
import {
  buildOrganizationTree,
  getMembershipForOrg,
  getOrgInitials,
} from '../../shared/dept-org';
import { ChevronIcon, OrgsIcon } from './AppIcons';
import { AnimatedPressable } from './MotionPrimitives';
import { SearchField } from './UiPrimitives';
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
}

interface MembershipBadgeConfig {
  label: string;
  backgroundColor: string;
  textColor: string;
  borderColor: string;
}

export function resolveMembershipBadge(
  membership: OrgMembership | null
): MembershipBadgeConfig | null {
  if (!membership) {
    return null;
  }

  if (membership.status === 'pending') {
    return {
      label: 'Pending',
      backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
      textColor: CCS_CREST_COLORS.laurelGoldInk,
      borderColor: CCS_CREST_COLORS.laurelGoldBorder,
    };
  }

  if (membership.status === 'rejected') {
    return {
      label: 'Rejected',
      backgroundColor: CCS_CREST_COLORS.absentCrimsonSoft,
      textColor: CCS_CREST_COLORS.absentCrimson,
      borderColor: CCS_CREST_COLORS.absentCrimsonBorder,
    };
  }

  if (membership.role === 'officer') {
    return {
      label: 'Officer',
      backgroundColor: CCS_CREST_COLORS.circuitTint,
      textColor: CCS_CREST_COLORS.heroBlue,
      borderColor: CCS_CREST_COLORS.circuitBorder,
    };
  }

  return {
    label: 'Member',
    backgroundColor: CCS_CREST_COLORS.presentEmeraldSoft,
    textColor: CCS_CREST_COLORS.presentEmerald,
    borderColor: CCS_CREST_COLORS.presentEmeraldBorder,
  };
}

function OrgRow({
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
  const badge = resolveMembershipBadge(membership);

  return (
    <AnimatedPressable
      scaleTo={0.985}
      style={({ pressed }) => [
        styles.orgRow,
        isSubOrg && styles.subOrgRow,
        pressed && styles.orgRowPressed,
      ]}
      onPress={() => onSelectOrg(org.id)}
      accessibilityRole="button"
      testID={`org-row-${org.id}`}
    >
      {org.logo_url ? (
        <Image
          source={{ uri: org.logo_url }}
          style={styles.logoImage}
          accessibilityLabel={`${org.name} logo`}
          testID={`org-logo-image-${org.id}`}
        />
      ) : (
        <View
          style={[
            styles.monogramBadge,
            isSubOrg ? styles.subOrgMonogram : styles.mainOrgMonogram,
          ]}
          testID={`org-monogram-${org.id}`}
        >
          <Text
            style={[
              styles.monogramText,
              isSubOrg ? styles.subOrgMonogramText : styles.mainOrgMonogramText,
            ]}
          >
            {getOrgInitials(org.name)}
          </Text>
        </View>
      )}

      <View style={styles.orgMeta}>
        <View style={styles.titleRow}>
          <Text style={styles.orgName}>{org.name}</Text>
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
        <Text style={styles.tierLabel}>
          {isSubOrg ? 'Sub-organization' : 'Main organization'}
        </Text>
        {org.details.trim().length > 0 ? (
          <Text style={styles.detailsPreview} numberOfLines={2}>
            {org.details}
          </Text>
        ) : null}
      </View>
      <View style={styles.chevronWrap} accessibilityElementsHidden>
        <ChevronIcon size={16} color={CCS_CREST_COLORS.inkMuted} />
      </View>
    </AnimatedPressable>
  );
}

export function OrgDirectoryView({
  organizations,
  memberships,
  onSelectOrg,
}: OrgDirectoryViewProps) {
  const [query, setQuery] = useState('');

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

  return (
    <ScrollView contentContainerStyle={styles.content} testID="org-directory-view">
      <View style={styles.innerColumn}>
        <View style={styles.searchCard}>
          <SearchField
            value={query}
            onChangeText={setQuery}
            placeholder="Search CCS organizations..."
            testID="org-search-input"
          />
        </View>

        {tree.length === 0 ? (
          <View style={styles.emptyCard} testID="org-directory-empty">
            <View style={styles.emptyIconCircle} accessibilityElementsHidden>
              <OrgsIcon size={22} color={CCS_CREST_COLORS.heroBlue} />
            </View>
            <Text style={styles.emptyText}>No active organizations found.</Text>
          </View>
        ) : (
          tree.map((node) => (
            <View
              key={node.org.id}
              style={styles.card}
              testID={`org-tree-group-${node.org.id}`}
            >
              <OrgRow
                org={node.org}
                membership={getMembershipForOrg(memberships, node.org.id)}
                isSubOrg={false}
                onSelectOrg={onSelectOrg}
              />
              {node.subOrgs.map((subOrg) => (
                <View key={subOrg.id} style={styles.subOrgWrapper}>
                  <OrgRow
                    org={subOrg}
                    membership={getMembershipForOrg(memberships, subOrg.id)}
                    isSubOrg
                    onSelectOrg={onSelectOrg}
                  />
                </View>
              ))}
            </View>
          ))
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingTop: CCS_CREST_SPACING.lg,
    paddingBottom: CCS_CREST_SPACING.xxxl,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  searchCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    overflow: 'hidden',
    ...CCS_CREST_SHADOWS.card,
  },
  emptyCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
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
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.lg,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
  },
  orgRowPressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  subOrgWrapper: {
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
    paddingLeft: CCS_CREST_SPACING.md,
  },
  subOrgRow: {
    borderLeftWidth: 2,
    borderLeftColor: CCS_CREST_COLORS.circuitBorder,
    paddingLeft: CCS_CREST_SPACING.md,
  },
  logoImage: {
    width: 48,
    height: 48,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
  },
  monogramBadge: {
    width: 48,
    height: 48,
    borderRadius: CCS_CREST_RADII.md,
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
    borderWidth: 1,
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
