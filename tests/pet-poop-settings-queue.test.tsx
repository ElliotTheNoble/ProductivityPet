import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { HOUR, T0, configurePin, flush, freezeClock, iso, loadApp, pet, setClock, unfreezeClock, type App } from './helpers';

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
  getAllScheduledNotificationsAsync: jest.fn(async () => []),
  getPresentedNotificationsAsync: jest.fn(async () => []),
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
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }), usePathname: () => '/pet-alerts', useLocalSearchParams: () => ({}), Link: 'Link' }));

// Quick changes to the poop settings: they are made one at a time, in the order they were asked for, each on top of the one before; a failed change does not stop the next; the stepper
// sends relative changes that add up; an older change can never overwrite a newer one; and the card always ends up showing what was really saved.

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
let randomSpy: jest.SpyInstance;
beforeEach(() => {
  freezeClock(T0);
  randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  randomSpy.mockRestore();
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const P = '@ProductivityPet:';
const FAMILY_KEY = `${P}petFamily`;
const SETTINGS_KEY = `${P}poopSettings`;
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const S = () => require('@/utils/pet-poop-settings') as typeof import('@/utils/pet-poop-settings');
const C = () => require('@/utils/pet-poop-check') as typeof import('@/utils/pet-poop-check');
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const en = (key: string, params?: Record<string, string | number>) => (require('@/i18n') as typeof import('@/i18n')).translate('en', key as never, params as never);
const spin = async (n = 40) => {
  for (let i = 0; i < n; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
};
const settle = () => RNTL.act(async () => spin(40));
const at = (hours: number) => iso(T0 + hours * HOUR);
const familyJson = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const hatched = (due: number) => pet({ id: 'a', p: { nextPoopEventAt: at(due), poopPiles: [{ id: 'pile-1', size: 'small', cleanupRemaining: 1, createdAt: at(-1), offsetXPx: -90, offsetYPx: 20 }], needsBath: true } } as never);
const disk = async (app: App) => JSON.parse((await app.dump()).get(SETTINGS_KEY)!);

async function bootAdult(settings?: object) {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  const app = await loadApp({ [FAMILY_KEY]: familyJson([hatched(3)]), ...(settings ? { [SETTINGS_KEY]: settings } : {}) });
  await app.family.ensureFamilyLoaded();
  await flush();
  return app;
}
// Holds every write of the settings record until released (true = it reaches storage, false = it fails), and counts them.
function gate(app: App, key: string = SETTINGS_KEY) {
  const real = app.AsyncStorage.setItem;
  const writes: { value: string; release: (ok: boolean) => void }[] = [];
  app.AsyncStorage.setItem = jest.fn((k: string, value: string) => {
    if (k !== key) return real(k, value);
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

describe('changes made together are made in order, each on top of the one before', () => {
  test('OFF and "Custom 7 hours" asked in the same moment: both stick, the later one does not undo the earlier one, and memory and storage agree', async () => {
    const app = await bootAdult();
    const [off, custom] = await Promise.all([S().savePoopSettings({ enabled: false }), S().savePoopSettings({ mode: 'custom', intervalHours: 7 })]);
    expect([off.ok, custom.ok]).toEqual([true, true]);
    await flush();
    const expected = { enabled: false, mode: 'custom', intervalHours: 7 };
    expect(await S().getPoopSettings()).toMatchObject(expected);
    expect(await disk(app)).toMatchObject(expected);
    // each change has its own, later change time (so each starts a fresh schedule)
    const first = (off as { settings: { changedAt: string } }).settings.changedAt;
    const second = (custom as { settings: { changedAt: string } }).settings.changedAt;
    expect(second > first).toBe(true);
  });

  test('OFF, ON, OFF, ON asked back to back: the last one wins', async () => {
    const app = await bootAdult();
    await Promise.all([false, true, false, true].map((enabled) => S().savePoopSettings({ enabled })));
    await flush();
    expect(await S().getPoopSettings()).toMatchObject({ enabled: true });
    expect(await disk(app)).toMatchObject({ enabled: true });
    await Promise.all([true, false].map((enabled) => S().savePoopSettings({ enabled })));
    await flush();
    expect((await S().getPoopSettings()).enabled).toBe(false);
    expect((await disk(app)).enabled).toBe(false);
  });

  test('a slow older save cannot finish after a newer one: the newer change waits for the older to be in storage, and the newer value is the last one written', async () => {
    const app = await bootAdult();
    const g = gate(app);
    const older = S().savePoopSettings({ mode: 'custom', intervalHours: 5 });
    const newer = S().savePoopSettings({ mode: 'custom', intervalHours: 6 });
    await spin();
    expect(g.writes).toHaveLength(1); // only the older one has been written (still held): the newer one has not even started
    g.writes[0].release(true);
    await spin();
    expect(g.writes).toHaveLength(2);
    expect(JSON.parse(g.writes[1].value).intervalHours).toBe(6);
    g.writes[1].release(true);
    expect([(await older).ok, (await newer).ok]).toEqual([true, true]);
    g.restore();
    await flush();
    expect((await S().getPoopSettings()).intervalHours).toBe(6);
    expect((await disk(app)).intervalHours).toBe(6);
  });

  test('a change that fails does not stop the ones behind it, and they are built on the settings as they really are', async () => {
    const app = await bootAdult();
    const g = gate(app);
    const results = Promise.all([
      S().savePoopSettings({ enabled: false }), // this one will fail
      S().savePoopSettings({ mode: 'custom', intervalHours: 3 }),
      S().savePoopSettings({ intervalDelta: 1 }),
    ]);
    await releaseAll(g, [false, true, true]);
    const [failed, second, third] = await results;
    g.restore();
    expect(failed).toEqual({ ok: false, reason: 'storage' });
    expect([second.ok, third.ok]).toEqual([true, true]);
    await flush();
    // the failed OFF never happened: poop is still on, and the later changes were made on top of that
    expect(await S().getPoopSettings()).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 4 });
    expect(await disk(app)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 4 });
    expect((await S().savePoopSettings({ enabled: false })).ok).toBe(true); // the queue is still working
  });

  test('an invalid change is refused on its own turn and the queue goes on', async () => {
    await bootAdult();
    const results = await Promise.all([
      S().savePoopSettings({ intervalHours: 0 }),
      S().savePoopSettings({ intervalDelta: 0 }),
      S().savePoopSettings({ intervalDelta: 1.5 }),
      S().savePoopSettings({ mode: 'custom', intervalHours: 9 }),
    ]);
    expect(results.map((r) => (r.ok ? 'ok' : r.reason))).toEqual(['invalid', 'invalid', 'invalid', 'ok']);
    expect((await S().getPoopSettings()).intervalHours).toBe(9);
  });
});

describe('the stepper sends relative changes', () => {
  test('five quick +1 changes add up to +5, three +1 and one -1 to +2, in Custom mode', async () => {
    const app = await bootAdult();
    await Promise.all(Array.from({ length: 5 }, () => S().savePoopSettings({ intervalDelta: 1 })));
    expect(await S().getPoopSettings()).toMatchObject({ mode: 'custom', intervalHours: 9 });
    await Promise.all([1, 1, -1, 1].map((intervalDelta) => S().savePoopSettings({ intervalDelta })));
    await flush();
    expect(await disk(app)).toMatchObject({ mode: 'custom', intervalHours: 11 });
  });

  test('the hours stay between 1 and 24: extra taps at a limit change nothing and write nothing', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 22, changedAt: at(-1) });
    const g = gate(app);
    const up = Promise.all(Array.from({ length: 6 }, () => S().savePoopSettings({ intervalDelta: 1 })));
    await releaseAll(g);
    await up;
    expect((await S().getPoopSettings()).intervalHours).toBe(24);
    expect(g.writes).toHaveLength(2); // 22 -> 23 -> 24: the other four taps were at the limit and made no write
    g.restore();
    const down = Promise.all(Array.from({ length: 30 }, () => S().savePoopSettings({ intervalDelta: -1 })));
    await down;
    expect((await S().getPoopSettings()).intervalHours).toBe(1);
    expect((await disk(app)).intervalHours).toBe(1);
  });

  test('a step on Automatic means Custom from the hours already chosen, and OFF is left as it is', async () => {
    await bootAdult({ enabled: false, mode: 'automatic', intervalHours: 6, changedAt: at(-1) });
    await S().savePoopSettings({ intervalDelta: -1 });
    expect(await S().getPoopSettings()).toMatchObject({ enabled: false, mode: 'custom', intervalHours: 5 });
  });
});

