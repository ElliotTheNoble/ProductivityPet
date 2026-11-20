import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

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
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/dashboard', useLocalSearchParams: () => ({}), Link: 'Link' }));

// Phase 11c-2: a parent's rename of a child's pet. The request waits in the household; the child's own profile applies it to its own pet record, once, unless a
// newer name was set; nothing is ever written into another profile's pets directly.

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const P = '@ProductivityPet:';
const HOUSEHOLD = `${P}household`;
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const R = () => require('@/utils/household-pet-renames') as typeof import('@/utils/household-pet-renames');
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => i18n().translate('es', key as never, params as never);
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 30; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });
const familyJson = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const child = (id: string) => H().peekHousehold()!.children.find((c) => c.id === id)!;
const requests = (id: string) => child(id).petRenames ?? [];
const savedHousehold = async (app: App) => JSON.parse((await app.dump()).get(HOUSEHOLD)!);
const savedFamily = async (app: App, id: string) => JSON.parse((await app.dump()).get(scoped(id, 'petFamily'))!);
const savedFamilyRaw = async (app: App, id: string) => (await app.dump()).get(scoped(id, 'petFamily'));
const nameOf = (app: App, id: string) => app.family.peekFamily()!.pets.find((p) => p.id === id)!.name;
const dead = { state: 'deceased', diedAt: iso(T0 - HOUR), exhausted: false, lastEvaluatedAt: iso(T0) };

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
  await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
  await app.AsyncStorage.setItem(
    scoped(ids.Billy, 'petFamily'),
    familyJson([
      pet({ id: 'b-live', name: 'Biscuit', species: 'duck' } as never),
      pet({ id: 'b-retired', name: 'Sunny', retired: { since: iso(T0 - 24 * HOUR) } }),
      pet({ id: 'b-dead', name: 'Shadow', lifecycle: dead } as never),
    ])
  );
  await app.AsyncStorage.setItem(scoped(ids.Sarah, 'petFamily'), familyJson([pet({ id: 's-live', name: 'Luna' })]));
  if (options.unlocked === false) app.gate.lockParentArea();
  return { app, ids };
}

describe('asking for a rename (Parent Mode)', () => {
  test('a request is one saved change in the household with a unique id; the child\'s own record is not touched', async () => {
    const { app, ids } = await boot();
    const before = await savedFamilyRaw(app, ids.Billy);
    const result = await H().requestPetRename(ids.Billy, 'b-live', '  Mochi  ');
    expect(result).toMatchObject({ ok: true });
    expect(requests(ids.Billy)).toEqual([{ id: result.requestId, petId: 'b-live', name: 'Mochi', requestedAt: iso(T0) }]);
    expect(result.requestId).toMatch(/^rename-/);
    expect((await savedHousehold(app)).children.find((c: { id: string }) => c.id === ids.Billy).petRenames).toHaveLength(1);
    expect(requests(ids.Sarah)).toEqual([]);
    await flush();
    expect(await savedFamilyRaw(app, ids.Billy)).toBe(before); // nothing was written into the child's pets
  });

  test('it uses the same name rules, including the word check; a blank name asks for the generated label back', async () => {
    const { ids } = await boot();
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'a'.repeat(20))).toEqual({ ok: false, reason: 'invalid-name', problem: 'too-long' });
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'Mochi!')).toEqual({ ok: false, reason: 'invalid-name', problem: 'characters' });
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'shit')).toEqual({ ok: false, reason: 'invalid-name', problem: 'word' });
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'puta')).toEqual({ ok: false, reason: 'invalid-name', problem: 'word' });
    expect(await H().requestPetRename(ids.Billy, 'b-live', '1234567')).toEqual({ ok: false, reason: 'invalid-name', problem: 'long-number' });
    expect(await H().requestPetRename(ids.Billy, 'b-live', '--')).toEqual({ ok: false, reason: 'invalid-name', problem: 'no-letter-or-digit' });
    expect(requests(ids.Billy)).toEqual([]);
    expect(await H().requestPetRename(ids.Billy, 'b-live', '   ')).toMatchObject({ ok: true });
    expect(requests(ids.Billy)[0]).toMatchObject({ petId: 'b-live', name: null });
  });

  test('it needs a verified Parent PIN session: locked, nothing is saved; unlocked, it is', async () => {
    const { app, ids } = await boot({ unlocked: false });
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'Mochi')).toMatchObject({ ok: false, reason: 'locked' });
    expect(requests(ids.Billy)).toEqual([]);
    expect('petRenames' in (await savedHousehold(app)).children[0]).toBe(false);
    await app.gate.unlockParentArea(TEST_PIN);
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'Mochi')).toMatchObject({ ok: true });
  });

  test('a parent may always ask, even when the child\'s own renaming is turned off', async () => {
    const { ids } = await boot();
    expect(await H().updateChildSettings(ids.Billy, { canRenamePets: false })).toMatchObject({ ok: true });
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'Mochi')).toMatchObject({ ok: true });
    expect(child(ids.Billy).settings.canRenamePets).toBe(false); // the permission is left as it was
  });

  test('an unknown or archived child is refused, and nothing is saved', async () => {
    const { ids } = await boot();
    expect(await H().requestPetRename('nobody', 'b-live', 'Mochi')).toMatchObject({ ok: false, reason: 'not-found' });
    expect(await H().setChildArchived(ids.Sarah, true)).toMatchObject({ ok: true });
    expect(await H().requestPetRename(ids.Sarah, 's-live', 'Star')).toMatchObject({ ok: false, reason: 'not-found' });
    expect(requests(ids.Sarah)).toEqual([]);
  });

  test('a newer request for the same pet replaces the older one (with a new id); a request for another pet stays', async () => {
    const { ids } = await boot();
    const first = await H().requestPetRename(ids.Billy, 'b-live', 'One');
    const other = await H().requestPetRename(ids.Billy, 'b-dead', 'Ghost');
    setClock(T0 + 1000);
    const second = await H().requestPetRename(ids.Billy, 'b-live', 'Two');
    expect(second.requestId).not.toBe(first.requestId);
    expect(requests(ids.Billy).map((r) => [r.petId, r.name, r.id])).toEqual([['b-dead', 'Ghost', other.requestId], ['b-live', 'Two', second.requestId]]);
  });
});

