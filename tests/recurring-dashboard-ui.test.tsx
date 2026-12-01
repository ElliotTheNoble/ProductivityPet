import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { T0, configurePin, freezeClock, loadApp, unfreezeClock, type App } from './helpers';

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
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/dashboard', useLocalSearchParams: () => ({}), Link: 'Link' }));

// The Parent Dashboard's Add a Task card: Task / Appointment / Birthday, the repeat choices, the recurring tasks card, the events list, and the child's
// Upcoming Events section.
const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const H = () => require('@/utils/household') as typeof import('@/utils/household');
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 30; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const press = async (name: string | RegExp) => {
  await RNTL.fireEvent.press(RNTL.screen.getAllByRole('button', { name })[0]);
  await settle();
};
const type = async (label: string, value: string) => {
  await RNTL.fireEvent.changeText(RNTL.screen.getByLabelText(label), value);
  await settle();
};

async function boot() {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
  const app: App = await loadApp();
  await app.profiles.ensureProfilesReady();
  await configurePin(app, { unlocked: true });
  const ids: Record<string, string> = {};
  for (const name of ['Billy', 'Sarah']) {
    const added = await H().addChild(name);
    if (!added.ok || !added.id) throw new Error('child not added');
    ids[name] = added.id;
  }
  await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
  i18n().setCurrentLanguage('en');
  await H().selectChild(ids.Billy);
  await app.profiles.switchProfile('main');
  const { ParentDashboard } = require('@/components/parent-dashboard') as typeof import('@/components/parent-dashboard');
  await RNTL.render(<ParentDashboard />);
  await settle();
  return { app, ids };
}
const billy = (ids: Record<string, string>) => H().peekHousehold()!.children.find((c) => c.id === ids.Billy)!;

describe('the Add a Task card', () => {
  test('a one-time task is still a plain task (no series); Weekly makes a recurring task with its first occurrence', async () => {
    const { ids } = await boot();
    await type(en('taskPlaceholder'), 'Plain task');
    await press(en('assign'));
    expect(billy(ids).recurring).toBeUndefined();
    expect(billy(ids).tasks.map((t) => t.text)).toEqual(['Plain task']);

    await type(en('taskPlaceholder'), 'Weekly chore');
    await press(`${en('rcrRepeatLabel')}: ${en('rcrWeekly')}`);
    await press(en('assign'));
    expect(billy(ids).recurring).toHaveLength(1);
    expect(billy(ids).recurring![0]).toMatchObject({ text: 'Weekly chore', rule: { kind: 'weekly' }, status: 'active' });
    expect(billy(ids).tasks.filter((t) => t.seriesId)).toHaveLength(1);
    expect(RNTL.screen.getByTestId(`recurring-${billy(ids).recurring![0].id}`)).toBeTruthy();
  });

  test('Custom days needs a day before it can be assigned; pause, resume and stop work from the card', async () => {
    const { ids } = await boot();
    await type(en('taskPlaceholder'), 'Custom chore');
    await press(`${en('rcrRepeatLabel')}: ${en('rcrCustom')}`);
    expect(RNTL.screen.getByTestId('repeat-problem')).toBeTruthy();
    await press(en('rcrDay1'));
    await press(en('rcrDay3'));
    expect(RNTL.screen.queryByTestId('repeat-problem')).toBeNull();
    await press(en('assign'));
    const series = billy(ids).recurring![0];
    expect(series.rule).toEqual({ kind: 'custom', days: [1, 3] });
    await press(`${en('rcrPause')}: Custom chore`);
    expect(billy(ids).recurring![0].status).toBe('paused');
    await press(`${en('rcrResume')}: Custom chore`);
    expect(billy(ids).recurring![0].status).toBe('active');
    await press(`${en('rcrStop')}: Custom chore`);
    expect(billy(ids).recurring![0].status).toBe('active'); // asks first
    await press(en('rcrStopYes'));
    expect(billy(ids).recurring![0].status).toBe('stopped');
  });

  test('an appointment and a birthday are saved for the chosen children and listed; neither is a task', async () => {
    const { ids } = await boot();
    await press(`${en('rcrCategoryLabel')}: ${en('rcrCatAppointment')}`);
    expect(RNTL.screen.getByTestId('event-form')).toBeTruthy();
    await type(en('fevTitleAppointment'), 'Dentist');
    await type(en('fevDate'), '2026-03-12');
    await type(en('fevTime'), '15:30');
    await type(en('fevLocation'), 'Smile Clinic');
    await press(en('fevAdd'));
    expect(H().peekHousehold()!.events).toHaveLength(1);
    expect(H().peekHousehold()!.events![0]).toMatchObject({ kind: 'appointment', title: 'Dentist', time: '15:30', location: 'Smile Clinic', childIds: [ids.Billy] });

    await press(`${en('rcrCategoryLabel')}: ${en('rcrCatBirthday')}`);
    await type(en('fevTitleBirthday'), 'Grandma');
    await type(en('fevDate'), '1950-05-04');
    await press(`${en('fevWho')} Sarah`);
    await press(en('fevAdd'));
    expect(H().peekHousehold()!.events).toHaveLength(2);
    expect(H().peekHousehold()!.events![1].childIds.sort()).toEqual([ids.Billy, ids.Sarah].sort());
    expect(billy(ids).tasks).toHaveLength(0);
    expect(RNTL.screen.getByTestId(`event-${H().peekHousehold()!.events![0].id}`)).toBeTruthy();
  });

  test('a bad date or no child is refused and nothing is saved', async () => {
    await boot();
    await press(`${en('rcrCategoryLabel')}: ${en('rcrCatAppointment')}`);
    await type(en('fevTitleAppointment'), 'Oops');
    await type(en('fevDate'), '2026-13-40');
    await press(en('fevAdd'));
    expect(RNTL.screen.getByTestId('event-problem')).toBeTruthy();
    expect(H().peekHousehold()!.events).toBeUndefined();
  });
});

