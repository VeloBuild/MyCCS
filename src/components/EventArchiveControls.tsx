import { Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import type { Announcement, Organization, RbacActor } from '../../shared/core-schema';
import { formatManilaDate, formatManilaDateTime } from '../../shared/dept-org';
import {
  canManageEvent,
  isEventHardDeleteCandidate,
  type ArchivedEvent,
  type VisibleEvent,
} from '../../shared/events';
import { useAppPreferences } from '../theme/appPreferences';
import {
  CCS_CREST_INTERACTION,
  CCS_CREST_RADII,
  CCS_CREST_SIZES,
  CCS_CREST_SPACING,
} from '../theme/ccsCrest';
import { ArchiveIcon, TrashIcon } from './AppIcons';
import { PeakSuccessBanner, SkeletonCard } from './UiPrimitives';

export interface EventArchiveBinding {
  archivedEvents: readonly ArchivedEvent[];
  archivedAnnouncements: readonly Announcement[];
  loading: boolean;
  mutating: boolean;
  errorMessage: string | null;
  actionMessage: string | null;
  onRefresh: () => Promise<void> | void;
  onArchive: (eventId: string) => Promise<boolean> | Promise<void> | void;
  onUnarchive: (eventId: string) => Promise<boolean> | Promise<void> | void;
  onDelete: (eventId: string) => Promise<boolean> | Promise<void> | void;
}

export type ConfirmFn = (
  title: string,
  message: string,
  confirmLabel: string,
  onConfirm: () => void,
  destructive?: boolean
) => void;

export const defaultConfirm: ConfirmFn = (
  title,
  message,
  confirmLabel,
  onConfirm,
  destructive = false
) => {
  Alert.alert(title, message, [
    { text: 'Cancel', style: 'cancel' },
    {
      text: confirmLabel,
      style: destructive ? 'destructive' : 'default',
      onPress: onConfirm,
    },
  ]);
};

/** Archive / delete actions for organizers on the event detail screen. */
export function EventArchiveActions({
  event,
  actor,
  binding,
  disabled = false,
  confirm = defaultConfirm,
  onArchived,
}: {
  event: VisibleEvent;
  actor: RbacActor;
  binding: EventArchiveBinding;
  disabled?: boolean;
  confirm?: ConfirmFn;
  onArchived?: () => void;
}) {
  const { colors } = useAppPreferences();
  if (!canManageEvent(actor, event, 'delete') || event.status === 'archived') {
    return null;
  }
  const busy = disabled || binding.mutating;
  const canHardDelete = isEventHardDeleteCandidate(event);

  const handleArchive = () =>
    confirm(
      'Archive this event?',
      'It will be hidden from event listings. Registered students and org members can still find it under Archived, and you can restore it later.',
      'Archive',
      () => {
        void Promise.resolve(binding.onArchive(event.id)).then((ok) => {
          if (ok !== false) {
            onArchived?.();
          }
        });
      }
    );

  const handleDelete = () =>
    confirm(
      'Delete this event permanently?',
      'This cannot be undone. Events with registrations or attendance cannot be deleted; archive them instead.',
      'Delete',
      () => {
        void Promise.resolve(binding.onDelete(event.id)).then((ok) => {
          if (ok !== false) {
            onArchived?.();
          }
        });
      },
      true
    );

  return (
    <View style={styles.actionsColumn}>
      <View style={styles.row}>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            { backgroundColor: colors.paperWhite, borderColor: colors.crestRuleStrong },
            pressed && styles.pressed,
            busy && styles.disabled,
          ]}
          onPress={handleArchive}
          disabled={busy}
          accessibilityRole="button"
          accessibilityLabel={`Archive ${event.title}`}
          accessibilityState={{ disabled: busy }}
          testID="event-archive-button"
        >
          <View style={styles.inline}>
            <ArchiveIcon size={16} color={colors.inkPrimary} />
            <Text style={[styles.buttonText, { color: colors.inkPrimary }]}>
              Archive
            </Text>
          </View>
        </Pressable>
        <Pressable
          style={({ pressed }) => [
            styles.button,
            {
              backgroundColor: colors.absentCrimsonSoft,
              borderColor: colors.absentCrimsonBorder,
            },
            pressed && styles.pressed,
            (busy || !canHardDelete) && styles.disabled,
          ]}
          onPress={handleDelete}
          disabled={busy || !canHardDelete}
          accessibilityRole="button"
          accessibilityLabel={`Delete ${event.title}`}
          accessibilityHint={
            canHardDelete
              ? 'Permanently deletes this event'
              : 'Unavailable because people registered. Archive instead.'
          }
          accessibilityState={{ disabled: busy || !canHardDelete }}
          testID="event-delete-button"
        >
          <View style={styles.inline}>
            <TrashIcon size={16} color={colors.absentCrimson} />
            <Text style={[styles.buttonText, { color: colors.absentCrimson }]}>
              Delete
            </Text>
          </View>
        </Pressable>
      </View>
      {!canHardDelete ? (
        <Text
          style={[styles.hint, { color: colors.inkMuted }]}
          testID="event-delete-blocked-hint"
        >
          People registered for this event, so it can only be archived.
        </Text>
      ) : null}
    </View>
  );
}