describe('cancelling and clearing: only the exact request', () => {
  test('cancel removes that request only; the id of a replaced request cannot remove its replacement', async () => {
    const { ids } = await boot();
    const first = await H().requestPetRename(ids.Billy, 'b-live', 'One');
    const second = await H().requestPetRename(ids.Billy, 'b-live', 'Two');
    expect(await H().cancelPetRename(ids.Billy, first.requestId!)).toMatchObject({ ok: true }); // the old id: nothing to remove
    expect(requests(ids.Billy).map((r) => r.id)).toEqual([second.requestId]);
    expect(await H().cancelPetRename(ids.Billy, second.requestId!)).toMatchObject({ ok: true });
    expect(requests(ids.Billy)).toEqual([]);
    expect(await H().cancelPetRename(ids.Billy, second.requestId!)).toMatchObject({ ok: true }); // twice is harmless
  });

  test('cancel needs the Parent PIN session; the child-side clean-up does not, and also removes only its exact request', async () => {
    const { app, ids } = await boot();
    const a = await H().requestPetRename(ids.Billy, 'b-live', 'One');
    const b = await H().requestPetRename(ids.Billy, 'b-dead', 'Two');
    app.gate.lockParentArea();
    expect(await H().cancelPetRename(ids.Billy, a.requestId!)).toMatchObject({ ok: false });
    expect(requests(ids.Billy)).toHaveLength(2);
    expect(await H().acknowledgePetRename(ids.Billy, a.requestId!)).toMatchObject({ ok: true }); // the child's own profile, no PIN
    expect(requests(ids.Billy).map((r) => r.id)).toEqual([b.requestId]);
    expect(await H().acknowledgePetRename(ids.Billy, a.requestId!)).toMatchObject({ ok: true });
    expect(requests(ids.Billy).map((r) => r.id)).toEqual([b.requestId]);
  });

  test('clearing the last request removes the field from the saved record', async () => {
    const { app, ids } = await boot();
    const a = await H().requestPetRename(ids.Billy, 'b-live', 'One');
    await H().cancelPetRename(ids.Billy, a.requestId!);
    expect('petRenames' in (await savedHousehold(app)).children.find((c: { id: string }) => c.id === ids.Billy)).toBe(false);
  });
});

