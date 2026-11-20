import * as ReactNative from 'react-native';
import * as ReactTop from 'react';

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
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
}));

// When a failed rename is undone, a save of the CURRENT state is queued right behind every save that was already waiting. That matters because an unrelated save (a wallet
// change, a tick) asked for while the rename was still in memory is a snapshot of the whole record that holds the failed name: without the corrective save, storage could
// keep it, and the failed rename would come back after a restart. These tests hold the saves at the storage boundary and release them in chosen orders.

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
const family = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const spin = async (n = 40) => {
  for (let i = 0; i < n; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
};
const nameIn = (raw: string, id: string) => (JSON.parse(raw).pets as { id: string; name: string | null }[]).find((p) => p.id === id)!.name;
const disk = async (app: App, key: string) => (await app.dump()).get(key)!;
const mem = (app: App, id: string) => app.family.peekFamily()!.pets.find((p) => p.id === id)!;
const PETS = () => [pet({ id: 'a', name: 'Biscuit' }), pet({ id: 'b', name: 'Sunny', retired: { since: iso(T0 - HOUR) } })];

// Holds every save of any profile's pet family record until the test lets it go (true = it reaches storage, false = it fails), and remembers each one.
function gateWrites(app: App) {
  const real = app.AsyncStorage.setItem;
  const writes: { key: string; value: string; release: (ok: boolean) => void }[] = [];
  app.AsyncStorage.setItem = jest.fn((key: string, value: string) => {
    if (!key.endsWith('petFamily')) return real(key, value);
    return new Promise<void>((resolve, reject) => {
      writes.push({ key, value, release: (ok) => (ok ? real(key, value).then(resolve, reject) : reject(new Error('disk full'))) });
    });
  });
  return { writes, restore: () => { app.AsyncStorage.setItem = real; } };
}
// Lets the waiting saves through in the order they were asked for, with the given outcomes (default: they succeed), until nothing is left waiting.
async function releaseAll(gate: ReturnType<typeof gateWrites>, outcomes: boolean[] = []) {
  let i = 0;
  for (let round = 0; round < 12; round += 1) {
    while (i < gate.writes.length) {
      gate.writes[i].release(outcomes[i] ?? true);
      i += 1;
      await spin(10);
    }
    await spin(10);
  }
}
async function bootMain() {
  const app = await loadApp({ [FAMILY_KEY]: family(PETS()) });
  await app.family.ensureFamilyLoaded();
  await flush();
  return app;
}
const reopen = async (app: App) => {
  await flush();
  const next = await loadApp(undefined, await app.dump());
  return { next, loaded: await next.family.ensureFamilyLoaded() };
};

describe('a failed rename does not come back', () => {
  test('an unrelated save made while the rename was in memory reaches storage with the failed name, and the corrective save that follows puts it right: nothing reappears after a restart', async () => {
    const app = await bootMain();
    const gate = gateWrites(app);
    const mine = app.family.renamePet('a', 'Mine');
    await spin();
    app.family.addToWallet(2); // an unrelated save, asked for while 'Mine' is in memory
    await spin();
    await releaseAll(gate, [false, true, true]); // the rename's save fails; the wallet's and the corrective one succeed
    gate.restore();
    expect(await mine).toEqual({ ok: false, reason: 'storage' });
    await flush();
    // exactly three saves, in the order they were asked for: the rename, the wallet's (still holding 'Mine'), and the corrective one
    expect(gate.writes.map((w) => nameIn(w.value, 'a'))).toEqual(['Mine', 'Mine', 'Biscuit']);
    expect(await disk(app, FAMILY_KEY).then((raw) => nameIn(raw, 'a'))).toBe('Biscuit'); // storage is right straight away, with no later save needed
    expect(mem(app, 'a').name).toBe('Biscuit');
    const { loaded } = await reopen(app);
    expect(loaded.pets.find((p) => p.id === 'a')!.name).toBe('Biscuit');
    expect(loaded.pets.find((p) => p.id === 'a')!.nameSetAt).toBeUndefined();
    expect(loaded.wallet.pawTokens).toBe(122); // the unrelated change was kept
  });

  test('the corrective save is asked for AFTER the saves already waiting, so it is the last one written; a save asked for later is made from the right state', async () => {
    const app = await bootMain();
    const gate = gateWrites(app);
    const mine = app.family.renamePet('a', 'Mine');
    await spin();
    app.family.addToWallet(1);
    await spin();
    app.family.addToWallet(1); // two unrelated saves waiting behind the rename
    await spin();
    await releaseAll(gate, [false]);
    gate.restore();
    await mine;
    app.family.addToWallet(1); // and one more, after the undo (no gate any more: it goes straight to storage)
    await flush();
    expect(gate.writes.map((w) => nameIn(w.value, 'a'))).toEqual(['Mine', 'Mine', 'Mine', 'Biscuit']);
    expect(nameIn(await disk(app, FAMILY_KEY), 'a')).toBe('Biscuit');
    const { loaded } = await reopen(app);
    expect(loaded.pets.find((p) => p.id === 'a')!.name).toBe('Biscuit');
    expect(loaded.wallet.pawTokens).toBe(123);
  });

  test('a first-pet choice that fails is undone in storage too: after a restart the starter is the same egg and the choice is offered again', async () => {
    const app = await loadApp(); // a brand-new install: one starter egg, the choice pending
    const egg = await app.family.ensureFamilyLoaded();
    const id = egg.pets[0].id;
    await flush();
    const gate = gateWrites(app);
    const choosing = app.family.chooseStarterPet('duck', 'Quack');
    await spin();
    app.family.addToWallet(3);
    await spin();
    await releaseAll(gate, [false, true, true]);
    gate.restore();
    expect(await choosing).toEqual({ ok: false, reason: 'storage' });
    await flush();
    const { next, loaded } = await reopen(app);
    expect(loaded.pets[0]).toMatchObject({ id, name: null });
    expect(loaded.pets[0].species).toBeUndefined();
    expect(loaded.starterChoicePending).toBe(true);
    expect(next.family.isStarterChoiceOpen(loaded)).toBe(true);
    expect(loaded.wallet.pawTokens).toBe(3);
  });

  test('a failed parent rename that is undone is corrected in storage as well', async () => {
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
    await app.AsyncStorage.setItem(key, family(PETS()));
    await H().requestPetRename(id, 'a', 'Parent');
    await app.profiles.switchProfile(id);
    await app.family.ensureFamilyLoaded();
    await flush();
    const gate = gateWrites(app);
    const applying = (require('@/utils/household-pet-renames') as typeof import('@/utils/household-pet-renames')).applyPendingPetRenames();
    await spin();
    app.family.addToWallet(5);
    await spin();
    await releaseAll(gate, [false, true, true]);
    gate.restore();
    expect(await applying).toBe(0);
    await flush();
    expect(nameIn(await disk(app, key), 'a')).toBe('Biscuit');
    expect(H().peekHousehold()!.children[0].petRenames).toHaveLength(1); // still waiting, to be tried again
  });
});

describe('a newer successful rename is preserved', () => {
  test('another pet renamed meanwhile keeps its new name in the corrective save, in storage and after a restart; the undone pet is back to its old name', async () => {
    const app = await bootMain();
    const gate = gateWrites(app);
    const first = app.family.renamePet('a', 'A2'); // will fail
    await spin();
    const second = app.family.renamePet('b', 'B2'); // newer, succeeds
    await spin();
    await releaseAll(gate, [false, true, true]);
    gate.restore();
    expect(await first).toEqual({ ok: false, reason: 'storage' });
    expect(await second).toEqual({ ok: true, name: 'B2' });
    await flush();
    const raw = await disk(app, FAMILY_KEY);
    expect([nameIn(raw, 'a'), nameIn(raw, 'b')]).toEqual(['Biscuit', 'B2']);
    const { loaded } = await reopen(app);
    expect(loaded.pets.map((p) => p.name)).toEqual(['Biscuit', 'B2']);
    expect(loaded.pets[1].nameSetAt).toBe(iso(T0));
  });
});

describe('a corrective save that also fails', () => {
  test('is not retried: exactly one extra save is asked for, memory stays right, and the next save of anything puts storage right', async () => {
    const app = await bootMain();
    const gate = gateWrites(app);
    const mine = app.family.renamePet('a', 'Mine');
    await spin();
    app.family.addToWallet(2);
    await spin();
    await releaseAll(gate, [false, true, false]); // the rename fails, the wallet's succeeds (with 'Mine'), the corrective one fails too
    expect(await mine).toEqual({ ok: false, reason: 'storage' });
    const count = gate.writes.length;
    expect(count).toBe(3);
    await spin(400); // plenty of time for any retry loop to show itself
    expect(gate.writes.length).toBe(count);
    expect(mem(app, 'a').name).toBe('Biscuit'); // memory is right
    expect(nameIn(await disk(app, FAMILY_KEY), 'a')).toBe('Mine'); // storage keeps the older copy for now (the limit of what can be done when storage itself is failing)
    gate.restore();
    app.family.addToWallet(1); // the next save of anything is made from the right state
    await flush();
    expect(nameIn(await disk(app, FAMILY_KEY), 'a')).toBe('Biscuit');
    expect((await reopen(app)).loaded.pets[0].name).toBe('Biscuit');
  });

  test('when storage keeps failing nothing loops and nothing throws', async () => {
    const app = await bootMain();
    const gate = gateWrites(app);
    const mine = app.family.renamePet('a', 'Mine');
    await spin();
    await releaseAll(gate, [false, false, false, false]);
    expect(await mine).toEqual({ ok: false, reason: 'storage' });
    await spin(400);
    expect(gate.writes.length).toBe(2); // the rename's save and the one corrective save
    gate.restore();
  });
});

describe('profile switching stays safe', () => {
  async function bootFamily() {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    const app: App = await loadApp();
    await app.profiles.ensureProfilesReady();
    await configurePin(app, { unlocked: true });
    const ids: Record<string, string> = {};
    for (const name of ['Billy', 'Sarah']) ids[name] = ((await H().addChild(name)) as { id?: string }).id!;
    await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
    await app.AsyncStorage.setItem(scoped(ids.Billy, 'petFamily'), family(PETS()));
    await app.AsyncStorage.setItem(scoped(ids.Sarah, 'petFamily'), family([pet({ id: 's', name: 'Luna' })]));
    await app.profiles.switchProfile(ids.Billy);
    await app.family.ensureFamilyLoaded();
    await flush();
    return { app, ids };
  }

  test('the profile is switched right after a failed rename: the corrective save goes to the profile it belongs to, and nothing of it lands in the other profile', async () => {
    const { app, ids } = await bootFamily();
    const billyKey = scoped(ids.Billy, 'petFamily');
    const sarahKey = scoped(ids.Sarah, 'petFamily');
    const sarahBefore = await disk(app, sarahKey);
    const gate = gateWrites(app);
    const mine = app.family.renamePet('a', 'Mine');
    await spin();
    app.family.addToWallet(2);
    await spin();
    gate.writes[0].release(false); // the rename's save fails: it is undone and the corrective save is asked for
    await spin();
    const switching = app.profiles.switchProfile(ids.Sarah); // the person switches at once
    await spin();
    await releaseAll(gate, [false, true, true]);
    expect(await mine).toEqual({ ok: false, reason: 'storage' });
    expect(await switching).toMatchObject({ ok: true });
    gate.restore();
    await flush();
    // every pet-family save went to Billy's own record; Sarah's was never written from Billy's state
    expect(gate.writes.every((w) => w.key === billyKey)).toBe(true);
    expect(await disk(app, sarahKey)).toBe(sarahBefore);
    expect(nameIn(await disk(app, billyKey), 'a')).toBe('Biscuit');
    expect(JSON.parse(await disk(app, billyKey)).wallet.pawTokens).toBe(122);
    const open = await app.family.ensureFamilyLoaded();
    expect(open.pets[0]).toMatchObject({ id: 's', name: 'Luna' }); // Sarah is the open profile and her pets are her own
  });

  test('when the profile has already changed by the time the failure is known, nothing is undone or saved for the wrong profile', async () => {
    const { app, ids } = await bootFamily();
    const sarahKey = scoped(ids.Sarah, 'petFamily');
    const sarahBefore = await disk(app, sarahKey);
    const gate = gateWrites(app);
    const mine = app.family.renamePet('a', 'Mine');
    await spin();
    const switching = app.profiles.switchProfile(ids.Sarah); // waits for the pending work of Billy's profile
    await spin();
    await releaseAll(gate, [false, true, true]);
    await mine;
    await switching;
    gate.restore();
    await flush();
    expect(await disk(app, sarahKey)).toBe(sarahBefore);
    expect(gate.writes.every((w) => w.key === scoped(ids.Billy, 'petFamily'))).toBe(true);
    expect((await app.family.ensureFamilyLoaded()).pets.map((p) => p.name)).toEqual(['Luna']);
  });
});
