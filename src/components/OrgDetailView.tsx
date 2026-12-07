import { useEffect, useRef, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  AnnouncementCreateInputSchema,
  canManageOrganization,
  canPublishAnnouncement,
  OrganizationUpdateInputSchema,
  type Announcement,
  type AnnouncementCreateInput,
  type Organization,
  type OrganizationUpdateInput,
  type OrgMembership,
  type OrgMembershipStatus,
  type RbacActor,
} from '../../shared/core-schema';
import {
  findOrganizationById,
  formatManilaDate,
  getMembershipForOrg,
  getOrganizationPosts,
  getOrgInitials,
  isAnnouncementExpired,
  parseOptionalExpiryInput,
  type OrgDetailPanel,
} from '../../shared/dept-org';
import {
  canManageOrgForms,
  type Form,
  type FormSchemaJson,
  type FormSubmission,
  type OrgMembershipApplication,
} from '../../shared/forms';
import type { CompressImageResponse } from '../../shared/media-upload';
import { BackIcon, ChevronIcon } from './AppIcons';
import { ConditionalFormBuilder } from './ConditionalFormBuilder';
import { ConditionalFormRenderer } from './ConditionalFormRenderer';
import { AnimatedPressable } from './MotionPrimitives';
import { OrgMembershipApplicationsPanel } from './OrgMembershipApplicationsPanel';
import { SwipeableActionRow } from './SwipeableActionRow';
import { canManageAnnouncement } from '../services/announcementActions';
import { buildRefreshControl } from './UiPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';
import { resolveMembershipBadge } from './OrgDirectoryView';

export interface OrgMembershipFormsBinding {
  form: Form | null;
  formResolved?: boolean;
  mySubmission: FormSubmission | null;
  applications: readonly OrgMembershipApplication[];
  loading: boolean;
  mutating: boolean;
  errorMessage: string | null;
  actionMessage: string | null;
  fieldErrors: Record<string, string>;
  onReload: () => Promise<void> | void;
  onLoadApplications: (status?: OrgMembershipStatus) => Promise<void> | void;
  onSaveForm: (input: {
    title: string;
    schema_json: FormSchemaJson;
    is_active: boolean;
    createNew?: boolean;
  }) => Promise<boolean> | Promise<void> | void;
  onSubmitApplication: (
    rawAnswers: Record<string, unknown>
  ) => Promise<boolean> | Promise<void> | void;
  onReviewApplication: (
    membershipId: string,
    status: 'approved' | 'rejected'
  ) => Promise<boolean> | Promise<void> | void;
  onClearMessages: () => void;
}

export interface OrgDetailViewProps {
  organization: Organization;
  allOrganizations: readonly Organization[];
  memberships: readonly OrgMembership[];
  announcements: readonly Announcement[];
  actor: RbacActor;
  panel: OrgDetailPanel;
  busy?: boolean;
  refreshing?: boolean;
  onRefresh?: () => void;
  postsLoading?: boolean;
  postsError?: string | null;
  now?: Date;
  onBack: () => void;
  onSelectOrg: (orgId: string) => void;
  onChangePanel: (panel: OrgDetailPanel) => void;
  onUpdateOrg: (
    organizationId: string,
    input: OrganizationUpdateInput
  ) => Promise<void>;
  onCreatePost: (input: AnnouncementCreateInput) => Promise<void>;
  onUploadMedia?: (
    organizationId: string,
    kind: 'logo' | 'cover',
    localUri: string
  ) => Promise<CompressImageResponse>;
  onArchivePost?: (post: Announcement) => void;
  onDeletePost?: (post: Announcement) => void;
  reduceMotion?: boolean;
  membershipForms?: OrgMembershipFormsBinding;
}

interface OrgEditPanelProps {
  organization: Organization;
  busy: boolean;
  onChangePanel: (panel: OrgDetailPanel) => void;
  onUpdateOrg: (
    organizationId: string,
    input: OrganizationUpdateInput
  ) => Promise<void>;
  onUploadMedia?: (
    organizationId: string,
    kind: 'logo' | 'cover',
    localUri: string
  ) => Promise<CompressImageResponse>;
}