describe('the child\'s own profile applies it', () => {
  test('living, retired and deceased pets get the new name, with everything else on the records exactly as it was; the request is cleared', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await H().requestPetRename(ids.Billy, 'b-retired', 'Sunshine');
    await H().requestPetRename(ids.Billy, 'b-dead', 'Shade');
    await enter(app, ids.Billy);
    const loaded = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    expect(await R().applyPendingPetRenames()).toBe(3);
    const after = app.family.peekFamily()!;
    expect(after.pets.map((p) => p.name)).toEqual(['Mochi', 'Sunshine', 'Shade']);
    for (const was of loaded.pets) {
      const now = after.pets.find((p) => p.id === was.id)!;
      expect({ ...now, name: was.name, nameSetAt: undefined }).toEqual(was); // growth, needs, events, accessories, retired mark, lifecycle: all the same
      expect(now.nameSetAt).toBe(iso(T0));
    }
    expect(after.wallet).toEqual(loaded.wallet);
    expect(after.pets[1].retired).toEqual(loaded.pets[1].retired);
    expect(after.pets[2].lifecycle.state).toBe('deceased');
    expect(requests(ids.Billy)).toEqual([]);
    await flush();
    expect((await savedFamily(app, ids.Billy)).pets.map((p: { name: string }) => p.name)).toEqual(['Mochi', 'Sunshine', 'Shade']);
    expect('petRenames' in (await savedHousehold(app)).children.find((c: { id: string }) => c.id === ids.Billy)).toBe(false);
  });

  test('a blank request brings the generated label back', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', '');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await R().applyPendingPetRenames();
    const family = app.family.peekFamily()!;
    expect(nameOf(app, 'b-live')).toBeNull();
    expect(app.family.getPetLabel(family.pets[0], family.pets)).toBe('Duck 1');
  });

  test('only the right child\'s profile applies it: the other child and the main profile apply nothing, and the request waits', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await enter(app, ids.Sarah);
    await app.family.ensureFamilyLoaded();
    expect(await R().applyPendingPetRenames()).toBe(0);
    expect(nameOf(app, 's-live')).toBe('Luna');
    await enter(app, 'main');
    await app.family.ensureFamilyLoaded();
    expect(await R().applyPendingPetRenames()).toBe(0);
    await flush();
    expect(requests(ids.Billy)).toHaveLength(1);
    expect((await savedFamily(app, ids.Billy)).pets[0].name).toBe('Biscuit'); // Billy's record was never touched from outside
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(nameOf(app, 'b-live')).toBe('Mochi');
  });

  test('the child is not told: no lifecycle notice and no notification is made, and the child\'s rename permission does not matter', async () => {
    const { app, ids } = await boot();
    await H().updateChildSettings(ids.Billy, { canRenamePets: false });
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    const notices: unknown[] = [];
    app.family.subscribeToLifecycle((n) => notices.push(n));
    const notifications = require('expo-notifications');
    notifications.scheduleNotificationAsync.mockClear();
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(nameOf(app, 'b-live')).toBe('Mochi');
    expect(notices).toEqual([]);
    expect(notifications.scheduleNotificationAsync).not.toHaveBeenCalled();
    const code = require('fs').readFileSync(require('path').resolve('src/utils/household-pet-renames.ts'), 'utf8') as string;
    expect(code).not.toMatch(/Toast|Alert\.alert|scheduleNotification|presentNotification/);
  });

  test('applying again changes nothing; the same request applied twice (a restart before the clean-up) is the same result', async () => {
    const { app, ids } = await boot();
    const asked = await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    const request = requests(ids.Billy)[0];
    expect(await app.family.applyParentRename('b-live', 'Mochi', request.requestedAt)).toBe('applied');
    // the clean-up never happened (the app was closed): the request is still there and is applied again
    expect(requests(ids.Billy).map((r) => r.id)).toEqual([asked.requestId]);
    const snapshot = JSON.stringify(app.family.peekFamily());
    expect(await R().applyPendingPetRenames()).toBe(1); // counted as dealt with, and cleared
    expect(JSON.stringify(app.family.peekFamily())).toBe(snapshot); // the pet itself did not change at all
    expect(requests(ids.Billy)).toEqual([]);
    expect(await R().applyPendingPetRenames()).toBe(0);
  });

  test('a pet that is not there any more: the request is cleared and nothing else changes', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'ghost', 'Boo');
    await enter(app, ids.Billy);
    const before = JSON.stringify(await app.family.ensureFamilyLoaded());
    expect(await R().applyPendingPetRenames()).toBe(0);
    expect(requests(ids.Billy)).toEqual([]);
    expect(JSON.stringify(app.family.peekFamily())).toBe(before);
  });

  test('with Family Mode off, or an unreadable household, nothing is applied', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    const bad = await loadApp(undefined, await app.dump());
    const realGet = bad.AsyncStorage.getItem;
    bad.AsyncStorage.getItem = jest.fn(async (key: string) => {
      if (key === HOUSEHOLD) throw new Error('cannot read');
      return realGet(key);
    });
    await bad.profiles.ensureProfilesReady();
    await bad.profiles.switchProfile(ids.Billy);
    await bad.family.ensureFamilyLoaded();
    expect(await (require('@/utils/household-pet-renames') as typeof import('@/utils/household-pet-renames')).applyPendingPetRenames()).toBe(0);
    expect(bad.family.peekFamily()!.pets[0].name).toBe('Biscuit');
  });
});

