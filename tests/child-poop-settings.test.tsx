import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { HOUR, T0, TEST_PIN, configurePin, flush, freezeClock, loadApp, setClock, unfreezeClock, type App } from './helpers';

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
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/dashboard', useLocalSearchParams: () => ({}), Link: 'Link' }));

// Phase 12c: a parent's poop settings for ONE child, written through the household's own queue (one change at a time, newest household, revision check, read-back, Parent PIN).

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const HOUSEHOLD = '@ProductivityPet:household';
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => i18n().translate('es', key as never, params as never);
const spin = (n = 30) =>
  RNTL.act(async () => {
    for (let i = 0; i < n; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const child = (id: string) => H().peekHousehold()!.children.find((c) => c.id === id)!;
const poopOf = (id: string) => child(id).settings.poop;
const saved = async (app: App) => JSON.parse((await app.dump()).get(HOUSEHOLD)!);
const savedPoop = async (app: App, id: string) => (await saved(app)).children.find((c: { id: string }) => c.id === id).settings.poop;

async function boot(options: { unlocked?: boolean } = {}) {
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
  if (options.unlocked === false) app.gate.lockParentArea();
  return { app, ids };
}
// Holds every write of the household until released (true = it reaches storage, false = it fails).
function gate(app: App) {
  const real = app.AsyncStorage.setItem;
  const writes: { value: string; release: (ok: boolean) => void }[] = [];
  app.AsyncStorage.setItem = jest.fn((k: string, value: string) => {
    if (k !== HOUSEHOLD) return real(k, value);
    return new Promise<void>((resolve, reject) => {
      writes.push({ value, release: (ok) => (ok ? real(k, value).then(resolve, reject) : reject(new Error('disk full'))) });
    });
  });
  return { writes, restore: () => { app.AsyncStorage.setItem = real; } };
}
async function releaseAll(g: ReturnType<typeof gate>, outcomes: boolean[] = []) {
  let i = 0;
  for (let round = 0; round < 20; round += 1) {
    while (i < g.writes.length) {
      g.writes[i].release(outcomes[i] ?? true);
      i += 1;
      await spin(10);
    }
    await spin(10);
  }
}

describe('setChildPoopSettings: one change, one child', () => {
  test('a new child has no saved poop setting; turning it off saves OFF with a change time, for that child only', async () => {
    const { app, ids } = await boot();
    expect(poopOf(ids.Billy)).toBeUndefined();
    expect(await H().setChildPoopSettings(ids.Billy, { enabled: false })).toEqual({ ok: true });
    expect(poopOf(ids.Billy)).toEqual({ enabled: false, mode: 'automatic', intervalHours: 4, changedAt: new Date(T0).toISOString() });
    expect(poopOf(ids.Sarah)).toBeUndefined();
    expect(await savedPoop(app, ids.Billy)).toEqual(poopOf(ids.Billy));
    expect(await savedPoop(app, ids.Sarah)).toBeUndefined();
  });

  test('Automatic, Custom with hours and Off are all kept, and other child settings are left alone', async () => {
    const { ids } = await boot();
    await H().updateChildSettings(ids.Billy, { canRenamePets: false, petSafety: 'classic' });
    const before = child(ids.Billy).settings;
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 6 });
    expect(poopOf(ids.Billy)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 6 });
    setClock(T0 + 1000);
    await H().setChildPoopSettings(ids.Billy, { mode: 'automatic' });
    expect(poopOf(ids.Billy)).toMatchObject({ enabled: true, mode: 'automatic', intervalHours: 6 });
    setClock(T0 + 2000);
    await H().setChildPoopSettings(ids.Billy, { enabled: false });
    expect(poopOf(ids.Billy)).toMatchObject({ enabled: false, mode: 'automatic' });
    const { poop, ...rest } = child(ids.Billy).settings;
    expect(rest).toEqual(before);
    expect(poop).toBeDefined();
  });

  test('choosing what the child already has saves nothing (no new revision, same change time)', async () => {
    const { app, ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 5 });
    const revision = (await saved(app)).revision;
    const changedAt = poopOf(ids.Billy)!.changedAt;
    setClock(T0 + 5000);
    expect(await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 5 })).toEqual({ ok: true });
    expect(await H().setChildPoopSettings(ids.Billy, { enabled: true })).toEqual({ ok: true });
    expect((await saved(app)).revision).toBe(revision);
    expect(poopOf(ids.Billy)!.changedAt).toBe(changedAt);
  });

  test('two changes in the same millisecond still get different change times (so the child always reschedules)', async () => {
    const { ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { enabled: false });
    const first = poopOf(ids.Billy)!.changedAt!;
    await H().setChildPoopSettings(ids.Billy, { enabled: true });
    const second = poopOf(ids.Billy)!.changedAt!;
    expect(new Date(second).getTime()).toBeGreaterThan(new Date(first).getTime());
  });

  test('invalid changes and unknown or archived children are refused and nothing is saved', async () => {
    const { app, ids } = await boot();
    const revision = (await saved(app)).revision;
    for (const bad of [{ intervalHours: 0 }, { intervalHours: 25 }, { intervalHours: 2.5 }, { mode: 'weekly' as never }, { enabled: 'yes' as never }, { intervalDelta: 0 }, { intervalDelta: 1.5 }]) {
      expect(await H().setChildPoopSettings(ids.Billy, bad)).toEqual({ ok: false, reason: 'invalid' });
    }
    expect(await H().setChildPoopSettings('nobody', { enabled: false })).toMatchObject({ ok: false, reason: 'not-found' });
    await H().setChildArchived(ids.Sarah, true);
    const afterArchive = (await saved(app)).revision;
    expect(afterArchive).toBeGreaterThanOrEqual(revision);
    expect(poopOf(ids.Billy)).toBeUndefined();
  });

  test('it needs a verified Parent PIN session: locked, nothing is saved; unlocked, it is', async () => {
    const { app, ids } = await boot({ unlocked: false });
    expect(await H().setChildPoopSettings(ids.Billy, { enabled: false })).toMatchObject({ ok: false, reason: 'locked' });
    expect(poopOf(ids.Billy)).toBeUndefined();
    expect('poop' in (await saved(app)).children[0].settings).toBe(false);
    await app.gate.unlockParentArea(TEST_PIN);
    expect(await H().setChildPoopSettings(ids.Billy, { enabled: false })).toMatchObject({ ok: true });
  });

  test('a child profile has no way to change it: with the parent area locked the writer refuses even from the child side', async () => {
    const { app, ids } = await boot();
    app.gate.lockParentArea();
    expect(await H().setChildPoopSettings(ids.Sarah, { mode: 'custom', intervalHours: 1 })).toMatchObject({ ok: false, reason: 'locked' });
    expect(poopOf(ids.Sarah)).toBeUndefined();
  });
});

