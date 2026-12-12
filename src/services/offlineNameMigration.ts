import type { NameCipher } from './offlineNameCipher';
import type { SqliteDatabaseDriver } from './offlineAttendanceDb';

const ENCRYPTED_PREFIX = 'enc:v1:';

/**
 * Encrypts legacy plaintext display names left over from before at-rest
 * encryption. Retry-safe: already-encrypted and NULL names are skipped, and the
 * whole pass runs in one transaction so a failure leaves data untouched.
 */
export async function encryptLegacyNames(
  driver: SqliteDatabaseDriver,
  cipher: NameCipher
): Promise<void> {
  const rosterRows = await driver.getAllAsync<{
    event_id: string;
    profile_id: string;
    display_name: string;
  }>(
    `SELECT event_id, profile_id, display_name FROM local_event_roster
     WHERE display_name NOT LIKE '${ENCRYPTED_PREFIX}%'`
  );
  const scanRows = await driver.getAllAsync<{
    client_scan_id: string;
    display_name: string;
  }>(
    `SELECT client_scan_id, display_name FROM local_attendance_scans
     WHERE display_name IS NOT NULL AND display_name NOT LIKE '${ENCRYPTED_PREFIX}%'`
  );
  if (rosterRows.length === 0 && scanRows.length === 0) {
    return;
  }

  await driver.withTransactionAsync(async () => {
    for (const row of rosterRows) {
      await driver.runAsync(
        'UPDATE local_event_roster SET display_name = ? WHERE event_id = ? AND profile_id = ?',
        [cipher.encrypt(String(row.display_name)), row.event_id, row.profile_id]
      );
    }
    for (const row of scanRows) {
      await driver.runAsync(
        'UPDATE local_attendance_scans SET display_name = ? WHERE client_scan_id = ?',
        [cipher.encrypt(String(row.display_name)), row.client_scan_id]
      );
    }
  });
}
