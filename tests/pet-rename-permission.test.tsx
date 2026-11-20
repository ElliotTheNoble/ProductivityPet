import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { T0, TEST_PIN, configurePin, flush, freezeClock, loadApp, pet, unfreezeClock, type App } from './helpers';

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
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/parent', useLocalSearchParams: () => ({}), Link: 'Link' }));

// Phase 11c-1: "Child can rename their pets" (a parent's setting per child, ON by default). It is enforced in renamePet itself and in the Pet Album, it never limits
// naming at adoption or the first pet, a parent (and the main profile) always may, and anything that cannot be read fails closed.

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
const POLICY = () => require('@/utils/pet-rename-policy') as typeof import('@/utils/pet-rename-policy');
const OVERVIEW = () => require('@/utils/child-overview') as typeof import('@/utils/child-overview');
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => i18n().translate('es', key as never, params as never);
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 30; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });
const familyJson = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const childSettings = (id: string) => H().peekHousehold()!.children.find((c) => c.id === id)!.settings;
const savedHousehold = async (app: App) => JSON.parse((await app.dump()).get(HOUSEHOLD)!);
const savedFamily = async (app: App, id: string) => JSON.parse((await app.dump()).get(scoped(id, 'petFamily'))!);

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
  // Billy: a living pet, a retired pet and a deceased pet; Sarah: one living pet.
  await app.AsyncStorage.setItem(
    scoped(ids.Billy, 'petFamily'),
    familyJson([
      pet({ id: 'b-live', name: 'Biscuit' }),
      pet({ id: 'b-retired', name: 'Sunny', retired: { since: new Date(T0 - 86400000).toISOString() } }),
      pet({ id: 'b-dead', name: 'Shadow', lifecycle: { state: 'deceased', diedAt: new Date(T0 - 3600000).toISOString(), exhausted: false, lastEvaluatedAt: new Date(T0).toISOString() } }),
    ])
  );
  await app.AsyncStorage.setItem(scoped(ids.Sarah, 'petFamily'), familyJson([pet({ id: 's-live', name: 'Luna' })]));
  if (options.unlocked === false) app.gate.lockParentArea();
  return { app, ids };
}
const turnOff = async (childId: string) => expect(await H().updateChildSettings(childId, { canRenamePets: false })).toMatchObject({ ok: true });
const nameOf = (app: App, id: string) => app.family.peekFamily()!.pets.find((p) => p.id === id)!.name;

describe('the setting', () => {
  test('it is on by default: a child with no such setting may rename, and the saved household has no new field', async () => {
    const { app, ids } = await boot();
    expect(childSettings(ids.Billy).canRenamePets).toBeUndefined();
    expect('canRenamePets' in (await savedHousehold(app)).children[0].settings).toBe(false);
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await POLICY().ensureRenameAccess()).toBe('allowed');
    expect(await app.family.renamePet('b-live', 'Mochi')).toEqual({ ok: true, name: 'Mochi' });
  });

  test('turning it off needs a verified Parent PIN session; with the parent area locked nothing changes', async () => {
    const { app, ids } = await boot({ unlocked: false });
    expect(await H().updateChildSettings(ids.Billy, { canRenamePets: false })).toMatchObject({ ok: false, reason: 'locked' });
    expect(childSettings(ids.Billy).canRenamePets).toBeUndefined();
    expect('canRenamePets' in (await savedHousehold(app)).children[0].settings).toBe(false);
    await app.gate.unlockParentArea(TEST_PIN);
    await turnOff(ids.Billy);
    expect(childSettings(ids.Billy).canRenamePets).toBe(false);
    expect((await savedHousehold(app)).children[0].settings.canRenamePets).toBe(false);
  });

  test('turning it back on removes the field (on is the default, so it is never saved), and it needs the PIN session too', async () => {
    const { app, ids } = await boot();
    await turnOff(ids.Billy);
    app.gate.lockParentArea();
    expect(await H().updateChildSettings(ids.Billy, { canRenamePets: true })).toMatchObject({ ok: false });
    expect(childSettings(ids.Billy).canRenamePets).toBe(false);
    await app.gate.unlockParentArea(TEST_PIN);
    expect(await H().updateChildSettings(ids.Billy, { canRenamePets: true })).toMatchObject({ ok: true });
    expect('canRenamePets' in childSettings(ids.Billy)).toBe(false);
    expect('canRenamePets' in (await savedHousehold(app)).children[0].settings).toBe(false);
  });

  test('the other settings are untouched by it, and an older household record loads exactly as before', async () => {
    const { app, ids } = await boot();
    await H().updateChildSettings(ids.Billy, { petSafety: 'classic', requireApproval: false });
    const before = JSON.parse(JSON.stringify(childSettings(ids.Billy)));
    await turnOff(ids.Billy);
    expect({ ...childSettings(ids.Billy), canRenamePets: undefined }).toEqual({ ...before, canRenamePets: undefined });
    await H().updateChildSettings(ids.Billy, { canRenamePets: true });
    expect(childSettings(ids.Billy)).toEqual(before);

    // a household saved before the setting existed (no field anywhere) loads unchanged and every child may rename
    const raw = JSON.parse((await app.dump()).get(HOUSEHOLD)!);
    const reopened = await loadApp(undefined, await app.dump());
    await reopened.profiles.ensureProfilesReady();
    const loaded = await (require('@/utils/household') as typeof import('@/utils/household')).ensureHouseholdLoaded();
    expect(loaded.children.map((c) => c.settings.canRenamePets)).toEqual([undefined, undefined]);
    expect(loaded.children.map((c) => c.nickname)).toEqual(raw.children.map((c: { nickname: string }) => c.nickname));
  });
});