describe('a newer name always wins', () => {
  test('the child renames AFTER the parent asked: the parent request is dropped without a trace, and the child\'s name stays', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Parent Pick');
    setClock(T0 + 5 * 60 * 1000);
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await app.family.renamePet('b-live', 'Child Pick')).toMatchObject({ ok: true });
    expect(await R().applyPendingPetRenames()).toBe(0);
    expect(nameOf(app, 'b-live')).toBe('Child Pick');
    expect(requests(ids.Billy)).toEqual([]); // cleared
    await flush();
    expect((await savedFamily(app, ids.Billy)).pets[0].name).toBe('Child Pick');
  });

  test('the parent asks AFTER the child last renamed: the parent request is newer, so it is applied', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await app.family.renamePet('b-live', 'Child Pick');
    await enter(app, 'main');
    setClock(T0 + 60 * 1000);
    await H().requestPetRename(ids.Billy, 'b-live', 'Parent Pick');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(nameOf(app, 'b-live')).toBe('Parent Pick');
  });

  test('a pet with no recorded name time (saved before this existed) takes a request; one the child renamed carries the time', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    const loaded = await app.family.ensureFamilyLoaded();
    expect(loaded.pets.every((p) => p.nameSetAt === undefined)).toBe(true);
    await app.family.renamePet('b-retired', 'Child Named');
    expect(app.family.peekFamily()!.pets[1].nameSetAt).toBe(iso(T0));
    expect(app.family.peekFamily()!.pets[0].nameSetAt).toBeUndefined();
  });

  test('the name time is set by every deliberate naming (rename, adoption with a name, first pet) and not by a blank adoption', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Sarah);
    await app.family.ensureFamilyLoaded();
    setClock(T0 + 1000);
    await app.family.adoptNewEgg('panda', 'Bamboo');
    await app.family.adoptNewEgg('rat', '');
    const pets = app.family.peekFamily()!.pets;
    expect(pets[1]).toMatchObject({ name: 'Bamboo', nameSetAt: iso(T0 + 1000) });
    expect(pets[2].name).toBeNull();
    expect(pets[2].nameSetAt).toBeUndefined();
  });

  test('an older request that was replaced never applies: only the newest request for a pet does', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Old');
    setClock(T0 + 1000);
    await H().requestPetRename(ids.Billy, 'b-live', 'New');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(nameOf(app, 'b-live')).toBe('New');
    // a late copy of the older request (for example from a stale save) is superseded by the name now on the pet
    expect(await app.family.applyParentRename('b-live', 'Old', iso(T0))).toBe('superseded');
    expect(nameOf(app, 'b-live')).toBe('New');
  });
});