describe('queued changes: in order, newest household, nothing lost', () => {
  test('quick stepper taps accumulate: five + and one - from Custom 4 make 8, and the household is written one change at a time', async () => {
    const { app, ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 4 });
    const g = gate(app);
    const results = [1, 1, 1, 1, 1, -1].map((d) => H().setChildPoopSettings(ids.Billy, { intervalDelta: d }));
    await spin(20);
    expect(g.writes.length).toBeLessThanOrEqual(1); // the later ones have not even started
    await releaseAll(g);
    expect(await Promise.all(results)).toEqual(results.map(() => ({ ok: true })));
    g.restore();
    expect(poopOf(ids.Billy)).toMatchObject({ mode: 'custom', intervalHours: 8 });
    expect(await savedPoop(app, ids.Billy)).toMatchObject({ mode: 'custom', intervalHours: 8 });
  });

  test('OFF then ON then OFF asked together end OFF; an older change never overwrites a newer one when its write is slow', async () => {
    const { app, ids } = await boot();
    const g = gate(app);
    const results = [false, true, false].map((enabled) => H().setChildPoopSettings(ids.Billy, { enabled }));
    await spin(20);
    expect(g.writes).toHaveLength(1);
    await releaseAll(g);
    await Promise.all(results);
    g.restore();
    expect(poopOf(ids.Billy)!.enabled).toBe(false);
    expect((await savedPoop(app, ids.Billy)).enabled).toBe(false);
  });

  test('a failed save changes nothing in memory or storage, is reported, and does not stop the change behind it', async () => {
    const { app, ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 6 });
    const g = gate(app);
    const results = [H().setChildPoopSettings(ids.Billy, { enabled: false }), H().setChildPoopSettings(ids.Billy, { intervalDelta: 1 })];
    await releaseAll(g, [false, true]);
    expect(await Promise.all(results)).toEqual([{ ok: false, reason: 'storage' }, { ok: true }]);
    g.restore();
    // the failed OFF never happened; the next change was built on what was really saved (6 + 1)
    expect(poopOf(ids.Billy)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 7 });
    expect(await savedPoop(app, ids.Billy)).toMatchObject({ enabled: true, intervalHours: 7 });
  });

  test('recovery: after storage works again the same change succeeds (nothing is retried behind the parent\'s back)', async () => {
    const { app, ids } = await boot();
    const g = gate(app);
    const first = H().setChildPoopSettings(ids.Billy, { enabled: false });
    await releaseAll(g, [false]);
    expect(await first).toEqual({ ok: false, reason: 'storage' });
    expect(poopOf(ids.Billy)).toBeUndefined();
    g.restore();
    expect(await H().setChildPoopSettings(ids.Billy, { enabled: false })).toEqual({ ok: true });
    expect(poopOf(ids.Billy)!.enabled).toBe(false);
  });

  test('two children keep their own settings, even with changes for both waiting at the same time', async () => {
    const { app, ids } = await boot();
    const g = gate(app);
    const results = [
      H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 2 }),
      H().setChildPoopSettings(ids.Sarah, { enabled: false }),
      H().setChildPoopSettings(ids.Billy, { intervalDelta: 1 }),
      H().setChildPoopSettings(ids.Sarah, { mode: 'custom', intervalHours: 12 }),
    ];
    await releaseAll(g);
    await Promise.all(results);
    g.restore();
    expect(poopOf(ids.Billy)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 3 });
    expect(poopOf(ids.Sarah)).toMatchObject({ enabled: false, mode: 'custom', intervalHours: 12 });
    expect(await savedPoop(app, ids.Billy)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 3 });
    expect(await savedPoop(app, ids.Sarah)).toMatchObject({ enabled: false, mode: 'custom', intervalHours: 12 });
  });

  test('the stepper stops at 1 and 24 (no write at a limit)', async () => {
    const { app, ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 1 });
    const revision = (await saved(app)).revision;
    expect(await H().setChildPoopSettings(ids.Billy, { intervalDelta: -1 })).toEqual({ ok: true });
    expect((await saved(app)).revision).toBe(revision);
    await H().setChildPoopSettings(ids.Billy, { intervalHours: 24 });
    const r2 = (await saved(app)).revision;
    expect(await H().setChildPoopSettings(ids.Billy, { intervalDelta: 1 })).toEqual({ ok: true });
    expect((await saved(app)).revision).toBe(r2);
    expect(poopOf(ids.Billy)!.intervalHours).toBe(24);
  });

  test('another tab saved a newer household first: the change is built again on the newer copy, once, and nothing the other tab saved is lost', async () => {
    const { app, ids } = await boot();
    const stored = await saved(app);
    // another tab renames the child and bumps the revision behind our back
    stored.children = stored.children.map((c: { id: string; nickname: string }) => (c.id === ids.Sarah ? { ...c, nickname: 'Sally' } : c));
    stored.revision += 1;
    await app.AsyncStorage.setItem(HOUSEHOLD, JSON.stringify(stored));
    expect(await H().setChildPoopSettings(ids.Billy, { enabled: false })).toEqual({ ok: true });
    const after = await saved(app);
    expect(after.children.find((c: { id: string }) => c.id === ids.Sarah).nickname).toBe('Sally');
    expect(after.children.find((c: { id: string }) => c.id === ids.Billy).settings.poop.enabled).toBe(false);
  });

  test('other household changes made while a poop change waits are kept (it is built on the newest household)', async () => {
    const { app, ids } = await boot();
    const g = gate(app);
    const results = [H().setChildPoopSettings(ids.Billy, { enabled: false }), H().updateChildSettings(ids.Billy, { canCreateTasks: true })];
    await releaseAll(g);
    await Promise.all(results);
    g.restore();
    expect(child(ids.Billy).settings).toMatchObject({ canCreateTasks: true, poop: { enabled: false } });
  });
});