describe('enforced in renamePet', () => {
  test('with it off, a child renames nothing: living, retired and deceased pets keep their names, and nothing is written', async () => {
    const { app, ids } = await boot();
    await turnOff(ids.Billy);
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await flush();
    const before = JSON.stringify(await savedFamily(app, ids.Billy));
    for (const id of ['b-live', 'b-retired', 'b-dead']) expect(await app.family.renamePet(id, 'Mochi')).toEqual({ ok: false, reason: 'not-allowed' });
    expect(['b-live', 'b-retired', 'b-dead'].map((id) => nameOf(app, id))).toEqual(['Biscuit', 'Sunny', 'Shadow']);
    await flush();
    expect(JSON.stringify(await savedFamily(app, ids.Billy))).toBe(before);
  });

  test('with it ON the same child renames living, retired and deceased pets, keeping everything else', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    const loaded = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    for (const id of ['b-live', 'b-retired', 'b-dead']) expect(await app.family.renamePet(id, `New ${id.slice(2)}`)).toMatchObject({ ok: true });
    const after = app.family.peekFamily()!;
    // only the name and the time it was set change; the rest of each record is exactly as it was
    for (const was of loaded.pets) expect({ ...after.pets.find((p) => p.id === was.id), name: was.name, nameSetAt: was.nameSetAt }).toEqual(was);
    expect(after.wallet).toEqual(loaded.wallet);
  });

  test('the rule follows the parent live: off, then on again, in the same session', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await app.family.renamePet('b-live', 'One')).toMatchObject({ ok: true });
    await turnOff(ids.Billy); // the parent (in another session) turns it off
    expect(await app.family.renamePet('b-live', 'Two')).toEqual({ ok: false, reason: 'not-allowed' });
    expect(await H().updateChildSettings(ids.Billy, { canRenamePets: true })).toMatchObject({ ok: true });
    expect(await app.family.renamePet('b-live', 'Three')).toMatchObject({ ok: true });
  });

  test('profile switching: off for Billy does not touch Sarah or the main profile, and each profile only ever changes its own pets', async () => {
    const { app, ids } = await boot();
    await turnOff(ids.Billy);
    await enter(app, ids.Sarah);
    await app.family.ensureFamilyLoaded();
    expect(await app.family.renamePet('s-live', 'Star')).toMatchObject({ ok: true });
    await flush();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    expect(await app.family.renamePet('b-live', 'Star')).toEqual({ ok: false, reason: 'not-allowed' });
    await enter(app, 'main');
    await app.family.ensureFamilyLoaded();
    const mainPet = app.family.peekFamily()!.pets[0];
    expect(await app.family.renamePet(mainPet.id, 'Parent Pet')).toMatchObject({ ok: true }); // the main profile always may
    await flush();
    expect((await savedFamily(app, ids.Sarah)).pets[0].name).toBe('Star');
    expect((await savedFamily(app, ids.Billy)).pets[0].name).toBe('Biscuit');
  });

  test('a rename that is waiting while the profile is switched writes nothing into the other profile', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    const pending = app.family.renamePet('b-live', 'Late');
    await app.profiles.switchProfile(ids.Sarah);
    await pending;
    await flush();
    expect((await savedFamily(app, ids.Sarah)).pets[0].name).toBe('Luna');
  });

  test('naming at adoption and the first pet are NOT limited by it (they are not renames)', async () => {
    const { app, ids } = await boot();
    await turnOff(ids.Billy);
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    // adoption: Billy has one living pet, so there is room
    expect(await app.family.adoptNewEgg('duck', 'Quack')).toMatchObject({ ok: true });
    expect(app.family.peekFamily()!.pets.find((p) => p.name === 'Quack')).toBeTruthy();
    // the first pet of a new profile: Sarah's family is still one starter egg with the choice pending, and renaming is off for her too
    await turnOff(ids.Sarah);
    const egg = pet({ id: 'egg', name: null, growthUnits: 0, p: { hatchedAt: '' } });
    await app.AsyncStorage.setItem(scoped(ids.Sarah, 'petFamily'), JSON.stringify({ version: 1, selectedPetId: 'egg', pets: [egg], wallet: { pawTokens: 0 }, starterChoicePending: true }));
    await enter(app, ids.Sarah);
    const sarah = await app.family.ensureFamilyLoaded();
    expect(app.family.isStarterChoiceOpen(sarah)).toBe(true);
    expect(await app.family.chooseStarterPet('panda', 'Bamboo')).toEqual({ ok: true });
    expect(app.family.peekFamily()!.pets[0]).toMatchObject({ id: 'egg', name: 'Bamboo', species: 'panda' });
    // ...but once it exists, renaming it is a rename, and is refused
    expect(await app.family.renamePet('egg', 'Other')).toEqual({ ok: false, reason: 'not-allowed' });
  });

  test('the main profile, and Family Mode off, are never limited', async () => {
    const { app } = await boot();
    await enter(app, 'main');
    await app.family.ensureFamilyLoaded();
    expect(POLICY().renameAccessNow('main')).toBe('allowed');
    expect(await POLICY().ensureRenameAccess('main')).toBe('allowed');
    delete process.env.EXPO_PUBLIC_FAMILY_MODE;
    const off = await loadApp();
    const offPolicy = require('@/utils/pet-rename-policy') as typeof import('@/utils/pet-rename-policy');
    await off.family.ensureFamilyLoaded();
    expect(offPolicy.renameAccessNow()).toBe('allowed');
    const only = off.family.peekFamily()!.pets[0];
    expect(await off.family.renamePet(only.id, 'Mochi')).toMatchObject({ ok: true });
  });
});

