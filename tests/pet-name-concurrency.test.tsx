import * as ReactNative from 'react-native';
import * as ReactTop from 'react';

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
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
}));

// Operations that change a pet's name can overlap (a child's rename, a parent's rename being applied, the first-pet choice), and their saves can fail or finish in
// any order. These tests hold the saves of the pet record at the storage boundary and release them in chosen orders, to show that:
//  - a failed save only undoes its OWN change, and only while the pet still holds exactly what that operation wrote (name AND name time): a newer, successful name is never erased;
//  - saves of the whole record are made in the order they were asked for, each from the state at that moment, so the last save always holds the newest name;
//  - a request cancelled or replaced while the child is working through its list is not applied (the household is read again right before each one), and only a request still
//    there under its exact id is ever applied or cleared;
//  - the newer name wins whichever operation came first;
//  - nothing else on the pet record, and nothing in the wallet, is touched.

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const P = '@ProductivityPet:';
const FAMILY_KEY = `${P}petFamily`;
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const R = () => require('@/utils/household-pet-renames') as typeof import('@/utils/household-pet-renames');
const familyJson = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });
const requests = (id: string) => H().peekHousehold()!.children.find((c) => c.id === id)!.petRenames ?? [];
const memPet = (app: App, id: string) => app.family.peekFamily()!.pets.find((p) => p.id === id)!;
const diskPet = async (app: App, key: string, id: string) => (JSON.parse((await app.dump()).get(key)!).pets as { id: string; name: string | null; nameSetAt?: string }[]).find((p) => p.id === id)!;
const spin = async (n = 40) => {
  for (let i = 0; i < n; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
};
// Everything on a pet record except its name, the time of its name and its animal.
const rest = (p: object) => {
  const { name: _n, nameSetAt: _t, species: _s, ...others } = p as Record<string, unknown>;
  return JSON.parse(JSON.stringify(others));
};

async function boot() {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
  const app: App = await loadApp();
  await app.profiles.ensureProfilesReady();
  await configurePin(app, { unlocked: true });
  const added = await H().addChild('Billy');
  const id = (added as { id?: string }).id!;
  await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
  const key = scoped(id, 'petFamily');
  await app.AsyncStorage.setItem(
    key,
    familyJson([
      pet({ id: 'b-live', name: 'Biscuit', species: 'duck', equipped: { hat: 'hat-1', bow: null }, growthUnits: 40000 } as never),
      pet({ id: 'b-retired', name: 'Sunny', retired: { since: iso(T0 - HOUR) } }),
    ])
  );
  await enter(app, id);
  await app.family.ensureFamilyLoaded();
  await flush();
  return { app, id, key };
}

// Holds every save of the pet family record until the test lets it go (true = it reaches storage, false = it fails).
function gateWrites(app: App, key: string) {
  const real = app.AsyncStorage.setItem;
  const held: { value: string; release: (ok: boolean) => void }[] = [];
  app.AsyncStorage.setItem = jest.fn((k: string, value: string) => {
    if (k !== key) return real(k, value);
    return new Promise<void>((resolve, reject) => {
      held.push({ value, release: (ok) => (ok ? real(k, value).then(resolve, reject) : reject(new Error('disk full'))) });
    });
  });
  return { held, restore: () => { app.AsyncStorage.setItem = real; } };
}
// Lets every held save through, in the order they were asked for, until nothing is left waiting.
async function releaseAll(gate: ReturnType<typeof gateWrites>, outcomes: boolean[] = []) {
  let i = 0;
  for (let round = 0; round < 12; round += 1) {
    while (i < gate.held.length) {
      gate.held[i].release(outcomes[i] ?? true);
      i += 1;
      await spin(10);
    }
    await spin(10);
  }
}

describe('a failed save never erases a newer successful name', () => {
  test('a parent rename whose save fails, while the child renames the same pet: the child\'s name stays in memory and on disk, also after a later save', async () => {
    const { app, id, key } = await boot();
    await H().requestPetRename(id, 'b-live', 'Parent');
    const before = JSON.parse(JSON.stringify(app.family.peekFamily()));
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames(); // 'Parent' is in memory, its save is waiting
    await spin();
    expect(memPet(app, 'b-live').name).toBe('Parent');
    setClock(T0 + 1000);
    const childRename = app.family.renamePet('b-live', 'Child'); // the child renames meanwhile
    await spin();
    expect(memPet(app, 'b-live').name).toBe('Child');
    await releaseAll(gate, [false, true]); // the parent rename's save fails, the child's (queued behind it) succeeds
    gate.restore();
    expect(await childRename).toEqual({ ok: true, name: 'Child' });
    expect(await applying).toBe(0); // nothing counted as applied
    await flush();
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'Child', nameSetAt: iso(T0 + 1000) });
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Child' });
    app.family.addToWallet(1); // any later save writes the whole record again
    await flush();
    expect(memPet(app, 'b-live').name).toBe('Child');
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Child', nameSetAt: iso(T0 + 1000) });
    // the request is still waiting, and now (the child's name being newer) it is dropped without a trace
    expect(requests(id)).toHaveLength(1);
    expect(await R().applyPendingPetRenames()).toBe(0);
    expect(requests(id)).toEqual([]);
    expect(memPet(app, 'b-live').name).toBe('Child');
    // nothing else changed: the rest of the pets, the wallet (except the one coin added on purpose)
    expect(rest(memPet(app, 'b-live'))).toEqual(rest(before.pets[0]));
    expect(rest(memPet(app, 'b-retired'))).toEqual(rest(before.pets[1]));
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(before.wallet.pawTokens + 1);
  });

  test('a rename that fails (renamePet) while a parent\'s rename is applied on top of it: the parent\'s newer name stays', async () => {
    const { app, id, key } = await boot();
    const gate = gateWrites(app, key);
    const mine = app.family.renamePet('b-live', 'Mine'); // the child's own rename: in memory, its save is waiting
    await spin();
    expect(memPet(app, 'b-live').name).toBe('Mine');
    setClock(T0 + 1000);
    await H().requestPetRename(id, 'b-live', 'Parent'); // asked after the child's rename, so it is newer
    const applying = R().applyPendingPetRenames();
    await spin();
    expect(memPet(app, 'b-live').name).toBe('Parent');
    await releaseAll(gate, [false, true]); // the child's save fails, the parent's (queued behind it) succeeds
    gate.restore();
    expect(await mine).toEqual({ ok: false, reason: 'storage' });
    expect(await applying).toBe(1);
    await flush();
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'Parent', nameSetAt: iso(T0 + 1000) });
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Parent' });
    app.family.addToWallet(1);
    await flush();
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Parent' });
    expect(requests(id)).toEqual([]);
  });

  test('a rename that fails on its own is still undone: the old name and time come back, and nothing else moves', async () => {
    const { app, key } = await boot();
    const before = JSON.parse(JSON.stringify(memPet(app, 'b-live')));
    const gate = gateWrites(app, key);
    const mine = app.family.renamePet('b-live', 'Mine');
    await spin();
    app.family.addToWallet(2); // an unrelated change while it waits
    await releaseAll(gate, [false, true]);
    gate.restore();
    expect(await mine).toEqual({ ok: false, reason: 'storage' });
    expect(memPet(app, 'b-live').name).toBe('Biscuit');
    expect(memPet(app, 'b-live').nameSetAt).toBeUndefined();
    expect(rest(memPet(app, 'b-live'))).toEqual(rest(before));
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(122); // the unrelated change stays
    // The unrelated change was saved from a snapshot taken while the rename was still in memory, so storage can hold that snapshot until the next save: the next save is
    // made from the undone state and puts storage right again (it never goes the other way: a snapshot is always written in the order it was asked for).
    app.family.addToWallet(1);
    await flush();
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Biscuit' });
  });

  test('a failed parent rename on its own is still undone, and the request stays to be tried again', async () => {
    const { app, id, key } = await boot();
    await H().requestPetRename(id, 'b-live', 'Parent');
    const before = JSON.parse(JSON.stringify(memPet(app, 'b-live')));
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames();
    await spin();
    await releaseAll(gate, [false]);
    gate.restore();
    expect(await applying).toBe(0);
    expect(memPet(app, 'b-live')).toEqual(expect.objectContaining({ name: 'Biscuit' }));
    expect(memPet(app, 'b-live').nameSetAt).toBeUndefined();
    expect(rest(memPet(app, 'b-live'))).toEqual(rest(before));
    expect(requests(id)).toHaveLength(1);
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(memPet(app, 'b-live').name).toBe('Parent');
  });

  test('the first-pet choice whose save fails, while the starter is renamed: the newer name stays, nothing else is touched, the animal chosen stays with it', async () => {
    delete process.env.EXPO_PUBLIC_FAMILY_MODE;
    const app = await loadApp();
    await app.family.ensureFamilyLoaded();
    await flush();
    const egg = JSON.parse(JSON.stringify(app.family.peekFamily()!.pets[0]));
    const gate = gateWrites(app, FAMILY_KEY);
    const choosing = app.family.chooseStarterPet('duck', 'Quack');
    await spin();
    expect(app.family.peekFamily()!.pets[0]).toMatchObject({ name: 'Quack', species: 'duck' });
    setClock(T0 + 1000);
    const renaming = app.family.renamePet(egg.id, 'Newer');
    await spin();
    expect(memPet(app, egg.id).name).toBe('Newer');
    await releaseAll(gate, [false, true]); // the choice's save fails, the rename's succeeds
    gate.restore();
    expect(await choosing).toEqual({ ok: false, reason: 'storage' });
    expect(await renaming).toEqual({ ok: true, name: 'Newer' });
    await flush();
    expect(memPet(app, egg.id)).toMatchObject({ name: 'Newer', nameSetAt: iso(T0 + 1000) });
    expect(await diskPet(app, FAMILY_KEY, egg.id)).toMatchObject({ name: 'Newer' });
    app.family.addToWallet(1);
    await flush();
    expect(await diskPet(app, FAMILY_KEY, egg.id)).toMatchObject({ name: 'Newer' });
    expect(rest(memPet(app, egg.id))).toEqual(rest(egg));
  });

  test('a first-pet choice that fails on its own is still undone completely: animal, name, time and the pending note', async () => {
    delete process.env.EXPO_PUBLIC_FAMILY_MODE;
    const app = await loadApp();
    await app.family.ensureFamilyLoaded();
    await flush();
    const egg = JSON.parse(JSON.stringify(app.family.peekFamily()!.pets[0]));
    const gate = gateWrites(app, FAMILY_KEY);
    const choosing = app.family.chooseStarterPet('panda', 'Bamboo');
    await spin();
    await releaseAll(gate, [false]);
    gate.restore();
    expect(await choosing).toEqual({ ok: false, reason: 'storage' });
    const s = app.family.peekFamily()!;
    expect(s.starterChoicePending).toBe(true);
    expect(s.pets[0].name).toBeNull();
    expect('species' in s.pets[0]).toBe(false);
    expect(s.pets[0].nameSetAt).toBeUndefined();
    expect(rest(s.pets[0])).toEqual(rest(egg));
    expect(await app.family.chooseStarterPet('panda', 'Bamboo')).toEqual({ ok: true });
  });
});