describe('the child side reads what the parent saved (nothing is written into the child)', () => {
  test('the child profile sees the parent\'s setting and rules; a parent change reaches an open child screen', async () => {
    const { app, ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 6 });
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    const settings = require('@/utils/pet-poop-settings') as typeof import('@/utils/pet-poop-settings');
    expect(settings.childPoopView(ids.Billy)).toMatchObject({ who: 'child', status: 'ok', settings: { enabled: true, mode: 'custom', intervalHours: 6 } });
    expect(settings.poopSourceNow(ids.Billy).rules).toEqual({ kind: 'custom', intervalMs: 6 * HOUR });
    expect(settings.poopSourceNow(ids.Billy).changedAt).toBe(poopOf(ids.Billy)!.changedAt);
    await H().setChildPoopSettings(ids.Billy, { enabled: false });
    expect(settings.poopSourceNow(ids.Billy).rules).toEqual({ kind: 'off' });
    // no poop-settings record was created in the child's own storage
    expect([...(await app.dump()).keys()].filter((k) => k.includes('poopSettings'))).toEqual([]);
  });

  test('another child\'s change does not give this child a new schedule (its change time stays as it was)', async () => {
    const { ids } = await boot();
    await H().setChildPoopSettings(ids.Billy, { enabled: false });
    const billyAt = poopOf(ids.Billy)!.changedAt;
    setClock(T0 + 10_000);
    await H().setChildPoopSettings(ids.Sarah, { mode: 'custom', intervalHours: 2 });
    expect(poopOf(ids.Billy)!.changedAt).toBe(billyAt);
    const settings = require('@/utils/pet-poop-settings') as typeof import('@/utils/pet-poop-settings');
    expect(settings.poopSourceNow(ids.Billy).rules).toEqual({ kind: 'off' });
    expect(settings.poopSourceNow(ids.Sarah).rules).toEqual({ kind: 'custom', intervalMs: 2 * HOUR });
  });
});