describe('failures, interruptions and restarts', () => {
  test('a failed save puts the old name back, leaves the request, and the next try applies it', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await flush();
    const realSet = app.AsyncStorage.setItem;
    app.AsyncStorage.setItem = jest.fn(async (key: string, value: string) => {
      if (key === scoped(ids.Billy, 'petFamily')) throw new Error('disk full');
      return realSet(key, value);
    });
    expect(await R().applyPendingPetRenames()).toBe(0);
    expect(nameOf(app, 'b-live')).toBe('Biscuit');
    expect(app.family.peekFamily()!.pets[0].nameSetAt).toBeUndefined();
    expect(requests(ids.Billy)).toHaveLength(1);
    app.AsyncStorage.setItem = realSet;
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(nameOf(app, 'b-live')).toBe('Mochi');
    expect(requests(ids.Billy)).toEqual([]);
  });

  test('a failed household save when asking changes nothing', async () => {
    const { app, ids } = await boot();
    const realSet = app.AsyncStorage.setItem;
    app.AsyncStorage.setItem = jest.fn(async (key: string, value: string) => {
      if (key === HOUSEHOLD) throw new Error('disk full');
      return realSet(key, value);
    });
    expect(await H().requestPetRename(ids.Billy, 'b-live', 'Mochi')).toMatchObject({ ok: false });
    expect(requests(ids.Billy)).toEqual([]);
  });

  test('the profile is switched while it applies: nothing lands in the other profile, and no request is lost without being applied', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    const running = R().applyPendingPetRenames();
    await app.profiles.switchProfile(ids.Sarah);
    await running;
    await flush();
    expect((await savedFamily(app, ids.Sarah)).pets[0].name).toBe('Luna');
    const billyName = (await savedFamily(app, ids.Billy)).pets[0].name;
    const waiting = requests(ids.Billy).length;
    expect(billyName === 'Mochi' || waiting === 1).toBe(true); // applied (and cleared) or still waiting: never lost
    // and entering Billy again finishes it
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await R().applyPendingPetRenames();
    expect(nameOf(app, 'b-live')).toBe('Mochi');
    expect(requests(ids.Billy)).toEqual([]);
  });

  test('a waiting request survives closing the app; applied and cleared, it stays applied after another restart', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await flush();
    const second = await loadApp(undefined, await app.dump());
    await second.profiles.ensureProfilesReady();
    expect((await H().ensureHouseholdLoaded()).children.find((c) => c.id === ids.Billy)!.petRenames).toHaveLength(1);
    await second.profiles.switchProfile(ids.Billy);
    await second.family.ensureFamilyLoaded();
    expect(await R().applyPendingPetRenames()).toBe(1);
    await flush();
    const third = await loadApp(undefined, await second.dump());
    await third.profiles.ensureProfilesReady();
    await third.profiles.switchProfile(ids.Billy);
    const family = await third.family.ensureFamilyLoaded();
    expect(family.pets[0]).toMatchObject({ name: 'Mochi', nameSetAt: iso(T0) });
    expect(((await H().ensureHouseholdLoaded()).children.find((c) => c.id === ids.Billy)!.petRenames ?? []).length).toBe(0);
  });

  test('the household\'s own revision protection is used: a second tab\'s newer household is not overwritten by a request', async () => {
    const { app, ids } = await boot();
    const other = JSON.parse((await app.dump()).get(HOUSEHOLD)!);
    other.revision = (other.revision ?? 0) + 5; // another tab saved a newer copy
    await app.AsyncStorage.setItem(HOUSEHOLD, JSON.stringify(other));
    const result = await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    // either it was rebuilt on the newer copy and saved, or it was refused: never written over the newer revision
    const saved = await savedHousehold(app);
    expect(saved.revision).toBeGreaterThanOrEqual(other.revision);
    if (result.ok) expect(saved.children.find((c: { id: string }) => c.id === ids.Billy).petRenames).toHaveLength(1);
  });
});