describe('what cannot be checked fails closed', () => {
  test('a child the household does not list, an unreadable household and two children with one id are all "unknown": no rename', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    // not listed: the household loses the child
    expect(POLICY().renameAccessNow('someone-else')).toBe('unknown');
    expect(POLICY().renameAccessNow(ids.Billy)).toBe('allowed');
    // two records with the same id
    const raw = JSON.parse((await app.dump()).get(HOUSEHOLD)!);
    raw.children = [raw.children[0], { ...raw.children[0] }, raw.children[1]];
    const dup = await loadApp(undefined, await app.dump());
    await dup.AsyncStorage.setItem(HOUSEHOLD, JSON.stringify(raw));
    await dup.profiles.ensureProfilesReady();
    await dup.profiles.switchProfile(ids.Billy);
    await dup.family.ensureFamilyLoaded();
    expect(await (require('@/utils/pet-rename-policy') as typeof import('@/utils/pet-rename-policy')).ensureRenameAccess(ids.Billy)).toBe('unknown');
    expect(await dup.family.renamePet('b-live', 'Mochi')).toEqual({ ok: false, reason: 'not-allowed' });
  });

  test('a household that cannot be read leaves a child unable to rename, and nothing is changed', async () => {
    const { app, ids } = await boot();
    const dump = await app.dump();
    const bad = await loadApp(undefined, dump);
    const realGet = bad.AsyncStorage.getItem;
    bad.AsyncStorage.getItem = jest.fn(async (key: string) => {
      if (key === HOUSEHOLD) throw new Error('cannot read');
      return realGet(key);
    });
    await bad.profiles.ensureProfilesReady();
    await bad.profiles.switchProfile(ids.Billy);
    await bad.family.ensureFamilyLoaded();
    expect(await bad.family.renamePet('b-live', 'Mochi')).toEqual({ ok: false, reason: 'not-allowed' });
    expect(nameOf(bad, 'b-live')).toBe('Biscuit');
  });

  test('nobody open (the picker is showing): no profile may rename', async () => {
    const { app, ids } = await boot();
    await enter(app, ids.Billy);
    await app.family.ensureFamilyLoaded();
    await app.profiles.releaseActiveProfile();
    expect(POLICY().renameAccessNow()).toBe('unknown');
  });
});