describe('saves of the whole record are made in order, each from the state of that moment', () => {
  test('the saves reach storage in the order they were asked for and the last one holds the newest name, whichever finishes "first"', async () => {
    const { app, id, key } = await boot();
    await H().requestPetRename(id, 'b-live', 'Parent');
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames();
    await spin();
    setClock(T0 + 1000);
    const childRename = app.family.renamePet('b-live', 'Child');
    await spin();
    await releaseAll(gate);
    gate.restore();
    const names = gate.held.map((h) => (JSON.parse(h.value).pets as { id: string; name: string }[]).find((p) => p.id === 'b-live')!.name);
    expect(names).toEqual(['Parent', 'Child']); // each save holds the whole record as it was when it was asked for, and they reached storage in that order
    await childRename;
    await applying;
    await flush();
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Child' }); // the last one written is the newest
  });
});

describe('a cancelled or replaced request is not applied', () => {
  test('cancelled while the child is busy with an earlier request, before its own turn: it is never applied', async () => {
    const { app, id, key } = await boot();
    const first = await H().requestPetRename(id, 'b-live', 'First');
    setClock(T0 + 10);
    const second = await H().requestPetRename(id, 'b-retired', 'Second');
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames(); // oldest first: First is being saved
    await spin();
    expect(gate.held.length).toBe(1);
    expect(await H().cancelPetRename(id, second.requestId!)).toMatchObject({ ok: true });
    await releaseAll(gate);
    gate.restore();
    expect(await applying).toBe(1);
    expect(memPet(app, 'b-live').name).toBe('First');
    expect(memPet(app, 'b-retired').name).toBe('Sunny'); // the cancelled request was skipped
    expect(memPet(app, 'b-retired').nameSetAt).toBeUndefined();
    expect(requests(id)).toEqual([]);
    expect(first.requestId).toBeTruthy();
  });

  test('cancelled after its own save has started: too late for that one request: the name is applied, the request is gone, nothing is left half done', async () => {
    const { app, id, key } = await boot();
    const asked = await H().requestPetRename(id, 'b-live', 'Late');
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames();
    await spin();
    expect(await H().cancelPetRename(id, asked.requestId!)).toMatchObject({ ok: true });
    expect(requests(id)).toEqual([]);
    await releaseAll(gate);
    gate.restore();
    await applying;
    await flush();
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'Late', nameSetAt: iso(T0) });
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Late' });
    expect(requests(id)).toEqual([]);
    expect(await R().applyPendingPetRenames()).toBe(0);
  });

  test('replaced while the older request is being saved: the older one\'s clean-up cannot remove the newer, which is kept and applied next', async () => {
    const { app, id, key } = await boot();
    const older = await H().requestPetRename(id, 'b-live', 'Old');
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames();
    await spin();
    setClock(T0 + 2000);
    const newer = await H().requestPetRename(id, 'b-live', 'New');
    expect(newer.requestId).not.toBe(older.requestId);
    await releaseAll(gate);
    await applying;
    expect(memPet(app, 'b-live').name).toBe('Old'); // the older was already being saved
    expect(requests(id).map((r) => [r.id, r.name])).toEqual([[newer.requestId, 'New']]); // the newer survived the older's clean-up
    gate.restore();
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'New', nameSetAt: iso(T0 + 2000) });
    expect(requests(id)).toEqual([]);
  });

  test('replaced before the child reaches it: only the newer request is applied, once', async () => {
    const { app, id, key } = await boot();
    await H().requestPetRename(id, 'b-live', 'First');
    setClock(T0 + 10);
    const queued = await H().requestPetRename(id, 'b-retired', 'Queued Old');
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames();
    await spin();
    setClock(T0 + 3000);
    const replacement = await H().requestPetRename(id, 'b-retired', 'Queued New'); // replaces the one still waiting its turn
    await releaseAll(gate);
    gate.restore();
    await applying;
    expect(memPet(app, 'b-retired').name).toBe('Sunny'); // the replaced id was skipped
    expect(requests(id).map((r) => r.id)).toEqual([replacement.requestId]);
    expect(queued.requestId).not.toBe(replacement.requestId);
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(memPet(app, 'b-retired').name).toBe('Queued New');
  });
});