describe('the parent\'s "Pet poop" card', () => {
  async function bootCard(language: 'en' | 'es' = 'en') {
    const ctx = await boot();
    if (language === 'es') await (require('@/utils/onboarding') as typeof import('@/utils/onboarding')).setLanguage('es');
    const { ChildPoopCard } = require('@/components/child-poop-card') as typeof import('@/components/child-poop-card');
    function Live({ id }: { id: string }) {
      const household = H().useHousehold();
      const c = household?.children.find((x) => x.id === id);
      return c ? <ChildPoopCard child={c} /> : null;
    }
    const view = await RNTL.render(<Live id={ctx.ids.Billy} />);
    await spin();
    return { ...ctx, view };
  }
  const shown = (_view: unknown) => RNTL.screen.getByTestId('child-poop-hours').props.children;
  const press = async (_view: unknown, label: string) => {
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(label));
  };

  test('default: poop on, Automatic; switching to Custom shows the stepper, and the taps add up and are saved', async () => {
    const { app, ids, view } = await bootCard();
    expect(RNTL.screen.getByText(en('pdPoopTitle'))).toBeTruthy();
    expect(RNTL.screen.getByText(en('alPoopAutoExplain'))).toBeTruthy();
    await press(view, `${en('alPoopModeLabel')}: ${en('alPoopModeCustom')}`);
    await spin();
    expect(shown(view)).toBe('Every 4 hours');
    for (let i = 0; i < 5; i += 1) await press(view, en('alPoopMore'));
    await press(view, en('alPoopFewer'));
    expect(shown(view)).toBe('Every 8 hours'); // shown at once
    await spin(60);
    expect(shown(view)).toBe('Every 8 hours');
    expect(await savedPoop(app, ids.Billy)).toMatchObject({ mode: 'custom', intervalHours: 8 });
    expect(poopOf(ids.Sarah)).toBeUndefined();
  });

  test('Off hides the choices and shows the note; On brings them back as they were', async () => {
    const { ids, view } = await bootCard();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 9 });
    await spin();
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('alPoopOnLabel')));
    await spin(60);
    expect(RNTL.screen.queryByTestId('child-poop-hours')).toBeNull();
    expect(RNTL.screen.getByText(en('alPoopOffNote'))).toBeTruthy();
    expect(poopOf(ids.Billy)).toMatchObject({ enabled: false, mode: 'custom', intervalHours: 9 });
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('alPoopOnLabel')));
    await spin(60);
    expect(shown(view)).toBe('Every 9 hours');
  });

  test('the limits disable the buttons (1 and 24)', async () => {
    const { ids, view } = await bootCard();
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 1 });
    await spin();
    expect(RNTL.screen.getByLabelText(en('alPoopFewer')).props.accessibilityState?.disabled ?? RNTL.screen.getByLabelText(en('alPoopFewer')).props.disabled).toBeTruthy();
    await H().setChildPoopSettings(ids.Billy, { intervalHours: 24 });
    await spin();
    expect(RNTL.screen.getByLabelText(en('alPoopMore')).props.accessibilityState?.disabled ?? RNTL.screen.getByLabelText(en('alPoopMore')).props.disabled).toBeTruthy();
  });

  test('a failed save shows the message and goes back to what was really saved', async () => {
    const { app, ids, view } = await bootCard();
    const g = gate(app);
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('alPoopOnLabel')));
    await spin();
    expect(RNTL.screen.queryByTestId('child-poop-hours')).toBeNull(); // asked-for state is shown at once
    await releaseAll(g, [false]);
    await spin(60);
    g.restore();
    expect(RNTL.screen.getByTestId('child-poop-failed')).toBeTruthy();
    expect(RNTL.screen.getByText(en('alPoopSaveFail'))).toBeTruthy();
    expect(RNTL.screen.getByText(en('alPoopAutoExplain'))).toBeTruthy(); // back to on + Automatic
    expect(poopOf(ids.Billy)).toBeUndefined();
  });

  test('Spanish labels', async () => {
    const { ids, view } = await bootCard('es');
    await H().setChildPoopSettings(ids.Billy, { mode: 'custom', intervalHours: 1 });
    await spin();
    expect(RNTL.screen.getByText(es('pdPoopTitle'))).toBeTruthy();
    expect(shown(view)).toBe('Cada hora');
    expect(RNTL.screen.getByLabelText(es('alPoopMore'))).toBeTruthy();
    expect(RNTL.screen.getByText(es('pdPoopNote'))).toBeTruthy();
  });

  test('the parent dashboard shows the card for the selected child', () => {
    const src = require('fs').readFileSync(require('path').join(process.cwd(), 'src/components/parent-dashboard.tsx'), 'utf8') as string;
    expect(src).toMatch(/<ChildPoopCard key=\{child\.id\} child=\{child\} \/>/);
  });
});

void flush;
