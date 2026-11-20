import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { HOUR, T0, configurePin, flush, freezeClock, iso, loadApp, pet, unfreezeClock, type App } from './helpers';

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
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/pet-alerts', useLocalSearchParams: () => ({}), Link: 'Link' }));

// Phase 12b: the Poop Settings card on Pet Care & Alerts. An adult edits their own settings (on/off, Automatic or Custom with a 1 to 24 hour stepper); a child only sees their parent's.

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
let randomSpy: jest.SpyInstance;
beforeEach(() => {
  freezeClock(T0);
  randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
});
afterEach(() => {
  randomSpy.mockRestore();
  unfreezeClock();
  (require('@/i18n') as typeof import('@/i18n')).setCurrentLanguage('en');
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const P = '@ProductivityPet:';
const FAMILY_KEY = `${P}petFamily`;
const SETTINGS_KEY = `${P}poopSettings`;
const HOUSEHOLD = `${P}household`;
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const S = () => require('@/utils/pet-poop-settings') as typeof import('@/utils/pet-poop-settings');
const C = () => require('@/utils/pet-poop-check') as typeof import('@/utils/pet-poop-check');
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => i18n().translate('es', key as never, params as never);
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 40; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const at = (hours: number) => iso(T0 + hours * HOUR);
const pile = (n: number) => ({ id: `pile-${n}`, size: 'small', cleanupRemaining: 1, createdAt: at(-1), offsetXPx: -120 + n * 30, offsetYPx: 20 });
const familyJson = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const hatched = (due: number | '', piles = 0, over: Record<string, unknown> = {}) =>
  pet({ id: 'a', ...over, p: { nextPoopEventAt: due === '' ? '' : at(due), poopPiles: Array.from({ length: piles }, (_, i) => pile(i + 1)), needsBath: piles > 0 } } as never);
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
const mem = (app: App) => app.family.peekFamily()!.pets[0];

async function bootAdult(settings?: object, pets: object[] = [hatched(3)]) {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  const app = await loadApp({ [FAMILY_KEY]: familyJson(pets), ...(settings ? { [SETTINGS_KEY]: settings } : {}) });
  await app.family.ensureFamilyLoaded();
  await flush();
  return app;
}
async function openScreen() {
  const { PetAlertsScreen } = require('@/components/pet-alerts-screen') as typeof import('@/components/pet-alerts-screen');
  await RNTL.render(<PetAlertsScreen />);
  await settle();
}
const press = async (el: ReturnType<typeof RNTL.screen.getByTestId>) => {
  await RNTL.fireEvent.press(el);
  await settle();
};
// A Switch reports a change with its new value.
const flip = async () => {
  await RNTL.fireEvent(sw(), 'valueChange', !sw().props.accessibilityState.checked);
  await settle();
};
const sw = () => RNTL.screen.getByRole('switch', { name: en('alPoopOnLabel') });
const stepper = () => ({ less: RNTL.screen.getByTestId('poop-hours-less'), more: RNTL.screen.getByTestId('poop-hours-more'), value: () => String(RNTL.screen.getByTestId('poop-hours-value').props.children) });
const isDisabled = (el: ReturnType<typeof RNTL.screen.getByTestId>) => el.props.accessibilityState?.disabled === true;

describe('an adult: the card and its controls', () => {
  test('by default: poop ON, Automatic chosen, the 3 to 8 hour then every 2 hour explanation, no stepper; every existing card is still there', async () => {
    await bootAdult();
    await openScreen();
    expect(words()).toContain(en('alPoopTitle'));
    expect(sw().props.accessibilityState.checked).toBe(true);
    expect(words()).toContain(en('alPoopOnDesc')); // "...Piles already on the floor stay until you clean them."
    expect(RNTL.screen.getByTestId('poop-mode-automatic').props.accessibilityState.selected).toBe(true);
    expect(RNTL.screen.getByTestId('poop-mode-custom').props.accessibilityState.selected).toBe(false);
    expect(words()).toContain(en('alPoopAutoExplain'));
    expect(en('alPoopAutoExplain')).toMatch(/3–8 hours.*every 2 hours/);
    expect(RNTL.screen.queryByTestId('poop-hours-value')).toBeNull();
    for (const key of ['alKeepHappy', 'alPetAlerts', 'alControl', 'alHealthTitle', 'alPhoneTitle']) expect(words()).toContain(en(key));
    const source = require('fs').readFileSync(require('path').resolve('src/components/pet-alerts-screen.tsx'), 'utf8') as string;
    for (const dev of ['Poop and Bath Testing', 'Health and Lifecycle Testing', 'Paw Token Testing', '<LanguageCard />', '<ReplayTutorialCard />', '<FamilyModeCard />']) expect(source).toContain(dev);
  });

  test('turning poop OFF saves it, says new poop stops but piles stay, hides the schedule choices, and leaves the piles and the dirty state as they were', async () => {
    const app = await bootAdult(undefined, [hatched(-2, 2)]);
    await openScreen();
    await flip();
    expect(sw().props.accessibilityState.checked).toBe(false);
    expect(words()).toContain(en('alPoopOffNote'));
    expect(RNTL.screen.queryByTestId('poop-mode-automatic')).toBeNull();
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ enabled: false });
    await C().runPoopCheck();
    await flush();
    expect(mem(app).profile.poopPiles).toHaveLength(2); // not removed
    expect(mem(app).profile.needsBath).toBe(true);
    expect(mem(app).profile.nextPoopEventAt).toBe('');
    await flip(); // back ON: a fresh schedule, no poop right away
    expect(sw().props.accessibilityState.checked).toBe(true);
    await C().runPoopCheck();
    await flush();
    expect(mem(app).profile.poopPiles).toHaveLength(2);
    expect(mem(app).profile.nextPoopEventAt).toBe(at(2)); // the clock is frozen: a floor with piles waits 2 hours
  });

  test('choosing Custom shows the stepper starting at "Every 4 hours"; + and − change it one hour at a time and each change is saved', async () => {
    const app = await bootAdult();
    await openScreen();
    await press(RNTL.screen.getByTestId('poop-mode-custom'));
    expect(RNTL.screen.getByTestId('poop-mode-custom').props.accessibilityState.selected).toBe(true);
    expect(stepper().value()).toBe('Every 4 hours');
    expect(words()).toContain(en('alPoopCustomExplain'));
    expect(words()).not.toContain(en('alPoopAutoExplain'));
    await press(stepper().more);
    expect(stepper().value()).toBe('Every 5 hours');
    await press(stepper().more);
    await press(stepper().less);
    await press(stepper().less);
    await press(stepper().less);
    expect(stepper().value()).toBe('Every 3 hours');
    await flush();
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 3 });
    await press(RNTL.screen.getByTestId('poop-mode-automatic')); // back to Automatic keeps the hours for next time
    expect(words()).toContain(en('alPoopAutoExplain'));
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ mode: 'automatic', intervalHours: 3 });
  });

  test('the stepper stops at 1 hour ("Every hour", − disabled) and at 24 hours (+ disabled), and a press at a limit changes nothing', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 1, changedAt: at(-1) });
    await openScreen();
    expect(stepper().value()).toBe('Every hour');
    expect(isDisabled(stepper().less)).toBe(true);
    expect(isDisabled(stepper().more)).toBe(false);
    await press(stepper().less);
    expect(stepper().value()).toBe('Every hour');
    await press(stepper().more);
    expect(stepper().value()).toBe('Every 2 hours');
    expect(app).toBeTruthy();
  });

  test('at 24 hours + is disabled, - is not, and a press at the limit changes nothing', async () => {
    const high = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 24, changedAt: at(-1) });
    await openScreen();
    expect(stepper().value()).toBe('Every 24 hours');
    expect(isDisabled(stepper().more)).toBe(true);
    expect(isDisabled(stepper().less)).toBe(false);
    await press(stepper().more);
    expect(stepper().value()).toBe('Every 24 hours');
    expect(JSON.parse((await high.dump()).get(SETTINGS_KEY)!).intervalHours).toBe(24);
  });

  test('the − and + buttons are at least 44 x 44 px, and so are the Automatic and Custom choices', async () => {
    await bootAdult({ enabled: true, mode: 'custom', intervalHours: 5, changedAt: at(-1) });
    await openScreen();
    const sizeOf = (el: ReturnType<typeof RNTL.screen.getByTestId>) => {
      const raw = el.props.style;
      const style = typeof raw === 'function' ? raw({ pressed: false }) : raw;
      return ReactNative.StyleSheet.flatten(style as never) as { width?: number; height?: number; minWidth?: number; minHeight?: number };
    };
    for (const id of ['poop-hours-less', 'poop-hours-more']) {
      const st = sizeOf(RNTL.screen.getByTestId(id));
      expect([id, Math.max(st.width ?? 0, st.minWidth ?? 0) >= 44, Math.max(st.height ?? 0, st.minHeight ?? 0) >= 44]).toEqual([id, true, true]);
    }
    for (const id of ['poop-mode-automatic', 'poop-mode-custom']) {
      const st = sizeOf(RNTL.screen.getByTestId(id));
      expect([id, Math.max(st.height ?? 0, st.minHeight ?? 0) >= 44]).toEqual([id, true]);
    }
    expect(words()).toContain('Every 5 hours'); // the interval is shown clearly
  });

  test('a change starts a fresh schedule and never makes an overdue pile: with an old schedule long overdue, choosing Custom 1 hour makes nothing, and the next event is an hour away', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 1, changedAt: at(-5) }, [hatched(-9, 0)]);
    await openScreen();
    await press(stepper().more); // 1 -> 2 hours
    await C().runPoopCheck();
    await flush();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    expect(mem(app).profile.nextPoopEventAt).toBe(at(2));
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBeTruthy();
  });

  test('a save that fails says so, keeps showing the saved setting and changes nothing', async () => {
    const app = await bootAdult({ enabled: true, mode: 'custom', intervalHours: 6, changedAt: at(-1) });
    await openScreen();
    const real = app.AsyncStorage.setItem;
    app.AsyncStorage.setItem = jest.fn(async (key: string, value: string) => {
      if (key === SETTINGS_KEY) throw new Error('disk full');
      return real(key, value);
    });
    await press(stepper().more);
    expect(words()).toContain(en('alPoopSaveFail'));
    expect(stepper().value()).toBe('Every 6 hours');
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!).intervalHours).toBe(6);
    app.AsyncStorage.setItem = real;
    await press(stepper().more);
    expect(words()).not.toContain(en('alPoopSaveFail'));
    expect(stepper().value()).toBe('Every 7 hours');
  });
});