describe('saved data from before this existed', () => {
  test('a household with no requests loads unchanged, and a request without the new fields is simply absent', async () => {
    const { app, ids } = await boot();
    const reopened = await loadApp(undefined, await app.dump());
    await reopened.profiles.ensureProfilesReady();
    const household = await H().ensureHouseholdLoaded();
    expect(household.children.every((c) => c.petRenames === undefined)).toBe(true);
    expect(household.children.map((c) => c.nickname)).toEqual(['Billy', 'Sarah']);
    expect(ids.Billy).toBeTruthy();
  });

  test('bad requests are dropped (and the file is copied aside); good ones are kept; one per pet, the newest', async () => {
    const { app, ids } = await boot();
    const raw = JSON.parse((await app.dump()).get(HOUSEHOLD)!);
    raw.children[0].petRenames = [
      { id: 'r1', petId: 'b-live', name: 'Older', requestedAt: iso(T0) },
      { id: 'r2', petId: 'b-live', name: 'Newer', requestedAt: iso(T0 + 1000) },
      { id: 'r3', petId: 'b-dead', name: 'shit', requestedAt: iso(T0) }, // fails the word check
      { id: 'r4', petId: 'b-retired', name: 12, requestedAt: iso(T0) }, // not a name
      { petId: 'x', name: 'No Id', requestedAt: iso(T0) }, // no id
      { id: 'r5', petId: 'b-retired', name: null, requestedAt: iso(T0) },
      'garbage',
    ];
    const reopened = await loadApp({ [HOUSEHOLD]: JSON.stringify(raw), ...Object.fromEntries([...(await app.dump())].filter(([k]) => k !== HOUSEHOLD)) });
    await reopened.profiles.ensureProfilesReady();
    const household = await H().ensureHouseholdLoaded();
    expect(household.children.find((c) => c.id === ids.Billy)!.petRenames!.map((r) => [r.id, r.petId, r.name])).toEqual([['r2', 'b-live', 'Newer'], ['r5', 'b-retired', null]]);
    expect(H().getHouseholdIntegrity().unreadableEntries).toBeGreaterThan(0);
  });

  test('a request is never invented for a pet, and a child with none has no field', async () => {
    const { app } = await boot();
    expect('petRenames' in (await savedHousehold(app)).children[0]).toBe(false);
  });
});