describe('each change keeps to its own profile, and no other data is touched', () => {
  async function bootFamily() {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    const app: App = await loadApp();
    await app.profiles.ensureProfilesReady();
    await configurePin(app, { unlocked: true });
    randomSpy.mockRestore();
    const billy = ((await H().addChild('Billy')) as { id?: string }).id!;
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
    await app.AsyncStorage.setItem(scoped(billy, 'petFamily'), familyJson([hatched(3)]));
    return { app, billy };
  }

  test('changes asked for in the main profile and still waiting when the person switches to a child finish in the main profile, and nothing lands in the child\'s storage', async () => {
    const { app, billy } = await bootFamily();
    await app.family.ensureFamilyLoaded();
    const g = gate(app);
    const a = S().savePoopSettings({ mode: 'custom', intervalHours: 8 });
    const b = S().savePoopSettings({ intervalDelta: 1 });
    await spin();
    const switching = app.profiles.switchProfile(billy); // the switch waits for the saves that are still working
    await spin();
    await releaseAll(g);
    expect(await switching).toMatchObject({ ok: true });
    expect([(await a).ok, (await b).ok]).toEqual([true, true]);
    g.restore();
    await flush();
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ mode: 'custom', intervalHours: 9 }); // the main profile's own record
    expect((await app.dump()).has(scoped(billy, 'poopSettings'))).toBe(false);
    // and in the child's profile a change is refused, and still nothing is written
    expect(await S().savePoopSettings({ enabled: false })).toEqual({ ok: false, reason: 'not-allowed' });
    expect((await app.dump()).has(scoped(billy, 'poopSettings'))).toBe(false);
  });

  test('a change whose profile is no longer the open one does nothing (the guard is in the queue itself)', () => {
    const code = require('fs').readFileSync(require('path').resolve('src/utils/pet-poop-settings.ts'), 'utf8') as string;
    expect(code).toMatch(/export function savePoopSettings[\s\S]*captureProfileOwner\(\)[\s\S]*saveChain\.then\(run, run\)/);
    expect(code).toMatch(/async function doSave[\s\S]*isProfileOwner\(owner\)[\s\S]*readLocal\(\)[\s\S]*isProfileOwner\(owner\)[\s\S]*writeScoped\(key[\s\S]*isProfileOwner\(owner\)/);
  });

  test('many quick changes leave every pet exactly as it was, except the poop schedule each change gives it', async () => {
    const app = await bootAdult();
    const before = JSON.parse(JSON.stringify(app.family.peekFamily()));
    await Promise.all([{ enabled: false }, { enabled: true }, { mode: 'custom' as const, intervalHours: 2 }, { intervalDelta: 3 }, { intervalDelta: -1 }].map((c) => S().savePoopSettings(c)));
    setClock(T0 + 10 * 60 * 1000);
    await C().runPoopCheck();
    await flush();
    const after = app.family.peekFamily()!;
    const strip = (p: { profile: Record<string, unknown> }) => ({ ...p, profile: { ...p.profile, nextPoopEventAt: undefined, lastUpdatedAt: undefined } });
    expect(JSON.parse(JSON.stringify(strip(after.pets[0] as never)))).toEqual(JSON.parse(JSON.stringify(strip(before.pets[0]))));
    expect(after.wallet).toEqual(before.wallet);
    expect(after.pets[0].profile.poopPiles).toHaveLength(1); // not removed, not added
    // a fresh 4 hours (2 + 3 - 1) from the moment the last change was given its schedule
    const next = new Date(after.pets[0].profile.nextPoopEventAt).getTime();
    expect(next).toBeGreaterThanOrEqual(T0 + 4 * HOUR);
    expect(next).toBeLessThanOrEqual(T0 + 4 * HOUR + 10 * 60 * 1000);
    expect(after.poopRulesAppliedAt).toBe((await disk(app)).changedAt);
    expect(await disk(app)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 4 });
  });
});