function orgName(orgs: readonly Organization[], id: string | null): string {
  if (id === null) {
    return 'Department-wide';
  }
  return orgs.find((o) => o.id === id)?.name ?? 'Organization';
}

/** Read-only archived list (events + announcements); organizers can restore events. */
export function ArchivedItemsPanel({
  actor,
  organizations,
  binding,
  confirm = defaultConfirm,
}: {
  actor: RbacActor;
  organizations: readonly Organization[];
  binding: EventArchiveBinding;
  confirm?: ConfirmFn;
}) {
  const { colors } = useAppPreferences();
  const card = { backgroundColor: colors.paperWhite, borderColor: colors.crestRule };
  const { archivedEvents, archivedAnnouncements } = binding;

  return (
    <View style={styles.panel} testID="archived-items-panel">
      {binding.errorMessage ? (
        <View
          style={[
            styles.banner,
            {
              backgroundColor: colors.absentCrimsonSoft,
              borderColor: colors.absentCrimsonBorder,
            },
          ]}
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          testID="archived-error-banner"
        >
          <Text style={[styles.bannerText, { color: colors.absentCrimson }]}>
            {binding.errorMessage}
          </Text>
        </View>
      ) : null}
      {binding.actionMessage ? (
        <PeakSuccessBanner
          title="Archive Updated"
          message={binding.actionMessage}
          testID="archived-action-banner"
        />
      ) : null}

      <Text
        style={[styles.sectionTitle, { color: colors.inkPrimary }]}
        accessibilityRole="header"
      >
        Archived Events
      </Text>
      {binding.loading && archivedEvents.length === 0 ? (
        <SkeletonCard label="Loading archived events" />
      ) : archivedEvents.length === 0 ? (
        <Text style={[styles.hint, { color: colors.inkMuted }]} testID="archived-events-empty">
          No archived events.
        </Text>
      ) : (
        archivedEvents.map((event) => {
          const canRestore = canManageEvent(actor, event, 'update');
          return (
            <View
              key={event.id}
              style={[styles.card, card]}
              testID={`archived-event-${event.id}`}
            >
              <Text style={[styles.cardTitle, { color: colors.inkPrimary }]}>
                {event.title}
              </Text>
              <Text style={[styles.meta, { color: colors.inkSecondary }]}>
                {`${orgName(organizations, event.organization_id)} · ${formatManilaDateTime(event.starts_at)}`}
              </Text>
              <Text style={[styles.meta, { color: colors.inkMuted }]}>
                {`Archived ${formatManilaDate(event.archived_at)}`}
              </Text>
              {canRestore ? (
                <Pressable
                  style={({ pressed }) => [
                    styles.button,
                    styles.restoreButton,
                    { backgroundColor: colors.paperWhite, borderColor: colors.crestRuleStrong },
                    pressed && styles.pressed,
                    binding.mutating && styles.disabled,
                  ]}
                  onPress={() =>
                    confirm(
                      'Restore this event?',
                      'It will appear in event listings again with its previous status.',
                      'Restore',
                      () => void binding.onUnarchive(event.id)
                    )
                  }
                  disabled={binding.mutating}
                  accessibilityRole="button"
                  accessibilityLabel={`Restore ${event.title}`}
                  accessibilityState={{ disabled: binding.mutating }}
                  testID={`archived-event-restore-${event.id}`}
                >
                  <Text style={[styles.buttonText, { color: colors.inkPrimary }]}>
                    Restore
                  </Text>
                </Pressable>
              ) : null}
            </View>
          );
        })
      )}

      <Text
        style={[styles.sectionTitle, { color: colors.inkPrimary }]}
        accessibilityRole="header"
      >
        Archived Announcements
      </Text>
      {binding.loading && archivedAnnouncements.length === 0 ? (
        <SkeletonCard label="Loading archived announcements" />
      ) : archivedAnnouncements.length === 0 ? (
        <Text
          style={[styles.hint, { color: colors.inkMuted }]}
          testID="archived-announcements-empty"
        >
          No archived announcements.
        </Text>
      ) : (
        archivedAnnouncements.map((item) => (
          <View
            key={item.id}
            style={[styles.card, card]}
            testID={`archived-announcement-${item.id}`}
          >
            <Text style={[styles.cardTitle, { color: colors.inkPrimary }]}>
              {item.title}
            </Text>
            <Text style={[styles.meta, { color: colors.inkSecondary }]} numberOfLines={3}>
              {item.content}
            </Text>
            <Text style={[styles.meta, { color: colors.inkMuted }]}>
              {`${orgName(organizations, item.organization_id)} · Archived ${
                item.expires_at ? formatManilaDate(item.expires_at) : ''
              }`}
            </Text>
          </View>
        ))
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  actionsColumn: { gap: CCS_CREST_SPACING.xs },
  row: { flexDirection: 'row', gap: CCS_CREST_SPACING.sm },
  inline: { flexDirection: 'row', alignItems: 'center', gap: CCS_CREST_SPACING.xs },
  button: {
    flex: 1,
    minHeight: CCS_CREST_SIZES.minTouchHeight,
    borderRadius: CCS_CREST_RADII.md,
    borderWidth: 1,
    paddingHorizontal: CCS_CREST_SPACING.lg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  restoreButton: { flex: 0, alignSelf: 'flex-start', marginTop: CCS_CREST_SPACING.sm },
  buttonText: { fontSize: 14, fontWeight: '600' },
  pressed: { opacity: CCS_CREST_INTERACTION.pressedOpacity },
  disabled: { opacity: CCS_CREST_INTERACTION.disabledOpacity },
  hint: { fontSize: 13, lineHeight: 19 },
  panel: { gap: CCS_CREST_SPACING.md },
  sectionTitle: { fontSize: 16, fontWeight: '700', marginTop: CCS_CREST_SPACING.sm },
  card: {
    borderRadius: CCS_CREST_RADII.lg,
    borderWidth: 1,
    padding: CCS_CREST_SPACING.md,
    gap: CCS_CREST_SPACING.xs,
  },
  cardTitle: { fontSize: 15, fontWeight: '700' },
  meta: { fontSize: 13, lineHeight: 19 },
  banner: { borderWidth: 1, borderRadius: CCS_CREST_RADII.md, padding: CCS_CREST_SPACING.md },
  bannerText: { fontSize: 13, fontWeight: '600' },
});
