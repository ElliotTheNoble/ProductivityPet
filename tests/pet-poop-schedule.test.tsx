import * as ReactNative from 'react-native';
import * as ReactTop from 'react';

import { HOUR, T0, TEST_PIN, configurePin, flush, freezeClock, iso, loadApp, pet, setClock, unfreezeClock, type App } from './helpers';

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

// Phase 12a: the poop settings, a fresh schedule whenever they change, and the one check shared by launch, the minute tick and the foreground. Nothing about the screens: only the engine.

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
let randomSpy: jest.SpyInstance;
beforeEach(() => {
  freezeClock(T0);
  randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5); // a random wait is the middle of its range: 5.5 hours for a first pile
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
const HOUSEHOLD = `${P}household`;
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const S = () => require('@/utils/pet-poop-settings') as typeof import('@/utils/pet-poop-settings');
const C = () => require('@/utils/pet-poop-check') as typeof import('@/utils/pet-poop-check');
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const at = (hours: number) => iso(T0 + hours * HOUR);
const pile = (n: number) => ({ id: `pile-${n}`, size: 'small', cleanupRemaining: 1, createdAt: at(-1), offsetXPx: -120 + n * 30, offsetYPx: 20 });
const familyJson = (pets: object[], extra: object = {}) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 }, ...extra });
// A hatched pet whose next poop event is due at `due` hours from T0 ('' = no schedule yet).
const hatched = (over: Record<string, unknown> = {}, due: number | '' = 3, piles = 0, profileOver: Record<string, unknown> = {}) =>
  pet({ id: 'a', ...over, p: { nextPoopEventAt: due === '' ? '' : at(due), poopPiles: Array.from({ length: piles }, (_, i) => pile(i + 1)), needsBath: piles > 0, ...profileOver } } as never);
const mem = (app: App, id = 'a') => app.family.peekFamily()!.pets.find((p) => p.id === id)!;
const diskFamily = async (app: App, key = FAMILY_KEY) => JSON.parse((await app.dump()).get(key)!);
const check = async () => C().runPoopCheck();
const settle = async () => {
  await check();
  await flush();
};

async function bootMain(pets: object[] = [hatched()], extra: object = {}) {
  const app = await loadApp({ [FAMILY_KEY]: familyJson(pets, extra) });
  await app.family.ensureFamilyLoaded();
  await flush();
  return app;
}

describe('a profile that never changed the settings behaves exactly as before', () => {
  test('Automatic with no settings record: nothing is rescheduled, no marker is written, and an overdue pile appears as it always did', async () => {
    const app = await bootMain([hatched({}, -1, 0)]);
    const before = mem(app).profile.nextPoopEventAt;
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(1); // due an hour ago: one pile (Automatic)
    expect(mem(app).profile.nextPoopEventAt).toBe(at(2)); // and the second is scheduled 2 hours after the due moment, as always
    expect(before).toBe(at(-1));
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBeUndefined();
    expect((await app.dump()).has(SETTINGS_KEY)).toBe(false); // nothing was written for settings
    expect(await S().getPoopSettings()).toEqual({ enabled: true, mode: 'automatic', intervalHours: 4 });
    expect(S().poopSourceNow().rules).toEqual({ kind: 'automatic' });
  });

  test('an unchanged schedule that is not yet due is left alone by the check', async () => {
    const app = await bootMain([hatched({}, 3)]);
    await settle();
    expect(mem(app).profile.nextPoopEventAt).toBe(at(3));
    expect(mem(app).profile.poopPiles).toHaveLength(0);
  });
});