function OrgEditPanel({
  organization,
  busy,
  onChangePanel,
  onUpdateOrg,
  onUploadMedia,
}: OrgEditPanelProps) {
  const { colors, isDark } = useAppPreferences();
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionPressedBg = isDark
    ? colors.circuitBlueDeep
    : colors.heroBlueDeep;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const inputThemeStyle = {
    backgroundColor: colors.inputBg,
    borderColor: colors.crestRuleStrong,
    color: colors.inkPrimary,
  };
  const secondaryBtnThemeStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRuleStrong,
  };
  const [name, setName] = useState(organization.name);
  const [details, setDetails] = useState(organization.details);
  const [coverLocalUri, setCoverLocalUri] = useState('');
  const [logoLocalUri, setLogoLocalUri] = useState('');
  const [editError, setEditError] = useState<string | null>(null);
  const [mediaStatus, setMediaStatus] = useState<string | null>(null);
  const [uploadingKind, setUploadingKind] = useState<'logo' | 'cover' | null>(
    null
  );

  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const controlsDisabled = busy || uploadingKind !== null;

  const handleSaveOrgDetails = async () => {
    if (controlsDisabled || submittingRef.current) {
      return;
    }

    setEditError(null);
    setMediaStatus(null);

    const parsed = OrganizationUpdateInputSchema.safeParse({
      name,
      details,
    });
    if (!parsed.success) {
      setEditError(
        parsed.error.issues[0]?.message ?? 'Invalid organization profile.'
      );
      return;
    }

    submittingRef.current = true;
    try {
      await onUpdateOrg(organization.id, parsed.data);
      if (mountedRef.current) {
        onChangePanel('posts');
      }
    } catch (err) {
      if (mountedRef.current) {
        setEditError(
          err instanceof Error ? err.message : 'Failed to update organization.'
        );
      }
    } finally {
      submittingRef.current = false;
    }
  };

  const handleUploadAsset = async (kind: 'cover' | 'logo') => {
    if (controlsDisabled || submittingRef.current) {
      return;
    }

    setEditError(null);
    setMediaStatus(null);

    if (!onUploadMedia) {
      setEditError('Image upload handler is unavailable.');
      return;
    }

    const rawUri = kind === 'cover' ? coverLocalUri : logoLocalUri;
    const trimmedUri = rawUri.trim();
    if (trimmedUri.length === 0) {
      setEditError(
        kind === 'cover'
          ? 'Enter a local cover image URI to upload.'
          : 'Enter a local logo image URI to upload.'
      );
      return;
    }

    submittingRef.current = true;
    setUploadingKind(kind);
    try {
      await onUploadMedia(organization.id, kind, trimmedUri);
      if (!mountedRef.current) {
        return;
      }
      if (kind === 'cover') {
        setCoverLocalUri('');
        setMediaStatus('Cover image compressed and updated.');
      } else {
        setLogoLocalUri('');
        setMediaStatus('Logo image compressed and updated.');
      }
    } catch (err) {
      if (mountedRef.current) {
        setEditError(
          err instanceof Error ? err.message : 'Failed to upload image.'
        );
      }
    } finally {
      submittingRef.current = false;
      if (mountedRef.current) {
        setUploadingKind(null);
      }
    }
  };

  return (
    <View
      style={[
        styles.sectionBlock,
        styles.sectionRule,
        { borderTopColor: colors.crestRule },
      ]}
      testID="org-edit-panel"
    >
      <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
        Customize Organization
      </Text>

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
        Organization Name
      </Text>
      <TextInput
        style={[styles.input, inputThemeStyle]}
        value={name}
        onChangeText={setName}
        placeholder="Organization name"
        placeholderTextColor={colors.inkMuted}
        testID="org-edit-name-input"
      />

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
        Details
      </Text>
      <TextInput
        style={[styles.input, styles.multilineInput, inputThemeStyle]}
        value={details}
        onChangeText={setDetails}
        multiline
        placeholder="Describe the organization's mission and activities"
        placeholderTextColor={colors.inkMuted}
        testID="org-edit-details-input"
      />

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
        Cover Image Local URI
      </Text>
      <View style={styles.uploadRow}>
        <TextInput
          style={[styles.input, styles.uploadInput, inputThemeStyle]}
          value={coverLocalUri}
          onChangeText={setCoverLocalUri}
          autoCapitalize="none"
          placeholder="file:///path/to/cover.jpg"
          placeholderTextColor={colors.inkMuted}
          testID="org-cover-uri-input"
        />
        <Pressable
          style={[styles.secondaryButton, secondaryBtnThemeStyle]}
          onPress={() => void handleUploadAsset('cover')}
          disabled={controlsDisabled}
          testID="org-upload-cover-button"
        >
          <Text
            style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
          >
            {uploadingKind === 'cover' ? 'Uploading...' : 'Upload Cover'}
          </Text>
        </Pressable>
      </View>

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
        Logo Image Local URI
      </Text>
      <View style={styles.uploadRow}>
        <TextInput
          style={[styles.input, styles.uploadInput, inputThemeStyle]}
          value={logoLocalUri}
          onChangeText={setLogoLocalUri}
          autoCapitalize="none"
          placeholder="file:///path/to/logo.png"
          placeholderTextColor={colors.inkMuted}
          testID="org-logo-uri-input"
        />
        <Pressable
          style={[styles.secondaryButton, secondaryBtnThemeStyle]}
          onPress={() => void handleUploadAsset('logo')}
          disabled={controlsDisabled}
          testID="org-upload-logo-button"
        >
          <Text
            style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
          >
            {uploadingKind === 'logo' ? 'Uploading...' : 'Upload Logo'}
          </Text>
        </Pressable>
      </View>

      {mediaStatus ? (
        <Text
          style={[styles.successText, { color: colors.presentEmerald }]}
          testID="org-media-status"
        >
          {mediaStatus}
        </Text>
      ) : null}

      {editError ? (
        <Text
          style={[styles.errorText, { color: colors.absentCrimson }]}
          testID="org-edit-error"
        >
          {editError}
        </Text>
      ) : null}

      <View style={styles.actionRow}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: primaryActionBg },
            pressed && [
              styles.primaryButtonPressed,
              { backgroundColor: primaryActionPressedBg },
            ],
            controlsDisabled && styles.buttonDisabled,
          ]}
          onPress={() => void handleSaveOrgDetails()}
          disabled={controlsDisabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: controlsDisabled }}
          testID="org-edit-save-button"
        >
          <Text style={[styles.primaryButtonText, { color: primaryActionInk }]}>
            Save Changes
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            secondaryBtnThemeStyle,
            pressed && styles.pressed,
            controlsDisabled && styles.buttonDisabled,
          ]}
          onPress={() => onChangePanel('posts')}
          disabled={controlsDisabled}
          accessibilityRole="button"
          accessibilityState={{ disabled: controlsDisabled }}
          testID="org-edit-cancel-button"
        >
          <Text
            style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
          >
            Cancel
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

