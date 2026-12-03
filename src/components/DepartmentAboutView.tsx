import { useEffect, useRef, useState } from 'react';
import {
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  canManageDepartmentInfo,
  DepartmentInfoCreateInputSchema,
  DepartmentInfoUpdateInputSchema,
  type DepartmentInfo,
  type DepartmentInfoCreateInput,
  type DepartmentInfoUpdateInput,
  type DepartmentLeadershipEntry,
  type RbacActor,
} from '../../shared/core-schema';
import {
  formatManilaDate,
  normalizeDepartmentContacts,
} from '../../shared/dept-org';
import { MailIcon, MapPinIcon, ShieldIcon } from './AppIcons';
import {
  CCS_CREST_COLORS,
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SHADOWS,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
  CCS_CREST_TYPOGRAPHY,
} from '../theme/ccsCrest';

export interface DepartmentAboutViewProps {
  departmentInfo: DepartmentInfo | null;
  actor: RbacActor;
  mode: 'view' | 'edit';
  busy?: boolean;
  onEnterEdit: () => void;
  onCancelEdit: () => void;
  onCreate: (input: DepartmentInfoCreateInput) => Promise<void>;
  onSave: (id: string, input: DepartmentInfoUpdateInput) => Promise<void>;
}

function escapeLeadershipField(value: string): string {
  return value
    .replace(/\\/g, '\\\\')
    .replace(/\|/g, '\\|')
    .replace(/\r/g, '\\r')
    .replace(/\n/g, '\\n');
}

function unescapeLeadershipField(rawField: string): string {
  let result = '';
  for (let i = 0; i < rawField.length; i += 1) {
    const ch = rawField[i];
    if (ch === '\\' && i + 1 < rawField.length) {
      const next = rawField[i + 1];
      if (next === '\\' || next === '|') {
        result += next;
        i += 1;
        continue;
      }
      if (next === 'r') {
        result += '\r';
        i += 1;
        continue;
      }
      if (next === 'n') {
        result += '\n';
        i += 1;
        continue;
      }
    }
    result += ch;
  }
  return result;
}

function splitLeadershipFields(line: string): string[] {
  const fields: string[] = [];
  let current = '';
  let escaping = false;

  for (let i = 0; i < line.length; i += 1) {
    const ch = line[i];
    if (escaping) {
      current += ch;
      escaping = false;
      continue;
    }
    if (ch === '\\') {
      current += ch;
      escaping = true;
      continue;
    }
    if (ch === '|') {
      fields.push(current);
      current = '';
      continue;
    }
    current += ch;
  }

  fields.push(current);
  return fields;
}

export function formatLeadershipLines(
  entries: readonly DepartmentLeadershipEntry[]
): string {
  return entries
    .map((entry) => {
      const name = escapeLeadershipField(entry.name);
      const title = escapeLeadershipField(entry.title);
      return entry.email
        ? `${name} | ${title} | ${escapeLeadershipField(entry.email)}`
        : `${name} | ${title}`;
    })
    .join('\n');
}

export function parseLeadershipLines(raw: string): DepartmentLeadershipEntry[] {
  const entries: DepartmentLeadershipEntry[] = [];
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line.length === 0) {
      continue;
    }

    const parts = splitLeadershipFields(line).map((part) =>
      unescapeLeadershipField(part.trim())
    );
    const [name = '', title = '', email = ''] = parts;
    if (
      parts.length < 2 ||
      parts.length > 3 ||
      name.trim().length === 0 ||
      title.trim().length === 0
    ) {
      throw new Error(
        'Each leadership line must use "Name | Title" or "Name | Title | email".'
      );
    }

    entries.push(
      email.trim().length > 0 ? { name, title, email } : { name, title }
    );
  }
  return entries;
}

function areLeadershipEntriesEqual(
  a: readonly DepartmentLeadershipEntry[],
  b: readonly DepartmentLeadershipEntry[]
): boolean {
  if (a.length !== b.length) {
    return false;
  }
  return a.every(
    (entry, index) =>
      entry.name === b[index].name &&
      entry.title === b[index].title &&
      (entry.email ?? '') === (b[index].email ?? '')
  );
}

function readContactString(
  contactJson: Record<string, unknown>,
  key: string
): string {
  const value = contactJson[key];
  return typeof value === 'string' ? value : '';
}

