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
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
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
import { BackIcon } from './AppIcons';
import { ConditionalFormBuilder } from './ConditionalFormBuilder';
import { ConditionalFormRenderer } from './ConditionalFormRenderer';
import { AnimatedPressable, FadeSlideView } from './MotionPrimitives';
import { OrgMembershipApplicationsPanel } from './OrgMembershipApplicationsPanel';
import { SwipeableActionRow } from './SwipeableActionRow';
import { canManageAnnouncement } from '../services/announcementActions';
import { buildRefreshControl } from './UiPrimitives';
import { useAppPreferences } from '../theme/appPreferences';
import { formatUserFacingError } from '../utils/userFacingError';
import { pickSingleImageFromLibrary } from '../utils/imagePicker';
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
import type { CcsCrestPalette } from '../theme/appPreferences';
import { resolveMembershipBadge } from './OrgDirectoryView';

const SUB_ORG_AVATAR_PALETTE_LIGHT = [
  '#0B2E59',
  '#3B4A5A',
  '#067647',
  '#0052CC',
  '#4A3B7C',
] as const;

const SUB_ORG_AVATAR_PALETTE_DARK = [
  '#1D4ED8',
  '#475569',
  '#059669',
  '#2563EB',
  '#6D28D9',
] as const;

function pickSubOrgAvatarColor(seed: string, isDark: boolean): string {
  const palette = isDark
    ? SUB_ORG_AVATAR_PALETTE_DARK
    : SUB_ORG_AVATAR_PALETTE_LIGHT;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return palette[hash % palette.length];
}