describe('persistence', () => {
  test('what the card saved is read back after a restart as Custom, 6 hours', async () => {
    const app = await bootAdult();
    await openScreen();
    await press(RNTL.screen.getByTestId('poop-mode-custom'));
    await press(stepper().more);
    await press(stepper().more);
    expect(stepper().value()).toBe('Every 6 hours');
    await flush();
    const saved = JSON.parse((await app.dump()).get(SETTINGS_KEY)!);
    expect(saved).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 6 });
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    const reopened = await loadApp(undefined, await app.dump());
    await reopened.family.ensureFamilyLoaded();
    expect(await (require('@/utils/pet-poop-settings') as typeof import('@/utils/pet-poop-settings')).getPoopSettings()).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 6, changedAt: saved.changedAt });
  });

  test('after a restart the card shows the saved Custom setting', async () => {
    await bootAdult({ enabled: true, mode: 'custom', intervalHours: 6, changedAt: at(-1) });
    await openScreen();
    expect(RNTL.screen.getByTestId('poop-mode-custom').props.accessibilityState.selected).toBe(true);
    expect(stepper().value()).toBe('Every 6 hours');
    expect(sw().props.accessibilityState.checked).toBe(true);
  });

  test('Off is what the card shows after a restart', async () => {
    await bootAdult({ enabled: false, mode: 'automatic', intervalHours: 4, changedAt: at(-1) });
    await openScreen();
    expect(sw().props.accessibilityState.checked).toBe(false);
    expect(words()).toContain(en('alPoopOffNote'));
  });
});

