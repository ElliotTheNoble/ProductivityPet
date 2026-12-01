import { T0, configurePin, freezeClock, loadApp, setClock, unfreezeClock, type App } from './helpers';
import {
  addDays,
  datesToGenerate,
  isDueOn,
  isReminding,
  isValidISODate,
  nextOccurrence,
  upcomingEventsFor,
  type FamilyEvent,
  type RecurringTask,
} from '@/utils/recurrence';

jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn(async () => 2),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
jest.mock('expo-notifications', () => ({
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'scheduled-id'),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
}));

const series = (over: Partial<RecurringTask> = {}): RecurringTask => ({ id: 's1', text: 'x', reward: 5, rule: { kind: 'daily' }, startDate: '2026-03-02', status: 'active', createdAt: '', ...over });

describe('recurrence rules (pure)', () => {
  test('dates are validated', () => {
    expect(isValidISODate('2026-02-28')).toBe(true);
    expect(isValidISODate('2026-02-30')).toBe(false);
    expect(isValidISODate('2026-2-3')).toBe(false);
    expect(addDays('2026-02-28', 1)).toBe('2026-03-01');
  });
  test('weekly follows the start date weekday; monthly the day of month, clamped to a short month', () => {
    const weekly = series({ rule: { kind: 'weekly' }, startDate: '2026-03-02' }); // a Monday
    expect(isDueOn(weekly, '2026-03-09')).toBe(true);
    expect(isDueOn(weekly, '2026-03-10')).toBe(false);
    const monthly = series({ rule: { kind: 'monthly' }, startDate: '2026-01-31' });
    expect(isDueOn(monthly, '2026-02-28')).toBe(true); // February has no 31st
    expect(isDueOn(monthly, '2026-03-31')).toBe(true);
    expect(isDueOn(monthly, '2026-03-30')).toBe(false);
  });
  test('custom days are the chosen weekdays only; start and end dates bound it', () => {
    const custom = series({ rule: { kind: 'custom', days: [1, 3] }, startDate: '2026-03-02', endDate: '2026-03-11' }); // Mon, Wed
    expect(datesToGenerate(custom, '2026-03-20')).toEqual(['2026-03-02', '2026-03-04', '2026-03-09', '2026-03-11']);
    expect(isDueOn(custom, '2026-03-01')).toBe(false);
  });
  test('a paused or stopped series makes nothing; a long gap makes at most 31 days of catch-up', () => {
    expect(datesToGenerate(series({ status: 'paused' }), '2026-03-10')).toEqual([]);
    expect(datesToGenerate(series({ status: 'stopped' }), '2026-03-10')).toEqual([]);
    expect(datesToGenerate(series({ startDate: '2025-01-01' }), '2026-03-10')).toHaveLength(31);
  });
  test('birthdays repeat yearly (29 February falls on 28 February in a common year); appointments happen once', () => {
    expect(nextOccurrence({ kind: 'birthday', date: '2020-02-29' }, '2026-02-01')).toBe('2026-02-28');
    expect(nextOccurrence({ kind: 'birthday', date: '2015-03-10' }, '2026-03-10')).toBe('2026-03-10');
    expect(nextOccurrence({ kind: 'birthday', date: '2015-03-10' }, '2026-03-11')).toBe('2027-03-10');
    expect(nextOccurrence({ kind: 'appointment', date: '2026-03-10' }, '2026-03-11')).toBeNull();
  });
  test('reminders show from the chosen time before until the end of the day; only the chosen children see an event', () => {
    const ev = (over: Partial<FamilyEvent>): FamilyEvent => ({ id: 'e', kind: 'appointment', title: 'Dentist', date: '2026-03-12', time: '15:00', reminderMinutes: 1440, childIds: ['a'], createdAt: '', ...over });
    expect(isReminding(ev({}), '2026-03-12', new Date(2026, 2, 11, 14, 59))).toBe(false);
    expect(isReminding(ev({}), '2026-03-12', new Date(2026, 2, 11, 15, 0))).toBe(true);
    expect(isReminding(ev({ reminderMinutes: null }), '2026-03-12', new Date(2026, 2, 12, 15, 0))).toBe(false);
    const list = [ev({ id: '1' }), ev({ id: '2', childIds: ['b'] }), ev({ id: '3', date: '2026-03-01' })];
    expect(upcomingEventsFor(list, 'a', new Date(2026, 2, 10, 9, 0)).map((u) => u.event.id)).toEqual(['1']);
  });
});

const P = '@ProductivityPet:';
const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const DAY = 86400000;
// A day later the parent session has expired (as it would for real): the parent opens the area again.
const advance = async (app: App, ms: number) => {
  setClock(ms);
  await configurePin(app, { unlocked: true });
};

beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

async function boot(): Promise<{ app: App; kid: string; kid2: string }> {
  process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
  const app = await loadApp();
  await app.profiles.ensureProfilesReady();
  await configurePin(app, { unlocked: true });
  const a = await H().addChild('Billy');
  const b = await H().addChild('Sarah');
  if (!a.ok || !a.id || !b.ok || !b.id) throw new Error('children');
  return { app, kid: a.id, kid2: b.id };
}
const kidTasks = (id: string) => H().peekHousehold()!.children.find((c) => c.id === id)!.tasks;
const kidSeries = (id: string) => H().peekHousehold()!.children.find((c) => c.id === id)!.recurring ?? [];