function resolveSubOrgStatusMeta(
  membership: OrgMembership | null,
  subOrg: Organization,
  colors: CcsCrestPalette,
  isDark: boolean
): { text: string; color: string; isSoftAccent: boolean } {
  if (membership?.status === 'pending') {
    return {
      text: 'Application pending',
      color: colors.laurelGoldInk,
      isSoftAccent: false,
    };
  }
  if (membership?.status === 'approved') {
    return membership.role === 'officer'
      ? {
          text: 'Officer',
          color: isDark ? colors.circuitBlue : colors.heroBlue,
          isSoftAccent: false,
        }
      : {
          text: 'Member',
          color: colors.presentEmerald,
          isSoftAccent: false,
        };
  }
  if (membership?.status === 'rejected') {
    return {
      text: 'Application not approved',
      color: colors.absentCrimson,
      isSoftAccent: false,
    };
  }
  return {
    text:
      subOrg.details.trim().length > 0
        ? subOrg.details.trim()
        : 'Sub-organization',
    color: colors.inkMuted,
    isSoftAccent: true,
  };
}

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
  onOpenEvents?: (orgId: string) => void;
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
          formatUserFacingError(
            err,
            'We could not save your organization updates right now. Please try again.',
            'org-update'
          )
        );
      }
    } finally {
      submittingRef.current = false;
    }
  };

  const handlePickAsset = async (kind: 'cover' | 'logo') => {
    if (controlsDisabled || submittingRef.current) {
      return;
    }

    setEditError(null);
    setMediaStatus(null);

    try {
      const picked = await pickSingleImageFromLibrary();
      if (!picked || !mountedRef.current) {
        return;
      }
      if (kind === 'cover') {
        setCoverLocalUri(picked.uri);
      } else {
        setLogoLocalUri(picked.uri);
      }
    } catch (err) {
      if (mountedRef.current) {
        setEditError(
          formatUserFacingError(
            err,
            'We could not open your photo library. Please try again.',
            'org-image-picker'
          )
        );
      }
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
          formatUserFacingError(
            err,
            'We could not upload that image. Check the file and try again.',
            'org-media-upload'
          )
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
      <Pressable
        style={[
          styles.secondaryButton,
          secondaryBtnThemeStyle,
          styles.pickImageButton,
          controlsDisabled && styles.buttonDisabled,
        ]}
        onPress={() => void handlePickAsset('cover')}
        disabled={controlsDisabled}
        accessibilityRole="button"
        accessibilityLabel="Choose cover image from photo library"
        accessibilityState={{ disabled: controlsDisabled }}
        testID="org-cover-pick-image-button"
      >
        <Text style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}>
          Choose Image
        </Text>
      </Pressable>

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
      <Pressable
        style={[
          styles.secondaryButton,
          secondaryBtnThemeStyle,
          styles.pickImageButton,
          controlsDisabled && styles.buttonDisabled,
        ]}
        onPress={() => void handlePickAsset('logo')}
        disabled={controlsDisabled}
        accessibilityRole="button"
        accessibilityLabel="Choose logo image from photo library"
        accessibilityState={{ disabled: controlsDisabled }}
        testID="org-logo-pick-image-button"
      >
        <Text style={[styles.secondaryButtonText, { color: colors.inkPrimary }]}>
          Choose Image
        </Text>
      </Pressable>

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
      setPostError(
        formatUserFacingError(
          err,
          'Enter a valid future expiration date or leave it blank.',
          'org-post-expiry'
        )
      );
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
          formatUserFacingError(
            err,
            'We could not publish your announcement right now. Please try again.',
            'org-post-publish'
          )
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
  onOpenEvents,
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

  const isSubOrg = organization.parent_org_id !== null;
  const coverGradientId = `org-cover-grad-${organization.id.replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const coverCaption = isSubOrg
    ? 'CCS Sub-Organization'
    : 'CCS Main Organization';
  const hasActiveInlinePanel =
    (membership?.status === 'pending' && Boolean(membershipForms)) ||
    (canApply && panel === 'apply' && Boolean(membershipForms)) ||
    (canManageForms && panel === 'membership_form' && Boolean(membershipForms)) ||
    (canManageForms && panel === 'applications' && Boolean(membershipForms)) ||
    (canCustomize && panel === 'edit_org') ||
    (canPost && panel === 'new_post');
  const showPrimaryApply = canApply;
  const showPrimaryCustomize = !canApply && canCustomize;
  const showSecondaryCustomize = canApply && canCustomize;
  const hasPrimaryCtaRow =
    showPrimaryApply || showPrimaryCustomize || Boolean(onOpenEvents);
  const hasManagementRow =
    showSecondaryCustomize ||
    canPost ||
    (canManageForms && Boolean(membershipForms));

  return (
    <ScrollView
      style={{ backgroundColor: colors.crestCanvas }}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
      refreshControl={buildRefreshControl(refreshing, onRefresh)}
      testID="org-detail-view"
    >
      <View
        style={[
          styles.profileHeaderSurface,
          {
            backgroundColor: colors.paperWhite,
            borderBottomColor: colors.crestRule,
          },
        ]}
        testID="org-detail-header-surface"
      >
        <View style={styles.heroCover}>
          {organization.cover_url ? (
            <>
              <Image
                source={{ uri: organization.cover_url }}
                style={[
                  StyleSheet.absoluteFill,
                  { backgroundColor: colors.slateWell },
                ]}
                resizeMode="cover"
                accessible
                alt={`${organization.name} cover`}
                accessibilityLabel={`${organization.name} cover`}
                testID="org-detail-cover-image"
              />
              <View style={styles.coverImageScrim} pointerEvents="none" />
            </>
          ) : (
            <View
              style={StyleSheet.absoluteFill}
              testID="org-detail-cover-fallback"
            >
              <Svg
                width="100%"
                height="100%"
                preserveAspectRatio="none"
                style={StyleSheet.absoluteFill}
              >
                <Defs>
                  <LinearGradient
                    id={coverGradientId}
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <Stop
                      offset="0%"
                      stopColor={
                        isSubOrg
                          ? isDark
                            ? '#071B36'
                            : '#0B2545'
                          : isDark
                            ? '#071B36'
                            : '#0B2E59'
                      }
                    />
                    <Stop
                      offset="55%"
                      stopColor={isSubOrg ? '#1B498A' : '#0052CC'}
                    />
                    <Stop
                      offset="100%"
                      stopColor={isSubOrg ? '#0369A1' : '#0284C7'}
                    />
                  </LinearGradient>
                </Defs>
                <Rect
                  x="0"
                  y="0"
                  width="100%"
                  height="100%"
                  fill={`url(#${coverGradientId})`}
                />
              </Svg>
            </View>
          )}

          <View style={styles.heroCoverTopBar}>
            <AnimatedPressable
              style={({ pressed }) => [
                styles.floatingBackButton,
                pressed && styles.pressed,
              ]}
              onPress={onBack}
              accessibilityRole="button"
              accessibilityLabel="Back to Organizations"
              hitSlop={6}
              testID="org-detail-back-button"
            >
              <BackIcon size={18} color={CCS_CREST_COLORS.paperWhite} />
            </AnimatedPressable>
          </View>

          <View style={styles.heroCoverCaptionWrap} pointerEvents="none">
            <Text style={styles.coverFallbackLabel} numberOfLines={1}>
              {coverCaption}
            </Text>
          </View>
        </View>

        <View style={styles.profileHeaderInner}>
          <View style={styles.avatarOverlapRow}>
            {organization.logo_url ? (
              <Image
                source={{ uri: organization.logo_url }}
                style={[
                  styles.logoImage,
                  {
                    borderColor: colors.paperWhite,
                    backgroundColor: colors.paperWhite,
                  },
                ]}
                accessible
                alt={`${organization.name} logo`}
                accessibilityLabel={`${organization.name} logo`}
                testID="org-detail-logo-image"
              />
            ) : (
              <View
                style={[
                  styles.logoMonogram,
                  {
                    borderColor: colors.paperWhite,
                    backgroundColor: isSubOrg
                      ? isDark
                        ? colors.circuitBlue
                        : colors.crestNavy
                      : CCS_CREST_COLORS.laurelGold,
                  },
                ]}
                testID="org-detail-logo-monogram"
              >
                <Text
                  style={[
                    styles.logoMonogramText,
                    {
                      color: isSubOrg
                        ? isDark
                          ? '#081426'
                          : CCS_CREST_COLORS.paperWhite
                        : CCS_CREST_COLORS.inkPrimary,
                    },
                  ]}
                >
                  {getOrgInitials(organization.name)}
                </Text>
              </View>
            )}

            {badge ? (
              <View
                style={[
                  styles.membershipBadge,
                  styles.headerMembershipBadge,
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

          <View style={styles.identityBlock}>
            <Text
              style={[styles.orgTitle, { color: colors.inkPrimary }]}
              accessibilityRole="header"
              testID="org-detail-name"
            >
              {organization.name}
            </Text>

            <View style={styles.tierRow}>
              <Text
                style={[styles.tierText, { color: colors.inkMuted }]}
                testID="org-detail-tier"
              >
                {tierLabel}
              </Text>
              {!isSubOrg && subOrgs.length > 0 ? (
                <Text style={[styles.tierText, { color: colors.inkMuted }]}>
                  {` · ${subOrgs.length} ${subOrgs.length === 1 ? 'sub-org' : 'sub-orgs'}`}
                </Text>
              ) : null}
            </View>

            <Text
              style={[styles.bioText, { color: colors.inkSecondary }]}
              testID="org-detail-about"
            >
              {organization.details.trim().length > 0
                ? organization.details
                : 'No organization details provided yet.'}
            </Text>
          </View>

          {hasPrimaryCtaRow ? (
            <View style={styles.primaryCtaRow}>
              {showPrimaryApply ? (
                <AnimatedPressable
                  containerStyle={styles.ctaButtonSlot}
                  style={({ pressed }) => [
                    styles.pillPrimaryButton,
                    { backgroundColor: primaryActionBg },
                    pressed && [
                      styles.primaryButtonPressed,
                      { backgroundColor: primaryActionPressedBg },
                    ],
                    (busy || membershipForms?.mutating) &&
                      styles.buttonDisabled,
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
                      styles.pillPrimaryButtonText,
                      { color: primaryActionInk },
                    ]}
                  >
                    {membership?.status === 'rejected'
                      ? 'Re-apply to join'
                      : 'Apply to join'}
                  </Text>
                </AnimatedPressable>
              ) : null}

              {showPrimaryCustomize ? (
                <AnimatedPressable
                  containerStyle={styles.ctaButtonSlot}
                  style={({ pressed }) => [
                    styles.pillPrimaryButton,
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
                  accessibilityLabel={`Customize ${organization.name}`}
                  accessibilityState={{ disabled: busy }}
                  testID="org-customize-button"
                >
                  <Text
                    style={[
                      styles.pillPrimaryButtonText,
                      { color: primaryActionInk },
                    ]}
                  >
                    Customize Org
                  </Text>
                </AnimatedPressable>
              ) : null}

              {onOpenEvents ? (
                <AnimatedPressable
                  containerStyle={styles.ctaButtonSlot}
                  style={({ pressed }) => [
                    styles.pillSecondaryButton,
                    {
                      backgroundColor: colors.slateWell,
                      borderColor: colors.crestRuleStrong,
                    },
                    pressed && styles.pressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={() => onOpenEvents(organization.id)}
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`View events for ${organization.name}`}
                  testID="org-events-button"
                >
                  <Text
                    style={[
                      styles.pillSecondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Events
                  </Text>
                </AnimatedPressable>
              ) : null}
            </View>
          ) : null}

          {hasManagementRow ? (
            <View style={styles.managementChipRow}>
              {showSecondaryCustomize ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.pillChipButton,
                    secondaryBtnThemeStyle,
                    pressed && styles.pressed,
                    busy && styles.buttonDisabled,
                  ]}
                  onPress={() =>
                    handlePanelChange(
                      panel === 'edit_org' ? 'posts' : 'edit_org'
                    )
                  }
                  disabled={busy}
                  accessibilityRole="button"
                  accessibilityLabel={`Customize ${organization.name} page`}
                  accessibilityState={{ disabled: busy }}
                  testID="org-customize-button"
                >
                  <Text
                    style={[
                      styles.secondaryButtonText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    Customize Org Page
                  </Text>
                </Pressable>
              ) : null}
              {canPost ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.pillChipButton,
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
                  accessibilityLabel={`Create new post for ${organization.name}`}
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
                      styles.pillChipButton,
                      secondaryBtnThemeStyle,
                      pressed && styles.pressed,
                      (busy || membershipForms.mutating) &&
                        styles.buttonDisabled,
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
                      styles.pillChipButton,
                      secondaryBtnThemeStyle,
                      pressed && styles.pressed,
                      (busy || membershipForms.mutating) &&
                        styles.buttonDisabled,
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
          ) : null}
        </View>
      </View>

      <View style={styles.innerColumn}>

        {hasActiveInlinePanel ? (
          <FadeSlideView
            key={`org-panel-${panel}`}
            style={[styles.sheet, sheetThemeStyle]}
          >
            {membership?.status === 'pending' && membershipForms ? (
              <View
                style={styles.sectionBlock}
                testID="org-application-pending-card"
              >
                <Text
                  style={[styles.sectionHeading, { color: colors.inkPrimary }]}
                >
                  Application Pending
                </Text>
                <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                  Your membership application has been submitted and is awaiting
                  officer review.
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
                style={[
                  styles.sectionBlock,
                  membership?.status === 'pending' && [
                    styles.sectionRule,
                    ruleThemeStyle,
                  ],
                ]}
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
                  <View
                    style={styles.formStack}
                    testID="org-apply-paused-notice"
                  >
                    <Text
                      style={[
                        styles.sectionHeading,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Applications Paused
                    </Text>
                    <Text
                      style={[styles.mutedText, { color: colors.inkMuted }]}
                    >
                      Membership applications are currently paused by
                      organization officers.
                    </Text>
                    {membershipForms.errorMessage ? (
                      <Text
                        style={[
                          styles.errorText,
                          { color: colors.absentCrimson },
                        ]}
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
                      style={[
                        styles.sectionHeading,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Application Form Unavailable
                    </Text>
                    <Text
                      style={[styles.mutedText, { color: colors.inkMuted }]}
                    >
                      Could not verify whether this organization requires an
                      application form. Retry when connected.
                    </Text>
                    {membershipForms.errorMessage ? (
                      <Text
                        style={[
                          styles.errorText,
                          { color: colors.absentCrimson },
                        ]}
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
                      style={[
                        styles.sectionHeading,
                        { color: colors.inkPrimary },
                      ]}
                    >
                      Apply to {organization.name}
                    </Text>
                    <Text
                      style={[styles.mutedText, { color: colors.inkMuted }]}
                    >
                      No additional questions are required. Submit your request
                      for officer review.
                    </Text>
                    {membershipForms.errorMessage ? (
                      <Text
                        style={[
                          styles.errorText,
                          { color: colors.absentCrimson },
                        ]}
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
                        const ok = await membershipForms.onSubmitApplication(
                          {}
                        );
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
                style={styles.sectionBlock}
                testID="org-membership-form-panel"
              >
                {membershipForms.loading && orgForm === null ? (
                  <Text style={[styles.mutedText, { color: colors.inkMuted }]}>
                    Loading membership form...
                  </Text>
                ) : membershipForms.formResolved === false &&
                  orgForm === null ? (
                  <View
                    style={styles.formStack}
                    testID="org-membership-form-unresolved"
                  >
                    <Text
                      style={[styles.mutedText, { color: colors.inkMuted }]}
                    >
                      Unable to load the current membership form while offline.
                      Retry when connected before creating a new form.
                    </Text>
                    {membershipForms.errorMessage ? (
                      <Text
                        style={[
                          styles.errorText,
                          { color: colors.absentCrimson },
                        ]}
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
                style={styles.sectionBlock}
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
          </FadeSlideView>
        ) : null}

        {isSubOrg && parentOrg ? (
          <View style={styles.sectionGroup}>
            <Text style={[styles.sectionEyebrow, { color: colors.inkMuted }]}>
              PARENT ORGANIZATION
            </Text>
            <View style={[styles.groupedCard, sheetThemeStyle]}>
              <AnimatedPressable
                scaleTo={0.985}
                style={({ pressed }) => [
                  styles.subOrgRow,
                  pressed && styles.pressed,
                ]}
                onPress={() => onSelectOrg(parentOrg.id)}
                accessibilityRole="button"
                accessibilityLabel={`Open parent organization ${parentOrg.name}`}
                testID="org-parent-link"
              >
                {parentOrg.logo_url ? (
                  <Image
                    source={{ uri: parentOrg.logo_url }}
                    style={[
                      styles.subOrgAvatarImage,
                      { borderColor: colors.crestRule },
                    ]}
                    alt=""
                    accessible={false}
                    importantForAccessibility="no"
                  />
                ) : (
                  <View
                    style={[
                      styles.subOrgAvatar,
                      { backgroundColor: CCS_CREST_COLORS.laurelGold },
                    ]}
                  >
                    <Text
                      style={[
                        styles.subOrgAvatarText,
                        { color: CCS_CREST_COLORS.inkPrimary },
                      ]}
                    >
                      {getOrgInitials(parentOrg.name)}
                    </Text>
                  </View>
                )}
                <View style={styles.subOrgRowMeta}>
                  <Text
                    style={[styles.subOrgName, { color: colors.inkPrimary }]}
                    numberOfLines={2}
                  >
                    {parentOrg.name}
                  </Text>
                  <Text
                    style={[styles.subOrgStatusText, { color: colors.inkMuted }]}
                    numberOfLines={2}
                  >
                    Main organization
                  </Text>
                </View>
                <View
                  style={[
                    styles.subOrgActionPill,
                    {
                      backgroundColor: colors.circuitTint,
                      borderColor: 'transparent',
                    },
                  ]}
                  accessibilityElementsHidden
                >
                  <Text
                    style={[
                      styles.subOrgActionPillText,
                      { color: colors.inkPrimary },
                    ]}
                  >
                    View
                  </Text>
                </View>
              </AnimatedPressable>
            </View>
          </View>
        ) : null}

        {subOrgs.length > 0 ? (
          <View style={styles.sectionGroup}>
            <Text style={[styles.sectionEyebrow, { color: colors.inkMuted }]}>
              SUB-ORGANIZATIONS
            </Text>
            <View
              style={[styles.groupedCard, sheetThemeStyle]}
              testID="org-suborgs-section"
            >
              {subOrgs.map((subOrg, index) => {
                const subMembership = getMembershipForOrg(
                  memberships,
                  subOrg.id
                );
                const statusMeta = resolveSubOrgStatusMeta(
                  subMembership,
                  subOrg,
                  colors,
                  isDark
                );
                const avatarBg = pickSubOrgAvatarColor(subOrg.id, isDark);

                return (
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
                    accessibilityLabel={`Open ${subOrg.name}`}
                    testID={`org-suborg-row-${subOrg.id}`}
                  >
                    {subOrg.logo_url ? (
                      <Image
                        source={{ uri: subOrg.logo_url }}
                        style={[
                          styles.subOrgAvatarImage,
                          { borderColor: colors.crestRule },
                        ]}
                        alt=""
                        accessible={false}
                        importantForAccessibility="no"
                      />
                    ) : (
                      <View
                        style={[
                          styles.subOrgAvatar,
                          { backgroundColor: avatarBg },
                        ]}
                      >
                        <Text style={styles.subOrgAvatarText}>
                          {getOrgInitials(subOrg.name)}
                        </Text>
                      </View>
                    )}

                    <View style={styles.subOrgRowMeta}>
                      <Text
                        style={[styles.subOrgName, { color: colors.inkPrimary }]}
                        numberOfLines={2}
                      >
                        {subOrg.name}
                      </Text>
                      <Text
                        style={[
                          styles.subOrgStatusText,
                          { color: statusMeta.color },
                        ]}
                        numberOfLines={2}
                      >
                        {statusMeta.text}
                      </Text>
                    </View>

                    <View
                      style={[
                        styles.subOrgActionPill,
                        statusMeta.isSoftAccent
                          ? {
                              backgroundColor: colors.circuitTint,
                              borderColor: 'transparent',
                            }
                          : {
                              backgroundColor: colors.paperWhite,
                              borderColor: colors.crestRuleStrong,
                            },
                      ]}
                      accessibilityElementsHidden
                    >
                      <Text
                        style={[
                          styles.subOrgActionPillText,
                          {
                            color: statusMeta.isSoftAccent
                              ? colors.circuitBlue
                              : colors.inkPrimary,
                          },
                        ]}
                      >
                        View
                      </Text>
                    </View>
                  </AnimatedPressable>
                );
              })}
            </View>
          </View>
        ) : null}

        <View style={styles.sectionGroup} testID="org-posts-section">
          <Text style={[styles.sectionEyebrow, { color: colors.inkMuted }]}>
            POSTS
          </Text>
          {postsError ? (
            <View style={[styles.postCard, sheetThemeStyle]}>
              <Text
                style={[styles.errorText, { color: colors.absentCrimson }]}
                testID="org-posts-error"
              >
                {postsError}
              </Text>
            </View>
          ) : null}
          {postsLoading && posts.length === 0 ? (
            <View style={[styles.postCard, sheetThemeStyle]}>
              <Text
                style={[styles.mutedText, { color: colors.inkMuted }]}
                testID="org-posts-loading"
              >
                Loading organization posts...
              </Text>
            </View>
          ) : posts.length === 0 && !postsError ? (
            <View style={[styles.postCard, sheetThemeStyle]}>
              <Text
                style={[styles.mutedText, { color: colors.inkMuted }]}
                testID="org-posts-empty"
              >
                No organization posts yet.
              </Text>
            </View>
          ) : (
            <View style={styles.postsList}>
              {posts.map((post) => {
                const expired = isAnnouncementExpired(post, referenceNow);
                const canSwipeManage =
                  (Boolean(onArchivePost) || Boolean(onDeletePost)) &&
                  canManageAnnouncement(actor, post);
                const postRow = (
                  <View
                    style={[styles.postCard, sheetThemeStyle]}
                    testID={`org-post-item-${post.id}`}
                  >
                    <View style={styles.postMetaTopRow}>
                      <Text
                        style={[styles.metaText, { color: colors.inkMuted }]}
                      >
                        {`${formatManilaDate(post.published_at)} · Read-only notice`}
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
                      style={[styles.postTitle, { color: colors.inkPrimary }]}
                    >
                      {post.title}
                    </Text>
                    <Text
                      style={[styles.bodyText, { color: colors.inkSecondary }]}
                    >
                      {post.content}
                    </Text>
                    {post.expires_at ? (
                      <Text
                        style={[
                          styles.metaText,
                          styles.postExpiryText,
                          { color: colors.inkMuted },
                        ]}
                      >
                        {`Expires ${formatManilaDate(post.expires_at)}`}
                      </Text>
                    ) : null}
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
                    onArchive={
                      onArchivePost ? () => onArchivePost(post) : undefined
                    }
                    onDelete={
                      onDeletePost ? () => onDeletePost(post) : undefined
                    }
                    reduceMotion={reduceMotion}
                    testID={`org-post-swipe-${post.id}`}
                  >
                    {postRow}
                  </SwipeableActionRow>
                );
              })}
            </View>
          )}
        </View>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingBottom: CCS_CREST_SIZES.floatingNavClearance,
  },
  profileHeaderSurface: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderBottomWidth: 1,
    borderBottomColor: CCS_CREST_COLORS.crestRule,
  },
  profileHeaderInner: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingHorizontal: CCS_CREST_SPACING.xl,
    paddingBottom: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.md,
  },
  heroCover: {
    width: '100%',
    height: CCS_CREST_SAFE_AREA.top + 124,
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    overflow: 'hidden',
    position: 'relative',
  },
  coverImageScrim: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    backgroundColor: 'rgba(11, 25, 44, 0.24)',
  },
  heroCoverTopBar: {
    paddingTop: CCS_CREST_SAFE_AREA.top + CCS_CREST_SPACING.sm,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    zIndex: 2,
  },
  floatingBackButton: {
    width: CCS_CREST_SIZES.minTouchHeight,
    height: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.pill,
    backgroundColor: 'rgba(11, 25, 44, 0.56)',
    borderWidth: 0,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroCoverCaptionWrap: {
    position: 'absolute',
    right: CCS_CREST_SPACING.xl,
    bottom: CCS_CREST_SPACING.md,
    maxWidth: '64%',
    zIndex: 2,
  },
  coverFallbackLabel: {
    color: 'rgba(255, 255, 255, 0.92)',
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
    textShadowColor: 'rgba(8, 20, 38, 0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
  innerColumn: {
    width: '100%',
    maxWidth: CCS_CREST_SIZES.maxContentWidth,
    alignSelf: 'center',
    paddingTop: CCS_CREST_SPACING.xl,
    paddingHorizontal: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.xl,
  },
  avatarOverlapRow: {
    marginTop: -40,
    zIndex: 3,
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  headerMembershipBadge: {
    marginBottom: 4,
  },
  logoImage: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: CCS_CREST_COLORS.paperWhite,
  },
  logoMonogram: {
    width: 80,
    height: 80,
    borderRadius: 40,
    borderWidth: 4,
    borderColor: CCS_CREST_COLORS.paperWhite,
    backgroundColor: CCS_CREST_COLORS.laurelGold,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logoMonogramText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  identityBlock: {
    gap: 4,
  },
  orgTitle: {
    fontSize: 24,
    lineHeight: 30,
    fontWeight: '800',
    letterSpacing: -0.4,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  tierRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
  },
  tierText: {
    fontSize: 13.5,
    lineHeight: 19,
    fontWeight: '500',
    color: CCS_CREST_COLORS.inkMuted,
  },
  bioText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    fontSize: 14.5,
    lineHeight: 22,
    color: CCS_CREST_COLORS.inkSecondary,
    marginTop: CCS_CREST_SPACING.xs,
  },
  primaryCtaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginTop: CCS_CREST_SPACING.xs,
  },
  ctaButtonSlot: {
    flex: 1,
  },
  pillPrimaryButton: {
    width: '100%',
    backgroundColor: CCS_CREST_COLORS.heroBlue,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: 11,
    justifyContent: 'center',
    alignItems: 'center',
    ...CCS_CREST_SHADOWS.primaryButton,
  },
  pillPrimaryButtonText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontWeight: '700',
    fontSize: 14.5,
  },
  pillSecondaryButton: {
    width: '100%',
    backgroundColor: CCS_CREST_COLORS.slateWell,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: 11,
    justifyContent: 'center',
    alignItems: 'center',
  },
  pillSecondaryButtonText: {
    color: CCS_CREST_COLORS.inkPrimary,
    fontWeight: '600',
    fontSize: 14.5,
  },
  managementChipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: CCS_CREST_SPACING.sm,
  },
  pillChipButton: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderColor: CCS_CREST_COLORS.crestRuleStrong,
    borderWidth: 0,
    borderRadius: CCS_CREST_RADII.pill,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: 10,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionGroup: {
    gap: CCS_CREST_SPACING.sm,
  },
  sectionEyebrow: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    fontSize: 11.5,
    letterSpacing: 0.9,
    color: CCS_CREST_COLORS.inkMuted,
    paddingHorizontal: 2,
  },
  groupedCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    overflow: 'hidden',
    ...CCS_CREST_SHADOWS.card,
  },
  subOrgRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    paddingVertical: 14,
    minHeight: 68,
  },
  subOrgAvatarImage: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
  },
  subOrgAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  subOrgAvatarText: {
    color: CCS_CREST_COLORS.paperWhite,
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  subOrgRowMeta: {
    flex: 1,
    gap: 2,
  },
  subOrgName: {
    fontSize: 15,
    lineHeight: 20,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  subOrgStatusText: {
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: CCS_CREST_COLORS.inkMuted,
  },
  subOrgActionPill: {
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 0,
    paddingHorizontal: 16,
    paddingVertical: 7,
    minHeight: 34,
    justifyContent: 'center',
    alignItems: 'center',
  },
  subOrgActionPillText: {
    fontSize: 13,
    fontWeight: '600',
  },
  postsList: {
    gap: CCS_CREST_SPACING.md,
  },
  postCard: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.lg,
    gap: 6,
    ...CCS_CREST_SHADOWS.card,
  },
  postMetaTopRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: CCS_CREST_SPACING.sm,
  },
  postTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  postExpiryText: {
    marginTop: 2,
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
  sheet: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 0,
    borderColor: CCS_CREST_COLORS.crestRule,
    overflow: 'hidden',
    ...CCS_CREST_SHADOWS.card,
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
  bodyText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  mutedText: {
    fontSize: 13.5,
    lineHeight: 19,
    color: CCS_CREST_COLORS.inkMuted,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
    color: CCS_CREST_COLORS.inkMuted,
  },
  membershipBadge: {
    borderRadius: CCS_CREST_RADII.pill,
    borderWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 3,
  },
  membershipBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  expiredBadge: {
    backgroundColor: CCS_CREST_COLORS.laurelGoldSoft,
    borderColor: CCS_CREST_COLORS.laurelGoldBorder,
    borderWidth: 0,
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
  pickImageButton: {
    alignSelf: 'flex-start',
    marginBottom: CCS_CREST_SPACING.md,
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
    borderWidth: 0,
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