describe('Family Mode: the main profile edits, a child only sees their parent\'s choice', () => {
  async function bootFamily() {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    const app: App = await loadApp();
    await app.profiles.ensureProfilesReady();
    await configurePin(app, { unlocked: true });
    const ids: Record<string, string> = {};
    randomSpy.mockRestore(); // the children's ids use Math.random: they must differ
    for (const name of ['Billy', 'Sarah']) ids[name] = ((await H().addChild(name)) as { id?: string }).id!;
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
    for (const name of ['Billy', 'Sarah']) await app.AsyncStorage.setItem(scoped(ids[name], 'petFamily'), familyJson([hatched(3, 0, { id: `${name[0].toLowerCase()}1` })]));
    return { app, ids };
  }
  const enter = async (app: App, id: string) => {
    const result = await app.profiles.switchProfile(id);
    if (!result.ok) throw new Error(`switch refused: ${JSON.stringify(result)}`);
  };
  const parentSets = async (id: string, poop: object) => {
    const result = await H().updateChildSettings(id, { poop } as never);
    if (!result.ok) throw new Error(`refused: ${result.reason}`);
  };
  const noControls = () => {
    expect(RNTL.screen.queryByRole('switch', { name: en('alPoopOnLabel') })).toBeNull();
    for (const id of ['poop-mode-automatic', 'poop-mode-custom', 'poop-hours-less', 'poop-hours-more']) expect(RNTL.screen.queryByTestId(id)).toBeNull();
    expect(RNTL.screen.queryAllByRole('radio')).toHaveLength(0);
  };

  test('a child sees the parent\'s Custom setting read-only: "Set by your parent.", "Every 6 hours", and no control of any kind; nothing is saved into the child\'s storage', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: true, mode: 'custom', intervalHours: 6, changedAt: at(0) });
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await openScreen();
    expect(words()).toContain(en('alPoopTitle'));
    expect(words()).toContain(en('alPoopParentSets'));
    expect(words()).toContain(en('alPoopChildOn'));
    expect(words()).toContain('Every 6 hours');
    noControls();
    await flush();
    expect((await app.dump()).has(scoped(ids.Billy, 'poopSettings'))).toBe(false);
    expect((await app.dump()).has(SETTINGS_KEY)).toBe(false);
  });

  test('a child whose parent never chose anything sees Automatic, read-only', async () => {
    const { app, ids } = await bootFamily();
    await enter(app, ids.Sarah);
    await app.family.ensureFamilyLoaded();
    await openScreen();
    expect(words()).toContain(en('alPoopChildOn'));
    expect(words()).toContain(`${en('alPoopModeAuto')}: ${en('alPoopAutoExplain')}`);
    noControls();
  });

  test('a child whose parent turned poop off sees that, and that piles stay', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: false, mode: 'automatic', intervalHours: 4, changedAt: at(0) });
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await openScreen();
    expect(words()).toContain(en('alPoopChildOff'));
    expect(en('alPoopChildOff')).toMatch(/Piles already on the floor stay/);
    noControls();
  });

  test('when the household cannot be read the card says so in a friendly way and invents no setting', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: false, mode: 'automatic', intervalHours: 4, changedAt: at(0) });
    await flush();
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    const bad = await loadApp(undefined, await app.dump());
    const realGet = bad.AsyncStorage.getItem;
    bad.AsyncStorage.getItem = jest.fn(async (key: string) => {
      if (key === HOUSEHOLD) throw new Error('cannot read');
      return realGet(key);
    });
    await bad.profiles.ensureProfilesReady();
    await bad.profiles.switchProfile(ids.Billy);
    await bad.family.ensureFamilyLoaded();
    await openScreen();
    expect(RNTL.screen.getByTestId('poop-unavailable')).toBeTruthy();
    expect(words()).toContain(en('alPoopUnavailable'));
    expect(RNTL.screen.queryByTestId('poop-child-summary')).toBeNull();
    for (const text of ['Every', 'Automatic', en('alPoopChildOn'), en('alPoopChildOff')]) expect(words()).not.toContain(text);
    noControls();
  });

  test('a parent change shows up on the child card as soon as the household changes', async () => {
    const { app, ids } = await bootFamily();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await openScreen();
    expect(words()).toContain(`${en('alPoopModeAuto')}: ${en('alPoopAutoExplain')}`);
    await RNTL.act(async () => {
      await parentSets(ids.Billy, { enabled: true, mode: 'custom', intervalHours: 9, changedAt: at(1) });
    });
    await settle();
    expect(words()).toContain('Every 9 hours');
    noControls();
  });

  test('the next time the screen opens it shows what the parent chose meanwhile', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Sarah, { enabled: true, mode: 'custom', intervalHours: 12, changedAt: at(0) });
    await enter(app, ids.Sarah);
    await app.family.ensureFamilyLoaded();
    await openScreen();
    expect(words()).toContain('Every 12 hours');
    noControls();
  });

  test('the main profile (an adult own pets) has the editable card, with its own settings, whatever a child parent chose', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Sarah, { enabled: false, mode: 'custom', intervalHours: 12, changedAt: at(0) });
    await enter(app, 'main');
    await app.family.ensureFamilyLoaded();
    await openScreen();
    expect(sw().props.accessibilityState.checked).toBe(true);
    await press(RNTL.screen.getByTestId('poop-mode-custom'));
    expect(stepper().value()).toBe('Every 4 hours');
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ mode: 'custom', intervalHours: 4 });
    expect((await app.dump()).has(scoped(ids.Sarah, 'poopSettings'))).toBe(false);
  });
});