describe('Off and On', () => {
  test('turning poop Off: no new poop, the existing piles and the dirty state stay, the schedule is cleared, and the change is remembered', async () => {
    const app = await bootMain([hatched({}, -2, 2)]);
    const saved = await S().savePoopSettings({ enabled: false });
    expect(saved).toMatchObject({ ok: true, settings: { enabled: false, mode: 'automatic' } });
    await settle();
    const changedAt = (saved as { settings: { changedAt: string } }).settings.changedAt;
    expect(changedAt).toBe(iso(T0));
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBe(changedAt);
    expect(mem(app).profile.nextPoopEventAt).toBe('');
    expect(mem(app).profile.poopPiles).toHaveLength(2); // not removed
    expect(mem(app).profile.needsBath).toBe(true); // still dirty
    setClock(T0 + 30 * HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(2); // nothing new, however long it is left
    expect(mem(app).profile.nextPoopEventAt).toBe('');
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ enabled: false, changedAt });
  });

  test('turning it On again starts a fresh schedule: no poop right away even if the old schedule was long overdue, then a first pile after a random 3 to 8 hours', async () => {
    const app = await bootMain([hatched({}, -20, 0)]);
    await S().savePoopSettings({ enabled: false });
    await settle();
    setClock(T0 + 10 * HOUR);
    const on = await S().savePoopSettings({ enabled: true });
    expect(on).toMatchObject({ ok: true, settings: { enabled: true } });
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0); // nothing right away
    expect(mem(app).profile.nextPoopEventAt).toBe(at(10 + 5.5));
    setClock(T0 + 15 * HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    setClock(T0 + 16 * HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(1); // the first pile, as Automatic always made it
  });

  test('saving the same settings again changes nothing: no new change time, no new schedule', async () => {
    const app = await bootMain([hatched({}, 3)]);
    expect(await S().savePoopSettings({ enabled: true, mode: 'automatic' })).toMatchObject({ ok: true });
    await settle();
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBeUndefined();
    expect(mem(app).profile.nextPoopEventAt).toBe(at(3));
    expect((await app.dump()).has(SETTINGS_KEY)).toBe(false);
  });
});

