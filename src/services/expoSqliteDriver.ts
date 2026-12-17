import * as SecureStore from 'expo-secure-store';
import { createNameCipher } from './offlineNameCipher';
import {
  createOfflineAttendanceStore,
  openDefaultOfflineAttendanceDriver,
  registerOfflineStoreCleaner,
  type OfflineAttendanceStore,
  type SqliteBindValue,
  type SqliteDatabaseDriver,
} from './offlineAttendanceDb';

export async function openExpoSqliteDatabase(
  databaseName: string
): Promise<SqliteDatabaseDriver> {
  // Lazy require keeps the native module out of module-load (and Jest) paths.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const SQLite = require('expo-sqlite') as typeof import('expo-sqlite');
  const db = await SQLite.openDatabaseAsync(databaseName);
  return {
    execAsync: (sql) => db.execAsync(sql),
    runAsync: async (sql, params = []) => {
      const res = await db.runAsync(sql, [...params]);
      return { changes: res.changes };
    },
    getFirstAsync: <T>(sql: string, params: readonly SqliteBindValue[] = []) =>
      db.getFirstAsync<T>(sql, [...params]),
    getAllAsync: <T>(sql: string, params: readonly SqliteBindValue[] = []) =>
      db.getAllAsync<T>(sql, [...params]),
    withTransactionAsync: (fn) => db.withTransactionAsync(fn),
  };
}

/**
 * Builds the offline attendance store with a lazily-opened expo-sqlite driver,
 * so the database is only opened on first scanner use.
 */
export function createExpoOfflineAttendanceStore(): OfflineAttendanceStore {
  let opened: Promise<SqliteDatabaseDriver> | null = null;
  const open = (): Promise<SqliteDatabaseDriver> => {
    if (!opened) {
      opened = openDefaultOfflineAttendanceDriver({
        openExpoSqliteDatabase,
      }).catch((err) => {
        opened = null;
        throw err;
      });
    }
    return opened;
  };

  const lazyDriver: SqliteDatabaseDriver = {
    execAsync: async (sql) => (await open()).execAsync(sql),
    runAsync: async (sql, params) => (await open()).runAsync(sql, params),
    getFirstAsync: async (sql, params) =>
      (await open()).getFirstAsync(sql, params),
    getAllAsync: async (sql, params) =>
      (await open()).getAllAsync(sql, params),
    withTransactionAsync: async (fn) =>
      (await open()).withTransactionAsync(fn),
  };
  const store = createOfflineAttendanceStore(
    lazyDriver,
    createNameCipher({
      getItemAsync: (k) => SecureStore.getItemAsync(k),
      setItemAsync: (k, v) => SecureStore.setItemAsync(k, v),
    })
  );
  // Sign-out / account deletion erases this store via clearOfflineAttendanceOnSignOut().
  registerOfflineStoreCleaner(() => store.clearAllData());
  return store;
}