describe('the child\'s Upcoming Events section', () => {
  test('shows only what was shared with this child, soonest first, with the reminder lit', async () => {
    const { app, ids } = await boot();
    await H().addFamilyEvent({ kind: 'appointment', title: 'Dentist', date: '2026-03-11', time: '09:00', reminderMinutes: 1440, childIds: [ids.Billy] });
    await H().addFamilyEvent({ kind: 'birthday', title: 'Grandma', date: '1950-03-20', reminderMinutes: null, childIds: [ids.Billy] });
    await H().addFamilyEvent({ kind: 'appointment', title: 'Sarah only', date: '2026-03-11', reminderMinutes: null, childIds: [ids.Sarah] });
    await RNTL.cleanup();
    await app.profiles.switchProfile(ids.Billy);
    const { UpcomingEventsCard } = require('@/components/upcoming-events-card') as typeof import('@/components/upcoming-events-card');
    await RNTL.render(<UpcomingEventsCard />);
    await settle();
    expect(RNTL.screen.getByTestId('upcoming-events')).toBeTruthy();
    const text = JSON.stringify(RNTL.screen.toJSON());
    expect(text).toContain('Dentist');
    expect(text).toContain("Grandma's birthday");
    expect(text).not.toContain('Sarah only');
    expect(text).toContain(en('fevReminderChip'));
    expect(text.indexOf('Dentist')).toBeLessThan(text.indexOf("Grandma's birthday"));
  });

  test('nothing is drawn when nothing is coming up', async () => {
    const { app, ids } = await boot();
    await RNTL.cleanup();
    await app.profiles.switchProfile(ids.Billy);
    const { UpcomingEventsCard } = require('@/components/upcoming-events-card') as typeof import('@/components/upcoming-events-card');
    await RNTL.render(<UpcomingEventsCard />);
    await settle();
    expect(RNTL.screen.queryByTestId('upcoming-events')).toBeNull();
  });
});