describe('the card: quick taps add up, and it ends up showing what was saved', () => {
  async function openScreen() {
    const { PetAlertsScreen } = require('@/components/pet-alerts-screen') as typeof import('@/components/pet-alerts-screen');
    await RNTL.render(<PetAlertsScreen />);
    await settle();
  }
  const sw = () => RNTL.screen.getByRole('switch', { name: en('alPoopOnLabel') });
  const more = () => RNTL.screen.getByTestId('poop-hours-more');
  const less = () => RNTL.screen.getByTestId('poop-hours-less');
  const shown = () => String(RNTL.screen.getByTestId('poop-hours-value').props.children);
  const words = (): string => {
    const out: string[] = [];
    const walk = (node: unknown) => {
      if (!node || typeof node !== 'object') return;
      for (const c of (node as { children?: unknown[] }).children ?? []) {
        if (typeof c === 'string') out.push(c);
        else walk(c);
      }
    };
    const tree = RNTL.screen.toJSON();
    for (const root of Array.isArray(tree) ? tree : [tree]) walk(root);
    return out.join(' | ');
  };

  test('six quick presses in one moment (five + and one -) make 4 + 5 - 1 = 8 hours: shown at once while the saves are still waiting, then saved', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 4, changedAt: at(-1) });
    await openScreen();
    const g = gate(app); // the saves are held in storage
    await RNTL.act(async () => {
      for (let i = 0; i < 5; i += 1) RNTL.fireEvent.press(more());
      RNTL.fireEvent.press(less());
    });
    expect(shown()).toBe('Every 8 hours'); // shown at once, nothing has reached storage yet
    expect(g.writes.length).toBeLessThanOrEqual(1); // saves are made one at a time
    expect(await S().getPoopSettings()).toMatchObject({ intervalHours: 4 });
    await RNTL.act(async () => {
      await releaseAll(g);
    });
    g.restore();
    await settle();
    await flush();
    expect(shown()).toBe('Every 8 hours');
    expect(await disk(app)).toMatchObject({ mode: 'custom', intervalHours: 8 });
    expect((await S().getPoopSettings()).intervalHours).toBe(8);
  });

  test('the limits hold for quick presses: from 22, six presses of + end at 24 (the card and storage); from 3, five presses of - end at 1', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 22, changedAt: at(-1) });
    await openScreen();
    await RNTL.act(async () => {
      for (let i = 0; i < 6; i += 1) RNTL.fireEvent.press(more());
    });
    await settle();
    expect(shown()).toBe('Every 24 hours');
    expect(more().props.accessibilityState.disabled).toBe(true);
    expect((await disk(app)).intervalHours).toBe(24);
    await RNTL.act(async () => {
      for (let i = 0; i < 30; i += 1) RNTL.fireEvent.press(less());
    });
    await settle();
    expect(shown()).toBe('Every hour');
    expect(less().props.accessibilityState.disabled).toBe(true);
    expect((await disk(app)).intervalHours).toBe(1);
  });

  test('OFF, ON, OFF and ON again quickly: the card and storage end on ON; and OFF last ends on OFF', async () => {
    const app = await bootAdult();
    await openScreen();
    await RNTL.act(async () => {
      for (const next of [false, true, false, true]) RNTL.fireEvent(sw(), 'valueChange', next);
    });
    await settle();
    expect(sw().props.accessibilityState.checked).toBe(true);
    expect((await disk(app)).enabled).toBe(true);
    await RNTL.act(async () => {
      for (const next of [false, true, false]) RNTL.fireEvent(sw(), 'valueChange', next);
    });
    await settle();
    expect(sw().props.accessibilityState.checked).toBe(false);
    expect(words()).toContain(en('alPoopOffNote'));
    expect((await disk(app)).enabled).toBe(false);
  });

  test('a whole quick sequence (OFF, ON, Custom, +, +, -, Automatic) ends with the card and storage agreeing', async () => {
    const app = await bootAdult();
    await openScreen();
    await RNTL.act(async () => {
      RNTL.fireEvent(sw(), 'valueChange', false);
      RNTL.fireEvent(sw(), 'valueChange', true);
    });
    await settle();
    await RNTL.act(async () => {
      RNTL.fireEvent.press(RNTL.screen.getByTestId('poop-mode-custom'));
    });
    await settle();
    await RNTL.act(async () => {
      RNTL.fireEvent.press(more());
      RNTL.fireEvent.press(more());
      RNTL.fireEvent.press(less());
    });
    await settle();
    expect(shown()).toBe('Every 5 hours');
    await RNTL.act(async () => {
      RNTL.fireEvent.press(RNTL.screen.getByTestId('poop-mode-automatic'));
    });
    await settle();
    await flush();
    expect(RNTL.screen.getByTestId('poop-mode-automatic').props.accessibilityState.selected).toBe(true);
    expect(await disk(app)).toMatchObject({ enabled: true, mode: 'automatic', intervalHours: 5 });
    expect(await S().getPoopSettings()).toMatchObject({ enabled: true, mode: 'automatic', intervalHours: 5 });
  });

  test('one save failing in the middle of four quick presses: the failed step is simply missing, the rest add up, the card says so and shows what was saved', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 4, changedAt: at(-1) });
    await openScreen();
    const g = gate(app);
    await RNTL.act(async () => {
      for (let i = 0; i < 4; i += 1) RNTL.fireEvent.press(more());
    });
    await RNTL.act(async () => {
      await releaseAll(g, [true, false, true, true]);
    });
    g.restore();
    await settle();
    await flush();
    expect(shown()).toBe('Every 7 hours'); // 4 + 3 successful steps
    expect(await disk(app)).toMatchObject({ intervalHours: 7 });
    expect((await S().getPoopSettings()).intervalHours).toBe(7);
    expect(words()).toContain(en('alPoopSaveFail'));
    await RNTL.act(async () => {
      RNTL.fireEvent.press(more());
    });
    await settle();
    expect(words()).not.toContain(en('alPoopSaveFail')); // the next change clears the message
    expect(shown()).toBe('Every 8 hours');
  });
});
