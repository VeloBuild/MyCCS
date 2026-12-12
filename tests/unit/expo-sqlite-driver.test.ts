import {
  createExpoOfflineAttendanceStore,
  openExpoSqliteDatabase,
} from '../../src/services/expoSqliteDriver';

const mockDb = {
  execAsync: jest.fn(),
  runAsync: jest.fn(),
  getFirstAsync: jest.fn(),
  getAllAsync: jest.fn(),
  withTransactionAsync: jest.fn(),
};
const mockOpen = jest.fn();

jest.mock('expo-secure-store', () => ({
  getItemAsync: jest.fn(async () => null),
  setItemAsync: jest.fn(async () => undefined),
}));

jest.mock('expo-sqlite', () => ({
  openDatabaseAsync: (...args: unknown[]) => mockOpen(...args),
}));

describe('expoSqliteDriver', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    mockOpen.mockResolvedValue(mockDb);
    mockDb.runAsync.mockResolvedValue({ changes: 3, lastInsertRowId: 1 });
    mockDb.getFirstAsync.mockResolvedValue({ a: 1 });
    mockDb.getAllAsync.mockResolvedValue([{ a: 1 }]);
    mockDb.withTransactionAsync.mockImplementation(
      async (fn: () => Promise<void>) => fn()
    );
  });

  it('forwards params as mutable arrays, defaults to [], and maps changes', async () => {
    const driver = await openExpoSqliteDatabase('x.db');
    expect(mockOpen).toHaveBeenCalledWith('x.db');
    await expect(driver.runAsync('SQL', ['a', 1, null])).resolves.toEqual({
      changes: 3,
    });
    expect(mockDb.runAsync).toHaveBeenCalledWith('SQL', ['a', 1, null]);
    await driver.getFirstAsync('Q');
    expect(mockDb.getFirstAsync).toHaveBeenCalledWith('Q', []);
    await driver.getAllAsync('Q', ['z']);
    expect(mockDb.getAllAsync).toHaveBeenCalledWith('Q', ['z']);
  });

  it('propagates transaction failures', async () => {
    const driver = await openExpoSqliteDatabase('x.db');
    mockDb.withTransactionAsync.mockRejectedValueOnce(new Error('tx boom'));
    await expect(driver.withTransactionAsync(async () => undefined)).rejects.toThrow(
      'tx boom'
    );
  });

  it('opens the database once for concurrent store calls', async () => {
    const store = createExpoOfflineAttendanceStore();
    mockDb.execAsync.mockResolvedValue(undefined);
    mockDb.getFirstAsync.mockResolvedValue(null);
    mockDb.getAllAsync.mockResolvedValue([]);
    await Promise.all([store.init(), store.init()]);
    expect(mockOpen).toHaveBeenCalledTimes(1);
  });

  it('retries opening after a failed open', async () => {
    mockOpen.mockRejectedValueOnce(new Error('open fail'));
    const store = createExpoOfflineAttendanceStore();
    await expect(store.init()).rejects.toThrow('open fail');
    mockDb.execAsync.mockResolvedValue(undefined);
    mockDb.getFirstAsync.mockResolvedValue(null);
    mockDb.getAllAsync.mockResolvedValue([]);
    await expect(store.init()).resolves.toBeUndefined();
    expect(mockOpen).toHaveBeenCalledTimes(2);
  });
});
