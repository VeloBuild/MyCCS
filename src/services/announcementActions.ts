import { z } from 'zod';
import {
  AnnouncementSchema,
  IsoTimestampSchema,
  type Announcement,
  type RbacActor,
} from '../../shared/core-schema';
import type { DeptOrgSupabaseClient } from './deptOrg';

const UuidSchema = z.string().uuid();

const ANNOUNCEMENT_COLUMNS =
  'id, organization_id, title, content, global_visibility, published_at, expires_at, deleted_at';

export function canManageAnnouncement(
  actor: RbacActor,
  announcement: Pick<Announcement, 'organization_id' | 'global_visibility'>
): boolean {
  if (actor.isActive === false) {
    return false;
  }

  if (actor.role === 'admin') {
    return true;
  }

  if (announcement.organization_id === null) {
    return false;
  }

  return actor.memberships.some(
    (membership) =>
      membership.organization_id === announcement.organization_id &&
      membership.role === 'officer' &&
      membership.status === 'approved'
  );
}

export async function softDeleteAnnouncement(
  client: DeptOrgSupabaseClient,
  announcementId: string,
  deletedAtIso: string = new Date().toISOString()
): Promise<Announcement> {
  const parsedId = UuidSchema.parse(announcementId);
  const parsedDeletedAt = IsoTimestampSchema.parse(deletedAtIso);

  const { data, error } = await client
    .from('announcements')
    .update({ deleted_at: parsedDeletedAt })
    .eq('id', parsedId)
    .select(ANNOUNCEMENT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to delete announcement.');
  }

  return AnnouncementSchema.parse(data);
}

export async function restoreDeletedAnnouncement(
  client: DeptOrgSupabaseClient,
  announcementId: string
): Promise<Announcement> {
  const parsedId = UuidSchema.parse(announcementId);

  const { data, error } = await client
    .from('announcements')
    .update({ deleted_at: null })
    .eq('id', parsedId)
    .select(ANNOUNCEMENT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to restore deleted announcement.');
  }

  return AnnouncementSchema.parse(data);
}

export async function archiveAnnouncement(
  client: DeptOrgSupabaseClient,
  announcementId: string,
  archivedAtIso: string = new Date().toISOString()
): Promise<Announcement> {
  const parsedId = UuidSchema.parse(announcementId);
  const parsedArchivedAt = IsoTimestampSchema.parse(archivedAtIso);

  const { data, error } = await client
    .from('announcements')
    .update({ expires_at: parsedArchivedAt })
    .eq('id', parsedId)
    .select(ANNOUNCEMENT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to archive announcement.');
  }

  return AnnouncementSchema.parse(data);
}

export async function restoreArchivedAnnouncement(
  client: DeptOrgSupabaseClient,
  announcementId: string,
  previousExpiresAt: string | null
): Promise<Announcement> {
  const parsedId = UuidSchema.parse(announcementId);
  const parsedExpiresAt = IsoTimestampSchema.nullable().parse(previousExpiresAt);

  const { data, error } = await client
    .from('announcements')
    .update({ expires_at: parsedExpiresAt })
    .eq('id', parsedId)
    .select(ANNOUNCEMENT_COLUMNS)
    .single();

  if (error || !data) {
    throw new Error(error?.message ?? 'Failed to restore archived announcement.');
  }

  return AnnouncementSchema.parse(data);
}