interface OrgPostComposerProps {
  organizationId: string;
  busy: boolean;
  referenceNow: Date;
  onChangePanel: (panel: OrgDetailPanel) => void;
  onCreatePost: (input: AnnouncementCreateInput) => Promise<void>;
}

function OrgPostComposer({
  organizationId,
  busy,
  referenceNow,
  onChangePanel,
  onCreatePost,
}: OrgPostComposerProps) {
  const { colors, isDark } = useAppPreferences();
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionPressedBg = isDark
    ? colors.circuitBlueDeep
    : colors.heroBlueDeep;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const inputThemeStyle = {
    backgroundColor: colors.inputBg,
    borderColor: colors.crestRuleStrong,
    color: colors.inkPrimary,
  };
  const [postTitle, setPostTitle] = useState('');
  const [postContent, setPostContent] = useState('');
  const [postExpiresInput, setPostExpiresInput] = useState('');
  const [postError, setPostError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const handlePublishOrgPost = async () => {
    if (busy || submittingRef.current) {
      return;
    }

    setPostError(null);

    let expiresAt: string | null;
    try {
      expiresAt = parseOptionalExpiryInput(postExpiresInput);
    } catch (err) {
      setPostError(err instanceof Error ? err.message : 'Invalid expiration.');
      return;
    }

    if (expiresAt !== null && Date.parse(expiresAt) <= referenceNow.getTime()) {
      setPostError('Expiration date must be in the future.');
      return;
    }

    const parsed = AnnouncementCreateInputSchema.safeParse({
      organization_id: organizationId,
      title: postTitle,
      content: postContent,
      global_visibility: false,
      expires_at: expiresAt,
    });

    if (!parsed.success) {
      setPostError(parsed.error.issues[0]?.message ?? 'Invalid post fields.');
      return;
    }

    submittingRef.current = true;
    try {
      await onCreatePost(parsed.data);
      if (mountedRef.current) {
        setPostTitle('');
        setPostContent('');
        setPostExpiresInput('');
        onChangePanel('posts');
      }
    } catch (err) {
      if (mountedRef.current) {
        setPostError(
          err instanceof Error ? err.message : 'Failed to publish post.'
        );
      }
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <View
      style={[
        styles.sectionBlock,
        styles.sectionRule,
        { borderTopColor: colors.crestRule },
      ]}
      testID="org-new-post-panel"
    >
      <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
        New Organization Post
      </Text>

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>Title</Text>
      <TextInput
        style={[styles.input, inputThemeStyle]}
        value={postTitle}
        onChangeText={setPostTitle}
        placeholder="Post headline"
        placeholderTextColor={colors.inkMuted}
        testID="org-post-title-input"
      />

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
        Content
      </Text>
      <TextInput
        style={[styles.input, styles.multilineInput, inputThemeStyle]}
        value={postContent}
        onChangeText={setPostContent}
        multiline
        placeholder="Share an update with members..."
        placeholderTextColor={colors.inkMuted}
        testID="org-post-content-input"
      />

      <Text style={[styles.fieldLabel, { color: colors.inkMuted }]}>
        Expiration (optional)
      </Text>
      <TextInput
        style={[styles.input, inputThemeStyle]}
        value={postExpiresInput}
        onChangeText={setPostExpiresInput}
        autoCapitalize="none"
        placeholder="YYYY-MM-DD or ISO timestamp"
        placeholderTextColor={colors.inkMuted}
        testID="org-post-expires-input"
      />

      {postError ? (
        <Text
          style={[styles.errorText, { color: colors.absentCrimson }]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="org-post-error"
        >
          {postError}
        </Text>
      ) : null}

      <View style={styles.actionRow}>
        <Pressable
          style={({ pressed }) => [
            styles.primaryButton,
            { backgroundColor: primaryActionBg },
            pressed && [
              styles.primaryButtonPressed,
              { backgroundColor: primaryActionPressedBg },
            ],
            busy && styles.buttonDisabled,
          ]}
          onPress={() => void handlePublishOrgPost()}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          testID="org-post-publish-button"
        >
          <Text style={[styles.primaryButtonText, { color: primaryActionInk }]}>
            Publish Post
          </Text>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.secondaryButton,
            {
              backgroundColor: colors.paperWhite,
              borderColor: colors.crestRuleStrong,
            },
            pressed && styles.pressed,
            busy && styles.buttonDisabled,
          ]}
          onPress={() => onChangePanel('posts')}
          disabled={busy}
          accessibilityRole="button"
          accessibilityState={{ disabled: busy }}
          testID="org-post-cancel-button"
        >
          <Text
            style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}
          >
            Cancel
          </Text>
        </Pressable>
      </View>
    </View>
  );
}