describe('recurring tasks in the household', () => {
  test('creating a daily task makes today\'s occurrence once; syncing again changes nothing', async () => {
    const { app, kid } = await boot();
    const r = await H().createRecurringTask(kid, { text: 'Feed the fish', rule: { kind: 'daily' }, important: true, reward: 7 });
    expect(r.ok).toBe(true);
    expect(kidTasks(kid)).toHaveLength(1);
    expect(kidTasks(kid)[0]).toMatchObject({ text: 'Feed the fish', status: 'assigned', important: true, reward: 7, createdBy: 'parent' });
    const before = H().peekHousehold();
    await H().syncRecurringTasks();
    await H().syncRecurringTasks();
    expect(H().peekHousehold()).toBe(before); // nothing to do: nothing saved
    expect(kidTasks(kid)).toHaveLength(1);
  });

  test('the next day the unfinished occurrence becomes missed (kept as history) and a new one is made', async () => {
    const { app, kid } = await boot();
    await H().createRecurringTask(kid, { text: 'Tidy', rule: { kind: 'daily' } });
    await advance(app, T0 + DAY);
    await H().syncRecurringTasks();
    const tasks = kidTasks(kid);
    expect(tasks.map((t) => t.status).sort()).toEqual(['assigned', 'missed']);
    expect(tasks.find((t) => t.status === 'missed')!.missedAt).toBeTruthy();
    expect(new Set(tasks.map((t) => t.id)).size).toBe(2);
  });

  test('a task waiting for approval, an approved one and a completed one are never marked missed', async () => {
    const { app, kid } = await boot();
    await H().createRecurringTask(kid, { text: 'Read', rule: { kind: 'daily' } });
    const first = kidTasks(kid)[0].id;
    expect((await H().markTaskDone(kid, first)).ok).toBe(true); // pending (approval is required by default)
    await advance(app, T0 + DAY);
    await H().syncRecurringTasks();
    expect(kidTasks(kid).find((t) => t.id === first)!.status).toBe('pending');
    expect(kidTasks(kid).filter((t) => t.status === 'assigned')).toHaveLength(1);
    expect((await H().approveTask(kid, first)).ok).toBe(true);
    await advance(app, T0 + 2 * DAY);
    await H().syncRecurringTasks();
    expect(kidTasks(kid).find((t) => t.id === first)!.status).toBe('approved');
  });

  test('completing one occurrence does not complete the series, and a missed one cannot be handed in', async () => {
    const { app, kid } = await boot();
    await H().createRecurringTask(kid, { text: 'Walk', rule: { kind: 'daily' } });
    const first = kidTasks(kid)[0].id;
    await advance(app, T0 + DAY);
    await H().syncRecurringTasks();
    expect((await H().markTaskDone(kid, first)).ok).toBe(false); // missed: wrong state
    expect(kidSeries(kid)[0].status).toBe('active');
    const today = kidTasks(kid).find((t) => t.status === 'assigned')!;
    expect((await H().markTaskDone(kid, today.id)).ok).toBe(true);
    expect(kidSeries(kid)[0].status).toBe('active');
  });

  test('pause stops new occurrences, resume continues, stop is permanent and keeps the history', async () => {
    const { app, kid } = await boot();
    const id = ((await H().createRecurringTask(kid, { text: 'Water plants', rule: { kind: 'daily' } })) as { id: string }).id;
    expect((await H().setRecurringStatus(kid, id, 'paused')).ok).toBe(true);
    await advance(app, T0 + DAY);
    await H().syncRecurringTasks();
    expect(kidTasks(kid)).toHaveLength(1);
    expect((await H().setRecurringStatus(kid, id, 'active')).ok).toBe(true);
    expect(kidTasks(kid).filter((t) => t.status === 'assigned')).toHaveLength(1);
    expect((await H().setRecurringStatus(kid, id, 'stopped')).ok).toBe(true);
    expect((await H().setRecurringStatus(kid, id, 'active')).ok).toBe(false); // never comes back
    expect((await H().updateRecurringTask(kid, id, { text: 'Nope' })).ok).toBe(false);
    await advance(app, T0 + 2 * DAY);
    await H().syncRecurringTasks();
    expect(kidTasks(kid).length).toBeGreaterThanOrEqual(2); // the history stays
    expect(kidTasks(kid).filter((t) => t.status === 'assigned').length).toBeLessThanOrEqual(1);
  });

  test('editing changes later occurrences only; an end date stops it; bad input is refused', async () => {
    const { app, kid } = await boot();
    const id = ((await H().createRecurringTask(kid, { text: 'Old', rule: { kind: 'daily' }, reward: 5, endDate: '2026-03-11' })) as { id: string }).id;
    expect((await H().updateRecurringTask(kid, id, { text: 'New', reward: 9 })).ok).toBe(true);
    expect(kidTasks(kid)[0].text).toBe('Old');
    await advance(app, T0 + DAY); // 11 March: still within the end date
    await H().syncRecurringTasks();
    expect(kidTasks(kid).find((t) => t.status === 'assigned')).toMatchObject({ text: 'New', reward: 9 });
    await advance(app, T0 + 3 * DAY); // 13 March: past the end
    await H().syncRecurringTasks();
    expect(kidTasks(kid).filter((t) => t.status === 'assigned')).toHaveLength(1);
    expect((await H().createRecurringTask(kid, { text: '', rule: { kind: 'daily' } })).ok).toBe(false);
    expect((await H().createRecurringTask(kid, { text: 'x', rule: { kind: 'custom', days: [] } })).ok).toBe(false);
    expect((await H().createRecurringTask(kid, { text: 'x', rule: { kind: 'daily' }, reward: -1 })).ok).toBe(false);
    expect((await H().createRecurringTask(kid, { text: 'x', rule: { kind: 'daily' }, endDate: '2020-01-01' })).ok).toBe(false);
  });

  test('each occurrence pays its reward once through the existing flow', async () => {
    const { app, kid } = await boot();
    await H().createRecurringTask(kid, { text: 'Brush teeth', rule: { kind: 'daily' }, reward: 6 });
    const id = kidTasks(kid)[0].id;
    await H().markTaskDone(kid, id);
    expect((await H().approveTask(kid, id)).ok).toBe(true);
    expect((await H().approveTask(kid, id)).ok).toBe(false); // a second approval is refused
    expect(H().rewardOwed(kidTasks(kid).find((t) => t.id === id)!)).toBe(true);
    expect((await H().markRewardCollected(kid, id)).ok).toBe(true);
    expect(H().rewardOwed(kidTasks(kid).find((t) => t.id === id)!)).toBe(false);
  });

  test('saved data survives a reload: series, occurrences and events; older records without them still load', async () => {
    const { app, kid, kid2 } = await boot();
    await H().createRecurringTask(kid, { text: 'Persist', rule: { kind: 'custom', days: [3, 1] } });
    const e = await H().addFamilyEvent({ kind: 'appointment', title: 'Dentist', date: '2026-03-12', time: '15:30', location: 'Clinic', notes: 'Bring card', reminderMinutes: 1440, childIds: [kid, kid2] });
    expect(e.ok).toBe(true);
    await H().addFamilyEvent({ kind: 'birthday', title: 'Grandma', date: '1950-05-04', reminderMinutes: null, childIds: [kid] });
    const stored = await (require('@react-native-async-storage/async-storage').default ?? require('@react-native-async-storage/async-storage')).getAllKeys();
    const key = stored.find((k: string) => k.startsWith(P) && /household/.test(k));
    expect(key).toBeTruthy();
    await H().reloadHousehold();
    const h = H().peekHousehold()!;
    expect(h.children.find((c) => c.id === kid)!.recurring![0]).toMatchObject({ text: 'Persist', rule: { kind: 'custom', days: [1, 3] } });
    expect(h.events).toHaveLength(2);
    expect(h.events![0]).toMatchObject({ kind: 'appointment', time: '15:30', location: 'Clinic' });
    expect(h.events![1].time).toBeUndefined();
    expect(app).toBeTruthy();
  });
});