describe('the newer name wins, whichever came first', () => {
  test('the child renames first, then the older parent request reaches the pet: the child\'s name stays and the request is dropped', async () => {
    const { app, id, key } = await boot();
    await H().requestPetRename(id, 'b-live', 'Parent');
    setClock(T0 + 5000);
    expect(await app.family.renamePet('b-live', 'Child')).toMatchObject({ ok: true });
    expect(await R().applyPendingPetRenames()).toBe(0);
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'Child', nameSetAt: iso(T0 + 5000) });
    expect(requests(id)).toEqual([]);
    await flush();
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Child' });
  });

  test('the parent request is applied first (its save still waiting) and the child renames after: the child\'s name wins everywhere once the saves finish', async () => {
    const { app, id, key } = await boot();
    await H().requestPetRename(id, 'b-live', 'Parent');
    const gate = gateWrites(app, key);
    const applying = R().applyPendingPetRenames();
    await spin();
    setClock(T0 + 1000);
    const childRename = app.family.renamePet('b-live', 'Child');
    await spin();
    await releaseAll(gate);
    gate.restore();
    await childRename;
    await applying;
    await flush();
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'Child', nameSetAt: iso(T0 + 1000) });
    expect(await diskPet(app, key, 'b-live')).toMatchObject({ name: 'Child' });
    expect(requests(id)).toEqual([]);
  });

  test('a parent request made after the child\'s last rename is the newer one and is applied', async () => {
    const { app, id } = await boot();
    expect(await app.family.renamePet('b-live', 'Child')).toMatchObject({ ok: true });
    setClock(T0 + 60 * 1000);
    await H().requestPetRename(id, 'b-live', 'Parent');
    expect(await R().applyPendingPetRenames()).toBe(1);
    expect(memPet(app, 'b-live')).toMatchObject({ name: 'Parent', nameSetAt: iso(T0 + 60 * 1000) });
  });

  test('a request is only ever applied to its own pet: the other pet\'s name and name time are untouched', async () => {
    const { app, id } = await boot();
    await H().requestPetRename(id, 'b-live', 'Parent');
    await R().applyPendingPetRenames();
    expect(memPet(app, 'b-retired')).toMatchObject({ name: 'Sunny' });
    expect(memPet(app, 'b-retired').nameSetAt).toBeUndefined();
  });
});