describe('the Pet Album as the child sees it', () => {
  const albumFor = async (app: App, ids: Record<string, string>, who: string, petId: string) => {
    await enter(app, who);
    await app.family.ensureFamilyLoaded();
    const { PetAlbumDetailScreen } = require('@/components/pet-album-screen') as typeof import('@/components/pet-album-screen');
    await RNTL.render(<PetAlbumDetailScreen petId={petId} />);
    await settle();
  };
  const renameButton = () => RNTL.screen.getByText(en('renamePetButton'));
  const isDisabled = () => RNTL.screen.getByLabelText(/^Rename /).props.accessibilityState?.disabled === true;

  test('allowed: the Rename Pet button is enabled, there is no note, and the dialog opens', async () => {
    const { app, ids } = await boot();
    await albumFor(app, ids, ids.Billy, 'b-live');
    expect(isDisabled()).toBe(false);
    expect(RNTL.screen.queryByTestId('rename-pet-note')).toBeNull();
    await RNTL.fireEvent.press(renameButton());
    expect(RNTL.screen.getByTestId('rename-pet-input')).toBeTruthy();
  });

  test.each(['b-live', 'b-retired', 'b-dead'])('off (%s): the button stays visible but disabled, with the reason beside it, and pressing it opens nothing', async (petId) => {
    const { app, ids } = await boot();
    await turnOff(ids.Billy);
    await albumFor(app, ids, ids.Billy, petId);
    expect(renameButton()).toBeTruthy();
    expect(isDisabled()).toBe(true);
    expect(RNTL.screen.getByTestId('rename-pet-note').props.children).toBe(en('renamePetOff'));
    await RNTL.fireEvent.press(renameButton());
    expect(RNTL.screen.queryByTestId('rename-pet-input')).toBeNull();
  });

  test('the page follows the parent live: it becomes disabled when the parent turns it off and enabled again when they turn it on', async () => {
    const { app, ids } = await boot();
    await albumFor(app, ids, ids.Billy, 'b-live');
    expect(isDisabled()).toBe(false);
    await RNTL.act(async () => {
      await turnOff(ids.Billy);
    });
    await settle();
    expect(isDisabled()).toBe(true);
    expect(RNTL.screen.getByTestId('rename-pet-note')).toBeTruthy();
    await RNTL.act(async () => {
      await H().updateChildSettings(ids.Billy, { canRenamePets: true });
    });
    await settle();
    expect(isDisabled()).toBe(false);
    expect(RNTL.screen.queryByTestId('rename-pet-note')).toBeNull();
  });

  test('the main profile is never disabled, and the explanation exists in English and Spanish', async () => {
    const { app, ids } = await boot();
    await turnOff(ids.Billy);
    await enter(app, 'main');
    await app.family.ensureFamilyLoaded();
    const mainPet = app.family.peekFamily()!.pets[0];
    const { PetAlbumDetailScreen } = require('@/components/pet-album-screen') as typeof import('@/components/pet-album-screen');
    await RNTL.render(<PetAlbumDetailScreen petId={mainPet.id} />);
    await settle();
    expect(isDisabled()).toBe(false);
    for (const key of ['renamePetOff', 'renamePetUnknown', 'childCanRename']) {
      expect([key, es(key) !== en(key)]).toEqual([key, true]);
    }
    expect(en('childCanRename')).toBe('Child can rename their pets');
  });
});