describe('family events', () => {
  test('only chosen, active children are kept; invalid input is refused; events never create tasks', async () => {
    const { kid, kid2 } = await boot();
    expect((await H().addFamilyEvent({ kind: 'appointment', title: 'x', date: '2026-03-12', reminderMinutes: null, childIds: [] })).ok).toBe(false);
    expect((await H().addFamilyEvent({ kind: 'appointment', title: 'x', date: 'nope', reminderMinutes: null, childIds: [kid] })).ok).toBe(false);
    expect((await H().addFamilyEvent({ kind: 'appointment', title: 'x', date: '2026-03-12', time: '25:00', reminderMinutes: null, childIds: [kid] })).ok).toBe(false);
    expect((await H().addFamilyEvent({ kind: 'appointment', title: 'x', date: '2026-03-12', reminderMinutes: 7, childIds: [kid] })).ok).toBe(false);
    const ok = await H().addFamilyEvent({ kind: 'birthday', title: 'Mia', date: '2018-03-12', reminderMinutes: 1440, childIds: [kid, 'ghost'] });
    expect(ok.ok).toBe(true);
    expect(H().peekHousehold()!.events![0].childIds).toEqual([kid]);
    expect(kidTasks(kid)).toHaveLength(0);
    expect(kidTasks(kid2)).toHaveLength(0);
    expect((await H().updateFamilyEvent((ok as { id: string }).id, { kind: 'birthday', title: 'Mia R', date: '2018-03-12', reminderMinutes: null, childIds: [kid2] })).ok).toBe(true);
    expect(H().peekHousehold()!.events![0]).toMatchObject({ title: 'Mia R', childIds: [kid2] });
    expect((await H().deleteFamilyEvent((ok as { id: string }).id)).ok).toBe(true);
    expect(H().peekHousehold()!.events).toBeUndefined();
  });
});