export function OrgDetailView({
  organization,
  allOrganizations,
  memberships,
  announcements,
  actor,
  panel,
  busy = false,
  refreshing = false,
  onRefresh,
  postsLoading = false,
  postsError = null,
  now,
  onBack,
  onSelectOrg,
  onChangePanel,
  onUpdateOrg,
  onCreatePost,
  onUploadMedia,
  onArchivePost,
  onDeletePost,
  reduceMotion = false,
  membershipForms,
}: OrgDetailViewProps) {
  const { colors, isDark } = useAppPreferences();
  const primaryActionBg = isDark ? colors.circuitBlue : colors.heroBlue;
  const primaryActionPressedBg = isDark
    ? colors.circuitBlueDeep
    : colors.heroBlueDeep;
  const primaryActionInk = isDark ? '#081426' : CCS_CREST_COLORS.paperWhite;
  const sheetThemeStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRule,
  };
  const ruleThemeStyle = { borderTopColor: colors.crestRule };
  const secondaryBtnThemeStyle = {
    backgroundColor: colors.paperWhite,
    borderColor: colors.crestRuleStrong,
  };
  const referenceNow = now ?? new Date();
  const canCustomize = canManageOrganization(actor, organization, 'update');
  const canPost = canPublishAnnouncement(actor, {
    organization_id: organization.id,
    global_visibility: false,
  });
  const canManageForms = canManageOrgForms(actor, organization);
  const orgForm =
    membershipForms?.form?.organization_id === organization.id
      ? membershipForms.form
      : null;
  const orgMySubmission =
    orgForm && membershipForms?.mySubmission?.form_id === orgForm.id
      ? membershipForms.mySubmission
      : null;
  const orgApplications = membershipForms
    ? membershipForms.applications.filter(
        (item) => item.organizationId === organization.id
      )
    : [];

  const parentOrg = organization.parent_org_id
    ? findOrganizationById(allOrganizations, organization.parent_org_id)
    : null;
  const tierLabel = organization.parent_org_id
    ? parentOrg
      ? `Sub-org of ${parentOrg.name}`
      : 'Sub-organization'
    : 'Main organization';

  const membership = getMembershipForOrg(memberships, organization.id);
  const badge = resolveMembershipBadge(membership, colors, isDark);
  const canApply =
    Boolean(membershipForms) &&
    !canManageForms &&
    membership?.status !== 'approved' &&
    membership?.status !== 'pending';
  const pendingApplicationsCount = orgApplications.filter(
    (item) => item.status === 'pending'
  ).length;

  const handlePanelChange = (nextPanel: OrgDetailPanel) => {
    if (nextPanel !== panel) {
      membershipForms?.onClearMessages();
    }
    onChangePanel(nextPanel);
  };

  const subOrgs =
    organization.parent_org_id === null
      ? allOrganizations
          .filter(
            (org) =>
              org.deleted_at === null && org.parent_org_id === organization.id
          )
          .sort((a, b) => {
            const nameDiff = a.name.localeCompare(b.name, undefined, {
              sensitivity: 'base',
            });
            return nameDiff !== 0 ? nameDiff : a.id.localeCompare(b.id);
          })
      : [];

  // shortcut: Org pages render read-only chronological posts with no likes, comments, or drag-and-drop builder; upgrade in Phase 2 if orgs request interactive discussions
  const posts = getOrganizationPosts(
    announcements,
    organization.id,
    actor,
    referenceNow
  );

  return (
    <ScrollView
      style={{ backgroundColor: colors.crestCanvas }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={buildRefreshControl(refreshing, onRefresh)}
      testID="org-detail-view"
    >
      <View style={styles.innerColumn}>
      <AnimatedPressable
        style={({ pressed }) => [
          styles.backButton,
          sheetThemeStyle,
          pressed && styles.pressed,
        ]}
        onPress={onBack}
        accessibilityRole="button"
        testID="org-detail-back-button"
      >
        <View style={styles.inlineIconRow}>
          <BackIcon
            size={15}
            color={isDark ? colors.inkPrimary : colors.crestNavy}
          />
          <Text style={[styles.backButtonText, { color: colors.inkPrimary }]}>
            Back to Organizations
          </Text>
        </View>
      </AnimatedPressable>

      <View style={[styles.sheet, sheetThemeStyle]}>
        {organization.cover_url ? (
          <Image
            source={{ uri: organization.cover_url }}
            style={[styles.coverImage, { backgroundColor: colors.slateWell }]}
            accessibilityLabel={`${organization.name} cover`}
            testID="org-detail-cover-image"
          />
        ) : (
          <View
            style={[
              styles.coverFallback,
              { backgroundColor: isDark ? colors.crestNavy : colors.heroBlue },
            ]}
            testID="org-detail-cover-fallback"
          >
            <View style={styles.crestAccentRow}>
              <View style={styles.crestCyanStrip} />
              <View style={styles.crestGoldStrip} />
            </View>
            <Text style={styles.coverFallbackLabel}>CCS Organization</Text>
          </View>
        )}

        <View style={styles.profileHeader}>
          {organization.logo_url ? (
            <Image
              source={{ uri: organization.logo_url }}
              style={[styles.logoImage, { borderColor: colors.crestRule }]}
              accessibilityLabel={`${organization.name} logo`}
              testID="org-detail-logo-image"
            />
          ) : (
            <View
              style={[
                styles.logoMonogram,
                {
                  backgroundColor: isDark ? colors.crestNavy : colors.heroBlue,
                },
              ]}
              testID="org-detail-logo-monogram"
            >
              <Text style={styles.logoMonogramText}>
                {getOrgInitials(organization.name)}
              </Text>
            </View>
          )}

          <View style={styles.headerMeta}>
            <View style={styles.titleRow}>
              <Text
                style={[styles.orgTitle, { color: colors.inkPrimary }]}
                testID="org-detail-name"
              >
                {organization.name}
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
                  testID="org-detail-membership-badge"
                >
                  <Text
                    style={[
                      styles.membershipBadgeText,
                      { color: badge.textColor },
                    ]}
                  >
                    {badge.label}
                  </Text>
                </View>
              ) : null}
            </View>
            <Text
              style={[styles.tierText, { color: colors.inkMuted }]}
              testID="org-detail-tier"
            >
              {tierLabel}
            </Text>
          </View>
        </View>

        <View style={[styles.sectionBlock, styles.sectionRule, ruleThemeStyle]}>
          <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
            About
          </Text>
          <Text
            style={[styles.bodyText, { color: colors.inkSecondary }]}
            testID="org-detail-about"
          >
            {organization.details.trim().length > 0
              ? organization.details
              : 'No organization details provided yet.'}
          </Text>
        </View>

        {canCustomize || canPost || canApply || (canManageForms && membershipForms) ? (
          <View style={[styles.sectionBlock, styles.sectionRule, ruleThemeStyle]}>
            <View style={styles.actionRow}>
              {canApply ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    { backgroundColor: primaryActionBg },
                    pressed && [
                      styles.primaryButtonPressed,
                      { backgroundColor: primaryActionPressedBg },
                    ],
                    (busy || membershipForms?.mutating) && styles.buttonDisabled,
                  ]}
                  onPress={() =>
                    handlePanelChange(panel === 'apply' ? 'posts' : 'apply')
                  }
                  disabled={busy || membershipForms?.mutating}
                  accessibilityRole="button"
                  accessibilityLabel={
                    membership?.status === 'rejected'
                      ? 'Re-apply for membership'
                      : 'Apply to join organization'
                  }
                  testID="org-apply-button"
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: primaryActionInk },
                    ]}
                  >
                    {membership?.status === 'rejected'
                      ? 'Re-apply to Join'
                      : 'Apply to Join'}
                  </Text>
                </Pressable>
              ) : null}
              {canCustomize ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    { backgroundColor: primaryActionBg },
                    pressed && [
                      styles.primaryButtonPressed,
                      { backgroundColor: primaryActionPressedBg },
                    ],
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={() =>
                    handlePanelChange(
                      panel === 'edit_org' ? 'posts' : 'edit_org'
                    )
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="org-customize-button"
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: primaryActionInk },
                    ]}
                  >
                    Customize Org Page
                  </Text>
                </Pressable>
              ) : null}
              {canPost ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    secondaryBtnThemeStyle,
                    pressed && styles.pressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={() =>
                    handlePanelChange(
                      panel === 'new_post' ? 'posts' : 'new_post'
                    )
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityState={{ disabled: busy }}
                  testID="org-new-post-button"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    New Org Post
                  </Text>
                </Pressable>
              ) : null}
              {canManageForms && membershipForms ? (
                <>
                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      secondaryBtnThemeStyle,
                      pressed && styles.pressed,
                      (busy || membershipForms.mutating) && styles.buttonDisabled,
                    ]}
                    onPress={() =>
                      handlePanelChange(
                        panel === 'membership_form'
                          ? 'posts'
                          : 'membership_form'
                      )
                    }
                    disabled={busy || membershipForms.mutating}
                    accessibilityRole="button"
                    accessibilityLabel="Configure membership form"
                    testID="org-membership-form-button"
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Membership Form
                    </Text>
                  </Pressable>
                  <Pressable
                    style={({ pressed }) => [
                      styles.secondaryButton,
                      secondaryBtnThemeStyle,
                      pressed && styles.pressed,
                      (busy || membershipForms.mutating) && styles.buttonDisabled,
                    ]}
                    onPress={() =>
                      handlePanelChange(
                        panel === 'applications' ? 'posts' : 'applications'
                      )
                    }
                    disabled={busy || membershipForms.mutating}
                    accessibilityRole="button"
                    accessibilityLabel="Review membership applications"
                    testID="org-applications-button"
                  >
                    <Text
                      style={[
                        styles.secondaryButtonText,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      {pendingApplicationsCount > 0
                        ? `Applications (${pendingApplicationsCount})`
                        : 'Applications'}
                    </Text>
                  </Pressable>
                </>
              ) : null}
            </View>
          </View>
        ) : null}

        {membership?.status === 'pending' && membershipForms ? (
          <View
            style={[styles.sectionBlock, styles.sectionRule, ruleThemeStyle]}
            testID="org-application-pending-card"
          >
            <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
              Application Pending
            </Text>
            <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
              Your membership application has been submitted and is awaiting officer review.
            </Text>
            {orgForm && orgMySubmission ? (
              <ConditionalFormRenderer
                title={orgForm.title}
                schema={orgForm.schema_json}
                initialAnswers={orgMySubmission.answers_json}
                submitting={false}
                submitLabel="Submitted"
                readOnly
                onSubmit={() => {}}
              />
            ) : null}
          </View>
        ) : null}

        {canApply && panel === 'apply' && membershipForms ? (
          <View
            style={[styles.sectionBlock, styles.sectionRule, ruleThemeStyle]}
            testID="org-apply-panel"
          >
            {membershipForms.loading ? (
              <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                Loading application form...
              </Text>
            ) : orgForm && orgForm.is_active ? (
              <ConditionalFormRenderer
                key={`${orgForm.id}-${orgForm.updated_at}`}
                title={orgForm.title}
                schema={orgForm.schema_json}
                initialAnswers={orgMySubmission?.answers_json}
                submitting={membershipForms.mutating}
                submitLabel={
                  membership?.status === 'rejected'
                    ? 'Resubmit Application'
                    : 'Submit Application'
                }
                fieldErrors={membershipForms.fieldErrors}
                errorMessage={membershipForms.errorMessage}
                actionMessage={membershipForms.actionMessage}
                onSubmit={async (rawAnswers) => {
                  const ok = await membershipForms.onSubmitApplication(
                    rawAnswers
                  );
                  if (ok) {
                    handlePanelChange('posts');
                  }
                }}
              />
            ) : orgForm && !orgForm.is_active ? (
              <View style={styles.formStack} testID="org-apply-paused-notice">
                <Text
                  style={[styles.sectionHeading, { color: colors.inkPrimary }]}
                >
                  Applications Paused
                </Text>
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  Membership applications are currently paused by organization officers.
                </Text>
                {membershipForms.errorMessage ? (
                  <Text
                    style={[styles.errorText, { color: colors.absentCrimson }]}
                    accessibilityRole="alert"
                    testID="org-apply-error"
                  >
                    {membershipForms.errorMessage}
                  </Text>
                ) : null}
              </View>
            ) : membershipForms.formResolved === false ? (
              <View style={styles.formStack} testID="org-apply-unresolved">
                <Text
                  style={[styles.sectionHeading, { color: colors.inkPrimary }]}
                >
                  Application Form Unavailable
                </Text>
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  Could not verify whether this organization requires an application form. Retry when connected.
                </Text>
                {membershipForms.errorMessage ? (
                  <Text
                    style={[styles.errorText, { color: colors.absentCrimson }]}
                    accessibilityRole="alert"
                    testID="org-apply-error"
                  >
                    {membershipForms.errorMessage}
                  </Text>
                ) : null}
                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    secondaryBtnThemeStyle,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => void membershipForms.onReload()}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading application form"
                  testID="org-apply-retry"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Retry
                  </Text>
                </Pressable>
              </View>
            ) : (
              <View style={styles.formStack}>
                <Text
                  style={[styles.sectionHeading, { color: colors.inkPrimary }]}
                >
                  Apply to {organization.name}
                </Text>
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  No additional questions are required. Submit your request for officer review.
                </Text>
                {membershipForms.errorMessage ? (
                  <Text
                    style={[styles.errorText, { color: colors.absentCrimson }]}
                    accessibilityRole="alert"
                    testID="org-apply-error"
                  >
                    {membershipForms.errorMessage}
                  </Text>
                ) : null}
                <Pressable
                  style={({ pressed }) => [
                    styles.primaryButton,
                    { backgroundColor: primaryActionBg },
                    pressed && [
                      styles.primaryButtonPressed,
                      { backgroundColor: primaryActionPressedBg },
                    ],
                    membershipForms.mutating && styles.buttonDisabled,
                  ]}
                  onPress={async () => {
                    const ok = await membershipForms.onSubmitApplication({});
                    if (ok) {
                      handlePanelChange('posts');
                    }
                  }}
                  disabled={membershipForms.mutating}
                  accessibilityRole="button"
                  accessibilityLabel="Submit membership request"
                  testID="org-formless-apply-submit"
                >
                  <Text
                    style={[
                      styles.primaryButtonText,
                      { color: primaryActionInk },
                    ]}
                  >
                    {membershipForms.mutating
                      ? 'Submitting...'
                      : 'Submit Request'}
                  </Text>
                </Pressable>
              </View>
            )}
          </View>
        ) : null}

        {canManageForms && panel === 'membership_form' && membershipForms ? (
          <View
            style={[styles.sectionBlock, styles.sectionRule, ruleThemeStyle]}
            testID="org-membership-form-panel"
          >
            {membershipForms.loading && orgForm === null ? (
              <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                Loading membership form...
              </Text>
            ) : membershipForms.formResolved === false && orgForm === null ? (
              <View
                style={styles.formStack}
                testID="org-membership-form-unresolved"
              >
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  Unable to load the current membership form while offline. Retry when connected before creating a new form.
                </Text>
                {membershipForms.errorMessage ? (
                  <Text
                    style={[styles.errorText, { color: colors.absentCrimson }]}
                    accessibilityRole="alert"
                    testID="org-membership-form-error"
                  >
                    {membershipForms.errorMessage}
                  </Text>
                ) : null}
                <Pressable
                  style={({ pressed }) => [
                    styles.secondaryButton,
                    secondaryBtnThemeStyle,
                    pressed && styles.pressed,
                  ]}
                  onPress={() => void membershipForms.onReload()}
                  accessibilityRole="button"
                  accessibilityLabel="Retry loading membership form"
                  testID="org-membership-form-retry"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Retry
                  </Text>
                </Pressable>
              </View>
            ) : (
              <ConditionalFormBuilder
                key={orgForm?.id ?? `new-org-form-${organization.id}`}
                formType="membership"
                initialForm={orgForm}
                saving={membershipForms.mutating}
                errorMessage={membershipForms.errorMessage}
                actionMessage={membershipForms.actionMessage}
                onSave={async (input) => {
                  await membershipForms.onSaveForm(input);
                }}
                onCancel={() => handlePanelChange('posts')}
              />
            )}
          </View>
        ) : null}

        {canManageForms && panel === 'applications' && membershipForms ? (
          <View
            style={[styles.sectionBlock, styles.sectionRule, ruleThemeStyle]}
            testID="org-applications-section"
          >
            <OrgMembershipApplicationsPanel
              applications={orgApplications}
              form={orgForm}
              loading={membershipForms.loading}
              mutating={membershipForms.mutating}
              errorMessage={membershipForms.errorMessage}
              actionMessage={membershipForms.actionMessage}
              onReview={membershipForms.onReviewApplication}
              onRefresh={membershipForms.onReload}
              onLoadApplications={membershipForms.onLoadApplications}
            />
          </View>
        ) : null}

        {canCustomize && panel === 'edit_org' ? (
          <OrgEditPanel
            key={organization.id}
            organization={organization}
            busy={busy}
            onChangePanel={handlePanelChange}
            onUpdateOrg={onUpdateOrg}
            onUploadMedia={onUploadMedia}
          />
        ) : null}

        {canPost && panel === 'new_post' ? (
          <OrgPostComposer
            key={organization.id}
            organizationId={organization.id}
            busy={busy}
            referenceNow={referenceNow}
            onChangePanel={handlePanelChange}
            onCreatePost={onCreatePost}
          />
        ) : null}
      </View>

      {subOrgs.length > 0 ? (
        <View
          style={[styles.sheet, sheetThemeStyle]}
          testID="org-suborgs-section"
        >
          <View style={styles.sectionBlock}>
            <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
              Sub-organizations
            </Text>
            {subOrgs.map((subOrg, index) => (
              <AnimatedPressable
                key={subOrg.id}
                scaleTo={0.985}
                style={({ pressed }) => [
                  styles.subOrgRow,
                  index > 0 && [styles.sectionRule, ruleThemeStyle],
                  pressed && styles.pressed,
                ]}
                onPress={() => onSelectOrg(subOrg.id)}
                accessibilityRole="button"
                testID={`org-suborg-row-${subOrg.id}`}
              >
                <View style={styles.subOrgHeaderRow}>
                  <Text style={[styles.rowTitle, { color: colors.inkPrimary }]}>
                    {subOrg.name}
                  </Text>
                  <ChevronIcon size={16} color={colors.inkMuted} />
                </View>
                {subOrg.details.trim().length > 0 ? (
                  <Text
                    style={[styles.mutedText, { color: colors.inkMuted }]}
                    numberOfLines={2}
                  >
                    {subOrg.details}
                  </Text>
                ) : null}
              </AnimatedPressable>
            ))}
          </View>
        </View>
      ) : null}

      <View style={[styles.sheet, sheetThemeStyle]} testID="org-posts-section">
        <View style={styles.sectionBlock}>
          <Text style={[styles.sectionHeading, { color: colors.inkPrimary }]}>
            Posts
          </Text>
          {postsError ? (
            <Text
              style={[styles.errorText, { color: colors.absentCrimson }]}
              testID="org-posts-error"
            >
              {postsError}
            </Text>
          ) : null}
          {postsLoading && posts.length === 0 ? (
            <Text
              style={[styles.mutedText, { color: colors.inkMuted }]}
              testID="org-posts-loading"
            >
              Loading organization posts...
            </Text>
          ) : posts.length === 0 && !postsError ? (
            <Text
              style={[styles.mutedText, { color: colors.inkMuted }]}
              testID="org-posts-empty"
            >
              No organization posts yet.
            </Text>
          ) : (
            posts.map((post, index) => {
              const expired = isAnnouncementExpired(post, referenceNow);
              const canSwipeManage =
                (Boolean(onArchivePost) || Boolean(onDeletePost)) &&
                canManageAnnouncement(actor, post);
              const postRow = (
                <View
                  style={[
                    styles.postRow,
                    {
                      backgroundColor: colors.paperWhite,
                      borderRadius: CCS_CREST_RADII.deck,
                    },
                    index > 0 && [styles.sectionRule, ruleThemeStyle],
                  ]}
                  testID={`org-post-item-${post.id}`}
                >
                  <View style={styles.titleRow}>
                    <Text
                      style={[styles.rowTitle, { color: colors.inkPrimary }]}
                    >
                      {post.title}
                    </Text>
                    {expired ? (
                      <View
                        style={[
                          styles.expiredBadge,
                          {
                            backgroundColor: colors.laurelGoldSoft,
                            borderColor: colors.laurelGoldBorder,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.expiredBadgeText,
                            { color: colors.laurelGoldInk },
                          ]}
                        >
                          Expired
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[styles.bodyText, { color: colors.inkSecondary }]}
                  >
                    {post.content}
                  </Text>
                  <View style={styles.metaRow}>
                    <Text style={[styles.metaText, { color: colors.inkMuted }]}>
                      {`Published ${formatManilaDate(post.published_at)}`}
                    </Text>
                    {post.expires_at ? (
                      <Text
                        style={[styles.metaText, { color: colors.inkMuted }]}
                      >
                        {`Expires ${formatManilaDate(post.expires_at)}`}
                      </Text>
                    ) : null}
                  </View>
                </View>
              );

              if (!canSwipeManage) {
                return <View key={post.id}>{postRow}</View>;
              }

              return (
                <SwipeableActionRow
                  key={post.id}
                  enabled={canSwipeManage}
                  itemLabel={post.title}
                  onArchive={onArchivePost ? () => onArchivePost(post) : undefined}
                  onDelete={onDeletePost ? () => onDeletePost(post) : undefined}
                  reduceMotion={reduceMotion}
                  testID={`org-post-swipe-${post.id}`}
                >
                  {postRow}
                </SwipeableActionRow>
              );
            })
          )}
        </View>
      </View>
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
    gap: CCS_CREST_SPACING.lg,
  },
  pressed: {
    opacity: CCS_CREST_INTERACTION.pressedOpacity,
  },
  primaryButtonPressed: {
    backgroundColor: CCS_CREST_COLORS.heroBlueDeep,
  },
  buttonDisabled: {
    opacity: CCS_CREST_INTERACTION.disabledOpacity,
  },
  inlineIconRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  subOrgHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  backButton: {
    alignSelf: 'flex-start',
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRule,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    ...CCS_CREST_SHADOWS.card,
  },
  backButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontWeight: '700',
    fontSize: 13,
  },
  sheet: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    overflow: 'hidden',
    ...CCS_CREST_SHADOWS.card,
  },
  coverImage: {
    width: '100%',
    height: 154,
    backgroundColor: CCS_CREST_COLORS.slateWell,
  },
  coverFallback: {
    height: 112,
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    justifyContent: 'space-between',
    padding: CCS_CREST_SPACING.lg,
  },
  crestAccentRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
  },
  crestCyanStrip: {
    width: 34,
    height: 4,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.55)',
  },
  crestGoldStrip: {
    width: 22,
    height: 4,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  coverFallbackLabel: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  profileHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    padding: CCS_CREST_SPACING.lg,
  },
  logoImage: {
    width: 56,
    height: 56,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
  },
  logoMonogram: {
    width: 56,
    height: 56,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoMonogramText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 18,
    fontWeight: '800',
  },
  headerMeta: {
    flex: 1,
    gap: 2,
  },
  titleRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
  },
  orgTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  tierText: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  sectionBlock: {
    padding: CCS_CREST_SPACING.lg,
  },
  sectionRule: {
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
  },
  sectionHeading: {
    ...CCS_CREST_TYPOGRAPHY.title,
    fontSize: 16,
    color: CCS_CREST_COLORS.inkPrimary,
    marginBottom: CCS_CREST_SPACING.sm,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
    marginBottom: 2,
  },
  bodyText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  mutedText: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkMuted,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.md,
    marginTop: CCS_CREST_SPACING.xs,
  },
  metaText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  subOrgRow: {
    paddingVertical: CCS_CREST_SPACING.md,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    justifyContent: 'center',
  },
  postRow: {
    paddingVertical: CCS_CREST_SPACING.md,
  },
  membershipBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 1,
    paddingHorizontal: 10,
    paddingVertical: 2,
  },
  membershipBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
  },
  expiredBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGoldBorder,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 2,
  },
  expiredBadgeText: {
    color: CCS_CREST_COLORS.laurelGoldInk,
    fontSize: 10.5,
    fontWeight: '700',
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.inputBg,
    color: CCS_CREST_COLORS.inkPrimary,
    paddingHorizontal: CCS_CREST_SPACING.md,
    paddingVertical: 10,
    minHeight: CCS_CREST_SIZES.inputHeight,
    marginBottom: CCS_CREST_SPACING.md,
    fontSize: 14,
  },
  multilineInput: {
    minHeight: 84,
    textAlignVertical: 'top',
  },
  uploadRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.sm,
    marginBottom: CCS_CREST_SPACING.md,
  },
  uploadInput: {
    flex: 1,
    marginBottom: 0,
  },
  actionRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  formStack: {
    gap: CCS_CREST_SPACING.md,
  },
  primaryButton: {
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  primaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '700',
    fontSize: 14,
  },
  secondaryButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 1,
    borderRadius: CCS_CREST_RADII.md,
    minHeight: CCS_CREST_SIZES.inputHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    justifyContent: 'center',
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontWeight: '600',
    fontSize: 13,
  },
  errorText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: CCS_CREST_SPACING.sm,
  },
  successText: {
    color: CCS_CREST_COLORS.presentEmerald,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: CCS_CREST_SPACING.sm,
  },
});