interface DepartmentEditFormProps {
  departmentInfo: DepartmentInfo | null;
  busy: boolean;
  onCancelEdit: () => void;
  onCreate: (input: DepartmentInfoCreateInput) => Promise<void>;
  onSave: (id: string, input: DepartmentInfoUpdateInput) => Promise<void>;
}

function DepartmentEditForm({
  departmentInfo,
  busy,
  onCancelEdit,
  onCreate,
  onSave,
}: DepartmentEditFormProps) {
  const initialTitleRef = useRef(departmentInfo?.title ?? '');
  const initialAboutRef = useRef(departmentInfo?.about_markdown ?? '');
  const initialLeadershipEntriesRef = useRef<readonly DepartmentLeadershipEntry[]>(
    departmentInfo?.leadership_json ?? []
  );
  const initialLeadershipRef = useRef(
    departmentInfo ? formatLeadershipLines(departmentInfo.leadership_json) : ''
  );
  const initialOfficeRawRef = useRef<unknown>(
    departmentInfo?.contact_json.office
  );
  const initialEmailRawRef = useRef<unknown>(
    departmentInfo?.contact_json.email
  );

  const [title, setTitle] = useState(initialTitleRef.current);
  const [aboutMarkdown, setAboutMarkdown] = useState(initialAboutRef.current);
  const [contactOffice, setContactOffice] = useState(
    departmentInfo ? readContactString(departmentInfo.contact_json, 'office') : ''
  );
  const [officeDirty, setOfficeDirty] = useState(false);
  const [contactEmail, setContactEmail] = useState(
    departmentInfo ? readContactString(departmentInfo.contact_json, 'email') : ''
  );
  const [emailDirty, setEmailDirty] = useState(false);
  const [leadershipText, setLeadershipText] = useState(
    initialLeadershipRef.current
  );
  const [validationError, setValidationError] = useState<string | null>(null);

  const mountedRef = useRef(true);
  const submittingRef = useRef(false);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const isCreating = departmentInfo === null;

  const handleSubmit = async () => {
    if (busy || submittingRef.current) {
      return;
    }

    setValidationError(null);

    if (isCreating) {
      let leadershipEntries: DepartmentLeadershipEntry[];
      try {
        leadershipEntries = parseLeadershipLines(leadershipText);
      } catch (err) {
        setValidationError(
          err instanceof Error ? err.message : 'Invalid leadership entries.'
        );
        return;
      }

      const nextContacts: Record<string, unknown> = {};
      const trimmedOffice = contactOffice.trim();
      const trimmedEmail = contactEmail.trim();
      if (trimmedOffice.length > 0) {
        nextContacts.office = trimmedOffice;
      }
      if (trimmedEmail.length > 0) {
        nextContacts.email = trimmedEmail;
      }

      const rawPayload = {
        title,
        about_markdown: aboutMarkdown,
        leadership_json: leadershipEntries,
        contact_json: nextContacts,
      };

      const parsed = DepartmentInfoCreateInputSchema.safeParse(rawPayload);
      if (!parsed.success) {
        setValidationError(
          parsed.error.issues[0]?.message ?? 'Invalid department details.'
        );
        return;
      }

      submittingRef.current = true;
      try {
        await onCreate(parsed.data);
      } catch (err) {
        if (mountedRef.current) {
          setValidationError(
            err instanceof Error
              ? err.message
              : 'Failed to create department info.'
          );
        }
      } finally {
        submittingRef.current = false;
      }
      return;
    }

    const updatePayload: Record<string, unknown> = {};
    if (title !== initialTitleRef.current) {
      updatePayload.title = title;
    }
    if (aboutMarkdown !== initialAboutRef.current) {
      updatePayload.about_markdown = aboutMarkdown;
    }
    if (leadershipText !== initialLeadershipRef.current) {
      let parsedLeadership: DepartmentLeadershipEntry[];
      try {
        parsedLeadership = parseLeadershipLines(leadershipText);
      } catch (err) {
        setValidationError(
          err instanceof Error ? err.message : 'Invalid leadership entries.'
        );
        return;
      }
      if (
        !areLeadershipEntriesEqual(
          parsedLeadership,
          initialLeadershipEntriesRef.current
        )
      ) {
        updatePayload.leadership_json = parsedLeadership;
      }
    }
    if (officeDirty || emailDirty) {
      const nextContacts: Record<string, unknown> = {
        ...departmentInfo.contact_json,
      };
      let contactsChanged = false;
      if (officeDirty) {
        const trimmedOffice = contactOffice.trim();
        const initialOffice = initialOfficeRawRef.current;
        if (trimmedOffice.length > 0) {
          if (initialOffice !== trimmedOffice) {
            nextContacts.office = trimmedOffice;
            contactsChanged = true;
          }
        } else if (initialOffice !== undefined) {
          delete nextContacts.office;
          contactsChanged = true;
        }
      }
      if (emailDirty) {
        const trimmedEmail = contactEmail.trim();
        const initialEmail = initialEmailRawRef.current;
        if (trimmedEmail.length > 0) {
          if (initialEmail !== trimmedEmail) {
            nextContacts.email = trimmedEmail;
            contactsChanged = true;
          }
        } else if (initialEmail !== undefined) {
          delete nextContacts.email;
          contactsChanged = true;
        }
      }
      if (contactsChanged) {
        updatePayload.contact_json = nextContacts;
      }
    }

    const parsed = DepartmentInfoUpdateInputSchema.safeParse(updatePayload);
    if (!parsed.success) {
      setValidationError(
        parsed.error.issues[0]?.message ?? 'Invalid department details.'
      );
      return;
    }

    submittingRef.current = true;
    try {
      await onSave(departmentInfo.id, parsed.data);
    } catch (err) {
      if (mountedRef.current) {
        setValidationError(
          err instanceof Error ? err.message : 'Failed to save department info.'
        );
      }
    } finally {
      submittingRef.current = false;
    }
  };

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.innerColumn}>
      <View style={styles.sheet} testID="department-edit-form">
        <Text style={styles.headline}>
          {isCreating ? 'Add Department Info' : 'Edit Department Info'}
        </Text>

        <Text style={styles.fieldLabel}>Department Title</Text>
        <TextInput
          style={styles.input}
          value={title}
          onChangeText={setTitle}
          placeholder="College of Information Technology and Computer Science"
          placeholderTextColor={CCS_CREST_COLORS.inkMuted}
          testID="dept-edit-title-input"
        />

        <Text style={styles.fieldLabel}>About Overview</Text>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={aboutMarkdown}
          onChangeText={setAboutMarkdown}
          multiline
          placeholder="Department mission, programs, and office notes"
          placeholderTextColor={CCS_CREST_COLORS.inkMuted}
          testID="dept-edit-about-input"
        />

        <Text style={styles.fieldLabel}>Office Location</Text>
        <TextInput
          style={styles.input}
          value={contactOffice}
          onChangeText={(value) => {
            setOfficeDirty(true);
            setContactOffice(value);
          }}
          placeholder="CCS Faculty Room, 3F"
          placeholderTextColor={CCS_CREST_COLORS.inkMuted}
          testID="dept-edit-office-input"
        />

        <Text style={styles.fieldLabel}>Contact Email</Text>
        <TextInput
          style={styles.input}
          value={contactEmail}
          onChangeText={(value) => {
            setEmailDirty(true);
            setContactEmail(value);
          }}
          autoCapitalize="none"
          keyboardType="email-address"
          placeholder="ccs@lpunetwork.edu.ph"
          placeholderTextColor={CCS_CREST_COLORS.inkMuted}
          testID="dept-edit-email-input"
        />

        <Text style={styles.fieldLabel}>
          Leadership Directory (Name | Title | email per line)
        </Text>
        <TextInput
          style={[styles.input, styles.multilineInput]}
          value={leadershipText}
          onChangeText={setLeadershipText}
          multiline
          placeholder="Dr. Maria Santos | Dean | maria.santos@lpunetwork.edu.ph"
          placeholderTextColor={CCS_CREST_COLORS.inkMuted}
          testID="dept-edit-leadership-input"
        />

        {validationError ? (
          <Text
            style={styles.errorText}
            accessibilityRole="alert"
            accessibilityLiveRegion="polite"
            testID="dept-form-error"
          >
            {validationError}
          </Text>
        ) : null}

        <View style={styles.actionRow}>
          <Pressable
            style={({ pressed }) => [
              styles.primaryButton,
              pressed && styles.primaryButtonPressed,
              busy && styles.buttonDisabled,
            ]}
            onPress={() => void handleSubmit()}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            testID="dept-save-button"
          >
            <Text style={styles.primaryButtonText}>
              {isCreating ? 'Save Department Info' : 'Save Changes'}
            </Text>
          </Pressable>
          <Pressable
            style={({ pressed }) => [
              styles.secondaryButton,
              pressed && styles.pressed,
              busy && styles.buttonDisabled,
            ]}
            onPress={onCancelEdit}
            disabled={busy}
            accessibilityRole="button"
            accessibilityState={{ disabled: busy }}
            testID="dept-cancel-button"
          >
            <Text style={styles.secondaryButtonText}>Cancel</Text>
          </Pressable>
        </View>
      </View>
      </View>
    </ScrollView>
  );
}