describe('the Parent Dashboard', () => {
  const Dashboard = () => (require('@/components/parent-dashboard') as typeof import('@/components/parent-dashboard')).ParentDashboard;
  const toggle = () => RNTL.screen.getByRole('switch', { name: en('childCanRename') });

  test('Child settings has the "Child can rename their pets" switch, On by default; turning it Off saves it for that child only, and back On removes it', async () => {
    const { app, ids } = await boot();
    await app.gate.unlockParentArea(TEST_PIN);
    await H().selectChild(ids.Billy);
    const D = Dashboard();
    await RNTL.render(<D />);
    await settle();
    expect(toggle().props.accessibilityState.checked).toBe(true);
    await RNTL.fireEvent.press(toggle());
    await settle();
    expect(childSettings(ids.Billy).canRenamePets).toBe(false);
    expect(childSettings(ids.Sarah).canRenamePets).toBeUndefined();
    expect(toggle().props.accessibilityState.checked).toBe(false);
    await RNTL.fireEvent.press(toggle());
    await settle();
    expect('canRenamePets' in childSettings(ids.Billy)).toBe(false);
    expect(toggle().props.accessibilityState.checked).toBe(true);
  });

  test('with the parent area locked the switch cannot change the setting', async () => {
    const { app, ids } = await boot();
    await app.gate.unlockParentArea(TEST_PIN);
    await H().selectChild(ids.Billy);
    const D = Dashboard();
    await RNTL.render(<D />);
    await settle();
    app.gate.lockParentArea(); // the session ends while the screen is still open
    await RNTL.fireEvent.press(toggle());
    await settle();
    expect(childSettings(ids.Billy).canRenamePets).toBeUndefined();
  });
});

describe("each child's pets in the Parent Dashboard: name and animal", () => {
  test('a named pet is "Name (Animal)", an unnamed pet keeps its generated label, in English and Spanish, for living, retired and deceased pets', async () => {
    const { app, ids } = await boot();
    await app.AsyncStorage.setItem(
      scoped(ids.Sarah, 'petFamily'),
      familyJson([
        pet({ id: 's1', name: 'Mochi', species: 'duck' } as never),
        pet({ id: 's2', name: null, species: 'panda' } as never),
        pet({ id: 's3', name: 'Sunny', retired: { since: new Date(T0 - 86400000).toISOString() } }),
        pet({ id: 's4', name: 'Shadow', species: 'rat', lifecycle: { state: 'deceased', diedAt: new Date(T0 - 3600000).toISOString(), exhausted: false, lastEvaluatedAt: new Date(T0).toISOString() } } as never),
      ])
    );
    const overview = await OVERVIEW().readChildOverview(ids.Sarah);
    if (overview.status !== 'ok') throw new Error(overview.status);
    const byId = Object.fromEntries(overview.pets.map((p) => [p.id, p]));
    expect(byId.s1).toMatchObject({ name: 'Mochi', species: 'duck', state: expect.any(String) });
    expect(byId.s3).toMatchObject({ name: 'Sunny', species: 'cat', state: 'pawadise' });
    expect(byId.s4).toMatchObject({ name: 'Shadow', species: 'rat', state: 'deceased' });
    expect(OVERVIEW().overviewPetTitle(byId.s1)).toBe('Mochi (Duck)');
    expect(OVERVIEW().overviewPetTitle(byId.s3)).toBe('Sunny (Kitty)');
    expect(OVERVIEW().overviewPetTitle(byId.s4)).toBe('Shadow (Rat)');
    expect(OVERVIEW().overviewPetTitle(byId.s2)).toBe('Panda 1'); // already names the animal
    i18n().setCurrentLanguage('es');
    expect(OVERVIEW().overviewPetTitle(byId.s1)).toBe('Mochi (Pato)');
    expect(OVERVIEW().overviewPetTitle(byId.s3)).toBe('Sunny (Gatito)');
    expect(OVERVIEW().overviewPetTitle(byId.s2)).toBe('Panda 1');
    i18n().setCurrentLanguage('en');
  });

  test('reading it writes nothing and an old record with no species is a kitty', async () => {
    const { app, ids } = await boot();
    await flush();
    const before = JSON.stringify([...(await app.dump())]);
    const overview = await OVERVIEW().readChildOverview(ids.Billy);
    if (overview.status !== 'ok') throw new Error(overview.status);
    expect(overview.pets.every((p) => p.species === 'cat')).toBe(true);
    await flush();
    expect(JSON.stringify([...(await app.dump())])).toBe(before);
  });
});