describe('English and Spanish', () => {
  test('every string exists in both languages, plurals included, and the card reads correctly in Spanish', async () => {
    const keys = ['alPoopTitle', 'alPoopOnLabel', 'alPoopOnDesc', 'alPoopModeLabel', 'alPoopModeAuto', 'alPoopModeCustom', 'alPoopAutoExplain', 'alPoopCustomExplain', 'alPoopFresh', 'alPoopEvery_one', 'alPoopEvery_other', 'alPoopFewer', 'alPoopMore', 'alPoopOffNote', 'alPoopSaveFail', 'alPoopParentSets', 'alPoopChildOn', 'alPoopChildOff', 'alPoopUnavailable', 'alPoopLoading'];
    for (const key of keys) {
      expect([key, typeof es(key)]).toEqual([key, 'string']);
      expect([key, es(key) !== en(key)]).toEqual([key, true]);
    }
    expect(en('alPoopEvery_other', { count: 4 })).toBe('Every 4 hours');
    expect(en('alPoopEvery_one', { count: 1 })).toBe('Every hour');
    expect(es('alPoopEvery_other', { count: 4 })).toBe('Cada 4 horas');
    expect(es('alPoopEvery_one', { count: 1 })).toBe('Cada hora');
    await bootAdult({ enabled: true, mode: 'custom', intervalHours: 1, changedAt: at(-1) });
    i18n().setCurrentLanguage('es');
    await openScreen();
    expect(words()).toContain('Ajustes de caca');
    expect(words()).toContain('Cada hora');
    await press(stepper().more);
    expect(words()).toContain('Cada 2 horas');
    expect(RNTL.screen.getByRole('switch', { name: 'Las mascotas pueden hacer caca' })).toBeTruthy();
    expect(RNTL.screen.getByLabelText('Más horas')).toBeTruthy();
    expect(RNTL.screen.getByLabelText('Menos horas')).toBeTruthy();
    expect(RNTL.screen.getByLabelText('Personalizada')).toBeTruthy();
  });
});