describe('Parent Mode: the child\'s pets, a rename, a pending status and Cancel', () => {
  const ParentHome = () => (require('@/components/parent-home') as typeof import('@/components/parent-home')).ParentHome;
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
  const openBilly = async (app: App) => {
    await enter(app, 'main');
    await app.gate.unlockParentArea(TEST_PIN);
    const Home = ParentHome();
    await RNTL.render(<Home />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phOpenChild', { name: 'Billy' }) }));
    await settle();
  };

  test('each pet shows "Name (Animal)" and a Rename button; living, retired and deceased pets all have one', async () => {
    const { app } = await boot();
    await openBilly(app);
    expect(words()).toContain('Biscuit (Duck)');
    expect(words()).toContain('Sunny (Kitty)');
    expect(words()).toContain('Shadow (Kitty)');
    for (const label of ['Biscuit', 'Sunny', 'Shadow']) expect(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: label }) })).toBeTruthy();
  });

  test('Rename opens the name dialog with the rules, a refused name cannot be sent, a good one becomes a pending request that says who it is waiting for, with a Cancel', async () => {
    const { app, ids } = await boot();
    await openBilly(app);
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: 'Biscuit' }) }));
    expect(RNTL.screen.getByText(en('phRenameTitle', { name: 'Biscuit' }))).toBeTruthy();
    expect(RNTL.screen.getByText(en('phRenameHelp', { child: 'Billy', example: 'Duck 1' }))).toBeTruthy();
    const input = () => RNTL.screen.getByTestId('parent-rename-input');
    await RNTL.fireEvent.changeText(input(), 'shit');
    expect(RNTL.screen.getByText(en('petNameWord'))).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
    await settle();
    expect(requests(ids.Billy)).toEqual([]);
    await RNTL.fireEvent.changeText(input(), 'Mochi');
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
    await settle();
    expect(requests(ids.Billy)).toHaveLength(1);
    expect(RNTL.screen.queryByTestId('parent-rename-input')).toBeNull(); // the dialog closed
    expect(words()).toContain(en('phRenamePending', { child: 'Billy', name: 'Mochi' }));
    expect(RNTL.screen.getByRole('button', { name: en('phRenameCancelA11y', { name: 'Biscuit' }) })).toBeTruthy();
    expect(words()).toContain('Biscuit (Duck)'); // the saved name is still shown: it changes when the child's profile applies it
  });

  test('Cancel removes the pending status and the request; Rename again replaces it (the dialog starts with the pending name)', async () => {
    const { app, ids } = await boot();
    await openBilly(app);
    const send = async (name: string) => {
      await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: 'Biscuit' }) }));
      await RNTL.fireEvent.changeText(RNTL.screen.getByTestId('parent-rename-input'), name);
      await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
      await settle();
    };
    await send('First');
    const firstId = requests(ids.Billy)[0].id;
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: 'Biscuit' }) }));
    expect(RNTL.screen.getByTestId('parent-rename-input').props.value).toBe('First');
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('cancel')));
    await send('Second');
    expect(requests(ids.Billy).map((r) => r.name)).toEqual(['Second']);
    expect(requests(ids.Billy)[0].id).not.toBe(firstId);
    expect(words()).toContain(en('phRenamePending', { child: 'Billy', name: 'Second' }));
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameCancelA11y', { name: 'Biscuit' }) }));
    await settle();
    expect(requests(ids.Billy)).toEqual([]);
    expect(RNTL.screen.queryByTestId('pending-rename-b-live')).toBeNull();
  });

  test('a blank name says the usual name will come back; with the area locked the request is refused with the PIN message', async () => {
    const { app, ids } = await boot();
    await openBilly(app);
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: 'Sunny' }) }));
    await RNTL.fireEvent.changeText(RNTL.screen.getByTestId('parent-rename-input'), '');
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
    await settle();
    expect(words()).toContain(en('phRenamePendingBlank', { child: 'Billy' }));
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: 'Shadow' }) }));
    await RNTL.fireEvent.changeText(RNTL.screen.getByTestId('parent-rename-input'), 'Shade');
    app.gate.lockParentArea(); // the session ends while the dialog is open
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
    await settle();
    expect(requests(ids.Billy).map((r) => r.petId)).toEqual(['b-retired']);
  });

  test('when the child\'s profile has applied it the parent sees the new name and no pending note, with no "superseded" message in any case', async () => {
    const { app, ids } = await boot();
    await openBilly(app);
    await RNTL.fireEvent.press(RNTL.screen.getByRole('button', { name: en('phRenameA11y', { name: 'Biscuit' }) }));
    await RNTL.fireEvent.changeText(RNTL.screen.getByTestId('parent-rename-input'), 'Mochi');
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
    await settle();
    await RNTL.act(async () => {
      await enter(app, ids.Billy);
      await app.family.ensureFamilyLoaded();
      await R().applyPendingPetRenames();
      await flush();
      await enter(app, 'main');
    });
    await settle();
    expect(words()).toContain('Mochi (Duck)');
    expect(words()).not.toContain(en('phRenamePending', { child: 'Billy', name: 'Mochi' }));
    expect(words()).not.toMatch(/superseded|replaced|newer name/i);
  });

  test('English and Spanish texts exist for the dialog, the pending status and Cancel', () => {
    for (const key of ['phRename', 'phRenameA11y', 'phRenameTitle', 'phRenameHelp', 'phRenamePending', 'phRenamePendingBlank', 'phRenameCancel', 'phRenameCancelA11y', 'phRenameFail', 'phReadOnly']) {
      expect([key, es(key) !== en(key)]).toEqual([key, true]);
    }
    expect(es('phRenamePending', { child: 'Billy', name: 'Mochi' })).toBe('Esperando a que Billy abra la app: el nombre nuevo será "Mochi".');
    expect(en('phRenamePending', { child: 'Billy', name: 'Mochi' })).toBe('Waiting for Billy to open the app: the new name will be "Mochi".');
  });
});

describe('the child sees nothing', () => {
  test('the child\'s Album and screens have no pending-rename notice, and the applied name just appears', async () => {
    const { app, ids } = await boot();
    await H().requestPetRename(ids.Billy, 'b-live', 'Mochi');
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await R().applyPendingPetRenames();
    const { PetAlbumDetailScreen } = require('@/components/pet-album-screen') as typeof import('@/components/pet-album-screen');
    await RNTL.render(<PetAlbumDetailScreen petId="b-live" />);
    await settle();
    expect(RNTL.screen.getAllByText('Mochi').length).toBeGreaterThan(0);
    for (const word of ['parent', 'Waiting for', 'renamed by']) expect(RNTL.screen.queryByText(new RegExp(word, 'i'))).toBeNull();
  });
});