describe('Custom', () => {
  test('1 hour: the first event is exactly an hour after the change; nothing before, one pile when due, the next an hour after that, and never two for one event', async () => {
    const app = await bootMain([hatched({}, -9, 0)]); // an old Automatic schedule that is long overdue
    expect(await S().savePoopSettings({ mode: 'custom', intervalHours: 1 })).toMatchObject({ ok: true });
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0); // the fresh schedule is applied BEFORE anything is checked for being overdue
    expect(mem(app).profile.nextPoopEventAt).toBe(at(1));
    setClock(T0 + 59 * 60 * 1000);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    setClock(T0 + HOUR + 60 * 1000);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(1);
    expect(mem(app).profile.needsBath).toBe(true);
    expect(mem(app).profile.nextPoopEventAt).toBe(iso(T0 + 2 * HOUR + 60 * 1000));
    await settle(); // the same moment again: nothing more
    expect(mem(app).profile.poopPiles).toHaveLength(1);
  });

  test('24 hours: nothing at 23 hours 59 minutes, one pile at 24 hours', async () => {
    const app = await bootMain([hatched({}, 1)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 24 });
    await settle();
    expect(mem(app).profile.nextPoopEventAt).toBe(at(24));
    setClock(T0 + 24 * HOUR - 60 * 1000);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    setClock(T0 + 24 * HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(1);
    expect(mem(app).profile.nextPoopEventAt).toBe(at(48));
  });

  test('changing the interval starts a fresh schedule from the change, whatever the old one said', async () => {
    const app = await bootMain([hatched({}, 1)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 2 });
    await settle();
    expect(mem(app).profile.nextPoopEventAt).toBe(at(2));
    setClock(T0 + 90 * 60 * 1000); // the 2-hour event is about to be due
    await S().savePoopSettings({ intervalHours: 5 });
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    expect(mem(app).profile.nextPoopEventAt).toBe(iso(T0 + 90 * 60 * 1000 + 5 * HOUR));
    // back to Automatic: a fresh random 3 to 8 hours (a clean floor)
    await S().savePoopSettings({ mode: 'automatic' });
    await settle();
    expect(mem(app).profile.nextPoopEventAt).toBe(iso(T0 + 90 * 60 * 1000 + 5.5 * HOUR));
  });

  test('missed events: after a long time away ONE pile is made on return and the next event is scheduled from that moment (no catch-up)', async () => {
    const app = await bootMain([hatched({}, 1, 1)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 2 });
    await settle();
    setClock(T0 + 10 * HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(2); // one more, not four
    expect(mem(app).profile.nextPoopEventAt).toBe(at(12));
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(2);
  });

  test('the limit of 5 piles holds: an hour at a time for a day makes five and no more; the schedule waits for a clean-up', async () => {
    const app = await bootMain([hatched({}, 1, 3)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 1 });
    await settle();
    for (let hour = 1; hour <= 24; hour += 1) {
      setClock(T0 + hour * HOUR + 1000);
      await settle();
      expect(mem(app).profile.poopPiles.length).toBeLessThanOrEqual(5);
    }
    expect(mem(app).profile.poopPiles).toHaveLength(5);
  });

  test('an Egg makes nothing in Custom either, and keeps its schedule for when it hatches (the sleeping and Sick gates are covered with the rules themselves)', async () => {
    const app = await bootMain([hatched({ growthUnits: 0 }, 1, 0)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 1 });
    await settle();
    setClock(T0 + 3 * HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    expect(mem(app).profile.nextPoopEventAt).toBe(at(1)); // its schedule waits for it
  });
});

describe('every animal', () => {
  test.each(['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck'])('%s: Custom 1 hour makes one pile when due, and the settings change reschedules it', async (species) => {
    const app = await bootMain([hatched(species === 'cat' ? {} : { species }, 5)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 1 });
    await settle();
    expect(mem(app).profile.nextPoopEventAt).toBe(at(1));
    setClock(T0 + HOUR);
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(1);
  });
});

describe('only living pets are rescheduled; nothing else on any pet changes', () => {
  test('a retired pet and a passed-away pet keep their schedule, and a living pet keeps its care values, piles and history', async () => {
    const dead = { state: 'deceased', diedAt: iso(T0 - HOUR), exhausted: false, lastEvaluatedAt: iso(T0) };
    const app = await bootMain([hatched({}, 1, 1), hatched({ id: 'r', retired: { since: iso(T0 - HOUR) } }, 7), hatched({ id: 'd', lifecycle: dead }, 9)]);
    const before = JSON.parse(JSON.stringify(app.family.peekFamily()));
    await S().savePoopSettings({ mode: 'custom', intervalHours: 3 });
    await settle();
    const after = app.family.peekFamily()!;
    expect(after.pets.find((p) => p.id === 'r')!.profile.nextPoopEventAt).toBe(at(7));
    expect(after.pets.find((p) => p.id === 'd')!.profile.nextPoopEventAt).toBe(at(9));
    const strip = (p: { profile: Record<string, unknown> }) => ({ ...p, profile: { ...p.profile, nextPoopEventAt: undefined, lastUpdatedAt: undefined } });
    for (const was of before.pets) {
      const now = after.pets.find((p) => p.id === was.id)!;
      expect(JSON.parse(JSON.stringify(strip(now)))).toEqual(JSON.parse(JSON.stringify(strip(was)))); // piles, hunger, cleanliness, happiness, energy, growth, history, accessories
    }
    expect(after.wallet).toEqual(before.wallet);
  });
});

describe('restarts', () => {
  test('the settings, the schedule and the marker survive closing the app; reopening reschedules nothing and the next event comes when it was due', async () => {
    const app = await bootMain([hatched({}, 1)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 2 });
    await settle();
    const marker = app.family.peekFamily()!.poopRulesAppliedAt;
    expect(marker).toBe(iso(T0));
    await flush();
    const next = await loadApp(undefined, await app.dump());
    await next.family.ensureFamilyLoaded();
    expect(await S().getPoopSettings()).toMatchObject({ enabled: true, mode: 'custom', intervalHours: 2, changedAt: marker });
    expect(S().poopSourceNow().rules).toEqual({ kind: 'custom', intervalMs: 2 * HOUR });
    setClock(T0 + 30 * 60 * 1000);
    await check();
    expect(next.family.peekFamily()!.poopRulesAppliedAt).toBe(marker);
    expect(mem(next).profile.nextPoopEventAt).toBe(at(2)); // not moved by the restart
    setClock(T0 + 2 * HOUR);
    await check();
    expect(mem(next).profile.poopPiles).toHaveLength(1);
  });

  test('Off survives a restart: still no new poop, piles still there', async () => {
    const app = await bootMain([hatched({}, -1, 2)]);
    await S().savePoopSettings({ enabled: false });
    await settle();
    await flush();
    const next = await loadApp(undefined, await app.dump());
    await next.family.ensureFamilyLoaded();
    setClock(T0 + 50 * HOUR);
    await check();
    expect(mem(next).profile.poopPiles).toHaveLength(2);
    expect((await S().getPoopSettings()).enabled).toBe(false);
  });
});

describe('checks never overlap', () => {
  test('six checks at once for one due event make exactly one pile', async () => {
    const app = await bootMain([hatched({}, 1)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 1 });
    await settle();
    setClock(T0 + 3 * HOUR);
    await Promise.all([check(), check(), check(), check(), check(), check()]);
    await flush();
    expect(mem(app).profile.poopPiles).toHaveLength(1);
    expect(mem(app).profile.nextPoopEventAt).toBe(at(4));
  });

  test('a tick, a foreground event and a settings change in the same moment make one schedule change and at most one pile', async () => {
    const app = await bootMain([hatched({}, -2, 0)]);
    expect(await S().savePoopSettings({ mode: 'custom', intervalHours: 1 })).toMatchObject({ ok: true }); // (this also starts a check of its own)
    await Promise.all([check(), check(), C().runPoopCheck({ needsUpdate: false })]); // a tick and a foreground event in the same moment
    await settle();
    expect(mem(app).profile.poopPiles).toHaveLength(0);
    expect(mem(app).profile.nextPoopEventAt).toBe(at(1));
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBe(iso(T0));
  });
});

describe('save failures never advance the marker', () => {
  test('the new schedule cannot be saved: the marker and the schedule stay as they were, nothing is made, and the next check applies it', async () => {
    const app = await bootMain([hatched({}, -1, 0)]);
    await S().savePoopSettings({ mode: 'custom', intervalHours: 1 }); // the settings record is saved...
    await flush();
    // ...but start again with a failing pet-family save
    const app2 = await loadApp({ [FAMILY_KEY]: familyJson([hatched({}, -1, 0)]) });
    await app2.family.ensureFamilyLoaded();
    await flush();
    const real = app2.AsyncStorage.setItem;
    app2.AsyncStorage.setItem = jest.fn(async (key: string, value: string) => {
      if (key === FAMILY_KEY) throw new Error('disk full');
      return real(key, value);
    });
    await S().savePoopSettings({ mode: 'custom', intervalHours: 1 });
    await settle();
    expect(app2.family.peekFamily()!.poopRulesAppliedAt).toBeUndefined(); // the marker did not advance
    expect(mem(app2).profile.nextPoopEventAt).toBe(at(-1)); // back as it was
    expect(mem(app2).profile.poopPiles).toHaveLength(0); // and no pile was made on an uncertain schedule
    app2.AsyncStorage.setItem = real;
    await settle();
    expect(app2.family.peekFamily()!.poopRulesAppliedAt).toBe(iso(T0));
    expect(mem(app2).profile.nextPoopEventAt).toBe(at(1));
    expect(app).toBeTruthy();
  });

  test('the settings themselves cannot be saved: the old settings stay in force, in memory and on disk, and nothing is rescheduled', async () => {
    const app = await bootMain([hatched({}, 3)]);
    const real = app.AsyncStorage.setItem;
    app.AsyncStorage.setItem = jest.fn(async (key: string, value: string) => {
      if (key === SETTINGS_KEY) throw new Error('disk full');
      return real(key, value);
    });
    expect(await S().savePoopSettings({ enabled: false })).toEqual({ ok: false, reason: 'storage' });
    await settle();
    expect((await S().getPoopSettings()).enabled).toBe(true);
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBeUndefined();
    expect(mem(app).profile.nextPoopEventAt).toBe(at(3));
    expect((await app.dump()).has(SETTINGS_KEY)).toBe(false);
    app.AsyncStorage.setItem = real;
  });

  test('invalid hours or a bad mode are refused and change nothing', async () => {
    await bootMain([hatched({}, 3)]);
    for (const patch of [{ intervalHours: 0 }, { intervalHours: 25 }, { intervalHours: 2.5 }, { mode: 'turbo' as never }]) {
      expect(await S().savePoopSettings(patch)).toEqual({ ok: false, reason: 'invalid' });
    }
    expect((await S().getPoopSettings()).changedAt).toBeUndefined();
  });
});

describe('Family Mode: a child\'s rules come from the parent, never from the child', () => {
  async function bootFamily() {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    const app: App = await loadApp();
    await app.profiles.ensureProfilesReady();
    await configurePin(app, { unlocked: true });
    const ids: Record<string, string> = {};
    randomSpy.mockRestore(); // the children's ids are made with Math.random: they must differ
    for (const name of ['Billy', 'Sarah']) ids[name] = ((await H().addChild(name)) as { id?: string }).id!;
    randomSpy = jest.spyOn(Math, 'random').mockReturnValue(0.5);
    await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
    for (const name of ['Billy', 'Sarah']) await app.AsyncStorage.setItem(scoped(ids[name], 'petFamily'), familyJson([hatched({ id: `${name[0].toLowerCase()}1` }, -2, 0)]));
    return { app, ids };
  }
  const enter = async (app: App, id: string) => {
    const result = await app.profiles.switchProfile(id);
    if (!result.ok) throw new Error(`switch refused: ${JSON.stringify(result)} for ${id}; known: ${app.profiles.getProfilesStatus().profiles.map((x) => x.id).join(',')}`);
  };
  const childPet = (app: App, id: string) => app.family.peekFamily()!.pets.find((p) => p.id === id)!;
  const parentSets = async (id: string, poop: object) => {
    const result = await H().updateChildSettings(id, { poop } as never);
    if (!result.ok) throw new Error(`the parent's change was refused: ${result.reason}`);
  };

  test('a child cannot change the poop settings, and a record in the child\'s own storage is ignored: only the household counts', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: true, mode: 'custom', intervalHours: 6, changedAt: at(0) });
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await S().savePoopSettings({ enabled: false })).toEqual({ ok: false, reason: 'not-allowed' });
    expect(S().mayChangeOwnPoopSettings()).toBe(false);
    await app.AsyncStorage.setItem(scoped(ids.Billy, 'poopSettings'), JSON.stringify({ enabled: false, mode: 'automatic', intervalHours: 1, changedAt: at(0) })); // an attempt to override
    const source = await S().ensurePoopSource();
    expect(source.rules).toEqual({ kind: 'custom', intervalMs: 6 * HOUR }); // the parent's setting
    expect(source.changedAt).toBe(at(0));
    expect((await app.dump()).get(scoped(ids.Billy, 'poopSettings'))).toContain('"intervalHours":1'); // nothing here wrote or removed it
  });

  test('the parent\'s setting is applied by the child\'s own profile: a fresh schedule from the moment it is applied, no poop right away, the marker advances once', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: true, mode: 'custom', intervalHours: 6, changedAt: at(-5) });
    setClock(T0 + HOUR); // the child opens the app an hour later (it was closed when the parent changed the setting)
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await settle();
    expect(childPet(app, 'b1').profile.poopPiles).toHaveLength(0); // the old schedule (due 3 hours ago) did not make a pile
    expect(childPet(app, 'b1').profile.nextPoopEventAt).toBe(at(1 + 6));
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBe(at(-5));
    await settle();
    expect(childPet(app, 'b1').profile.nextPoopEventAt).toBe(at(7)); // applied once
  });

  test('a parent turning poop Off for one child leaves the other child and the main profile as they were, and the child\'s piles stay', async () => {
    const { app, ids } = await bootFamily();
    await app.AsyncStorage.setItem(scoped(ids.Billy, 'petFamily'), familyJson([hatched({ id: 'b1' }, -2, 2)]));
    await parentSets(ids.Billy, { enabled: false, mode: 'automatic', intervalHours: 4, changedAt: at(0) });
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await settle();
    expect(childPet(app, 'b1').profile.nextPoopEventAt).toBe('');
    expect(childPet(app, 'b1').profile.poopPiles).toHaveLength(2);
    setClock(T0 + 40 * HOUR);
    await settle();
    expect(childPet(app, 'b1').profile.poopPiles).toHaveLength(2);
    setClock(T0); // (Sarah's pet is looked at now, not 40 hours of neglect later, when it would be too sick to poop)
    await enter(app, ids.Sarah);
    await app.family.ensureFamilyLoaded();
    await settle();
    expect(app.family.peekFamily()!.poopRulesAppliedAt).toBeUndefined(); // Sarah's parent never changed anything: nothing was rescheduled
    expect(childPet(app, 's1').profile.poopPiles.length).toBeGreaterThan(0); // Automatic, as ever
    await flush();
    expect((await diskFamily(app, scoped(ids.Billy, 'petFamily'))).poopRulesAppliedAt).toBe(at(0));
  });

  test('a household that cannot be read means no new poop for now: nothing is made, nothing is rescheduled, and it does not fall back to Automatic', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: true, mode: 'custom', intervalHours: 1, changedAt: at(0) });
    await flush();
    const bad = await loadApp(undefined, await app.dump());
    const realGet = bad.AsyncStorage.getItem;
    bad.AsyncStorage.getItem = jest.fn(async (key: string) => {
      if (key === HOUSEHOLD) throw new Error('cannot read');
      return realGet(key);
    });
    await bad.profiles.ensureProfilesReady();
    await bad.profiles.switchProfile(ids.Billy);
    await bad.family.ensureFamilyLoaded();
    expect((await S().ensurePoopSource()).rules).toEqual({ kind: 'unknown' });
    setClock(T0 + 20 * HOUR);
    await C().runPoopCheck();
    await flush();
    const billy = bad.family.peekFamily()!.pets[0];
    expect(billy.profile.poopPiles).toHaveLength(0); // an overdue Automatic schedule would have made a pile
    expect(billy.profile.nextPoopEventAt).toBe(at(-2)); // untouched
    expect(bad.family.peekFamily()!.poopRulesAppliedAt).toBeUndefined();
  });

  test('a child the household does not list is "unknown" too', async () => {
    const { app, ids } = await bootFamily();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(S().poopSourceNow('someone-else').rules).toEqual({ kind: 'unknown' });
    expect(S().poopSourceNow(ids.Billy).rules).toEqual({ kind: 'automatic' }); // listed, no setting: poop on, Automatic
  });

  test('the main profile (an adult\'s own pets) keeps its own settings in Family Mode too, and a child\'s setting never reaches it', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: false, mode: 'automatic', intervalHours: 4, changedAt: at(0) });
    await enter(app, 'main');
    expect(S().mayChangeOwnPoopSettings('main')).toBe(true);
    expect(await S().savePoopSettings({ mode: 'custom', intervalHours: 3 })).toMatchObject({ ok: true });
    expect(JSON.parse((await app.dump()).get(SETTINGS_KEY)!)).toMatchObject({ mode: 'custom', intervalHours: 3 });
    expect((await app.dump()).has(scoped(ids.Billy, 'poopSettings'))).toBe(false);
  });

  test('the profile is switched while a check is running: nothing is written into the other profile', async () => {
    const { app, ids } = await bootFamily();
    await parentSets(ids.Billy, { enabled: true, mode: 'custom', intervalHours: 1, changedAt: at(0) });
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await flush();
    const sarahBefore = (await app.dump()).get(scoped(ids.Sarah, 'petFamily'));
    const running = C().runPoopCheck();
    await app.profiles.switchProfile(ids.Sarah);
    await running;
    await flush();
    expect((await app.dump()).get(scoped(ids.Sarah, 'petFamily'))).toBe(sarahBefore);
    const billy = await diskFamily(app, scoped(ids.Billy, 'petFamily'));
    // whatever finished, it is Billy's own record and it is whole: either the check got as far as saving his fresh schedule (marker and schedule together) or it did not touch him
    if (billy.poopRulesAppliedAt) expect([billy.poopRulesAppliedAt, billy.pets[0].profile.nextPoopEventAt]).toEqual([at(0), at(1)]);
    else expect(billy.pets[0].profile.nextPoopEventAt).toBe(at(-2));
    expect(TEST_PIN).toBeTruthy();
  });
});

describe('wiring', () => {
  test('launch, a different pet, the minute tick and the foreground all use the one shared check', () => {
    const layout = require('fs').readFileSync(require('path').resolve('src/app/_layout.tsx'), 'utf8') as string;
    expect(layout).toMatch(/runPoopCheck\(\{ needsUpdate: true \}\)/);
    const tick = layout.slice(layout.indexOf('const tick = () => {'), layout.indexOf('const subscription'));
    expect(tick).toMatch(/runPoopCheck\(\)/);
    expect(layout).toMatch(/AppState\.addEventListener\('change', \(next\) => \{\s*if \(next === 'active'\) tick\(\);/);
    expect(layout).not.toMatch(/import \{[^}]*checkForPoopAccumulation/); // no second copy of the check
    const home = require('fs').readFileSync(require('path').resolve('src/app/index.tsx'), 'utf8') as string;
    expect(home).toMatch(/applyCleanUpPile\(petProfile, pileId, new Date\(\), poopSourceNow\(\)\.rules\)/);
  });
});