export function DepartmentAboutView({
  departmentInfo,
  actor,
  mode,
  busy = false,
  onEnterEdit,
  onCancelEdit,
  onCreate,
  onSave,
}: DepartmentAboutViewProps) {
  const canEdit = canManageDepartmentInfo(actor);

  if (canEdit && mode === 'edit') {
    return (
      <DepartmentEditForm
        key={departmentInfo?.id ?? 'new'}
        departmentInfo={departmentInfo}
        busy={busy}
        onCancelEdit={onCancelEdit}
        onCreate={onCreate}
        onSave={onSave}
      />
    );
  }

  if (!departmentInfo) {
    return (
      <View style={styles.content}>
        <View style={styles.sheet} testID="department-empty-state">
          <Text style={styles.headline}>Department Information</Text>
          <Text style={styles.bodyText}>
            CCS department details have not been published yet.
          </Text>
          {canEdit ? (
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                styles.inlineEditButton,
                pressed && styles.primaryButtonPressed,
                busy && styles.buttonDisabled,
              ]}
              onPress={onEnterEdit}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              testID="dept-create-button"
            >
              <Text style={styles.primaryButtonText}>Add Department Info</Text>
            </Pressable>
          ) : null}
        </View>
      </View>
    );
  }

  const contacts = normalizeDepartmentContacts(departmentInfo.contact_json);

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.innerColumn} testID="department-about-view">
        <View style={styles.card}>
          <View style={styles.heroBannerRow}>
            <View style={styles.deptIconTile} accessibilityElementsHidden>
              <ShieldIcon size={22} color={CCS_CREST_COLORS.heroBlue} />
            </View>
            <View style={styles.heroTitleCol}>
              <Text style={styles.displayTitle} testID="department-title">
                {departmentInfo.title}
              </Text>
              <Text style={styles.metaText}>
                {`Updated ${formatManilaDate(departmentInfo.updated_at)}`}
              </Text>
            </View>
          </View>

          <Text style={styles.bodyText} testID="department-about-body">
            {departmentInfo.about_markdown}
          </Text>

          {canEdit ? (
            <Pressable
              style={({ pressed }) => [
                styles.primaryButton,
                styles.inlineEditButton,
                pressed && styles.primaryButtonPressed,
                busy && styles.buttonDisabled,
              ]}
              onPress={onEnterEdit}
              disabled={busy}
              accessibilityRole="button"
              accessibilityState={{ disabled: busy }}
              testID="dept-edit-button"
            >
              <Text style={styles.primaryButtonText}>Edit Department Info</Text>
            </Pressable>
          ) : null}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionHeading}>Leadership & Faculty</Text>
          {departmentInfo.leadership_json.length === 0 ? (
            <Text style={styles.mutedText}>No leadership entries listed.</Text>
          ) : (
            departmentInfo.leadership_json.map((leader, index) => {
              const initials = leader.name
                .trim()
                .split(/\s+/)
                .slice(0, 2)
                .map((p) => p.charAt(0).toUpperCase())
                .join('');
              return (
                <View
                  key={`${leader.name}-${leader.title}-${index}`}
                  style={[styles.leaderRow, index > 0 && styles.rowRule]}
                >
                  <View style={styles.leaderAvatar} accessibilityElementsHidden>
                    <Text style={styles.leaderAvatarText}>
                      {initials || 'CS'}
                    </Text>
                  </View>
                  <View style={styles.leaderMeta}>
                    <Text style={styles.rowTitle}>{leader.name}</Text>
                    <Text style={styles.bodyText}>{leader.title}</Text>
                    {leader.email ? (
                      <Text style={styles.mutedText}>{leader.email}</Text>
                    ) : null}
                  </View>
                </View>
              );
            })
          )}
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionHeading}>Contact Details</Text>
          {contacts.length === 0 ? (
            <Text style={styles.mutedText}>No contact details listed.</Text>
          ) : (
            <View style={styles.contactGrid}>
              {contacts.map((contact, index) => {
                const isEmail = contact.label.toLowerCase().includes('email');
                return (
                  <View
                    key={`${contact.label}-${index}`}
                    style={styles.contactTile}
                  >
                    <View
                      style={styles.contactIconTile}
                      accessibilityElementsHidden
                    >
                      {isEmail ? (
                        <MailIcon size={16} color={CCS_CREST_COLORS.heroBlue} />
                      ) : (
                        <MapPinIcon
                          size={16}
                          color={CCS_CREST_COLORS.heroBlue}
                        />
                      )}
                    </View>
                    <View style={styles.contactTileBody}>
                      <Text style={styles.fieldLabel}>{contact.label}</Text>
                      <Text style={styles.contactValue}>{contact.value}</Text>
                    </View>
                  </View>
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
  sheet: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.xl,
    ...CCS_CREST_SHADOWS.card,
  },
  card: {
    backgroundColor: CCS_CREST_COLORS.paperWhite,
    borderRadius: CCS_CREST_RADII.xl,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.xl,
    gap: CCS_CREST_SPACING.md,
    ...CCS_CREST_SHADOWS.card,
  },
  heroBannerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
  },
  deptIconTile: {
    width: 48,
    height: 48,
    borderRadius: CCS_CREST_RADII.md,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTitleCol: {
    flex: 1,
    gap: 2,
  },
  displayTitle: {
    fontSize: 19,
    fontWeight: '700',
    lineHeight: 25,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  headline: {
    ...CCS_CREST_TYPOGRAPHY.headline,
    color: CCS_CREST_COLORS.inkPrimary,
    marginBottom: CCS_CREST_SPACING.md,
  },
  sectionHeading: {
    ...CCS_CREST_TYPOGRAPHY.title,
    fontSize: 16,
    color: CCS_CREST_COLORS.inkPrimary,
  },
  leaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    paddingVertical: CCS_CREST_SPACING.sm,
  },
  leaderAvatar: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  leaderAvatarText: {
    fontSize: 13,
    fontWeight: '700',
    color: CCS_CREST_COLORS.heroBlue,
  },
  leaderMeta: {
    flex: 1,
    gap: 2,
  },
  contactGrid: {
    gap: CCS_CREST_SPACING.sm,
  },
  contactTile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: CCS_CREST_SPACING.md,
    backgroundColor: CCS_CREST_COLORS.inputBg,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    borderColor: CCS_CREST_COLORS.crestRule,
    padding: CCS_CREST_SPACING.md,
  },
  contactIconTile: {
    width: 38,
    height: 38,
    borderRadius: CCS_CREST_RADII.sm,
    backgroundColor: CCS_CREST_COLORS.circuitTint,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contactTileBody: {
    flex: 1,
    gap: 2,
  },
  contactValue: {
    fontSize: 14,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: CCS_CREST_COLORS.inkPrimary,
  },
  bodyText: {
    ...CCS_CREST_TYPOGRAPHY.body,
    color: CCS_CREST_COLORS.inkSecondary,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '600',
    color: CCS_CREST_COLORS.inkMuted,
  },
  mutedText: {
    fontSize: 13,
    color: CCS_CREST_COLORS.inkMuted,
  },
  rowRule: {
    borderTopWidth: 1,
    borderTopColor: CCS_CREST_COLORS.crestRule,
  },
  fieldLabel: {
    ...CCS_CREST_TYPOGRAPHY.microLabel,
    color: CCS_CREST_COLORS.inkMuted,
    marginBottom: 4,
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
    minHeight: 88,
    textAlignVertical: 'top',
  },
  inlineEditButton: {
    alignSelf: 'flex-start',
  },
  actionRow: {
    flexDirection: 'row',
    gap: CCS_CREST_SPACING.sm,
    marginTop: CCS_CREST_SPACING.sm,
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
    fontSize: 14,
  },
  errorText: {
    color: CCS_CREST_COLORS.absentCrimson,
    fontSize: 13,
    fontWeight: '600',
    marginBottom: CCS_CREST_SPACING.sm,
  },
});
