import * as ReactNative from 'react-native';
import * as ReactTop from 'react';

import { T0, TEST_PIN, configurePin, freezeClock, loadApp, unfreezeClock, type App } from './helpers';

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

// Phase 13g-1 (Web Lock safeguard + stale-tab protection): on the WEB the tutorial reward claim is ONE step of the tab's save queue and runs inside an exclusive Web Lock named for the profile,
// acquired before the stored record is read and held until the wallet-and-marker save is confirmed. Without Web Locks (or if the lock cannot be taken) a web claim fails CLOSED. Every ordinary
// family save whose snapshot lacks the claim marker takes the SAME lock, reads the stored record, and restores a stored claim (the marker and exactly five tokens, nothing else) into what it
// writes. The phones keep the in-app serialization. These tests use a faithful fake of navigator.locks (a real queue with mutual exclusion and abortable waits); the real browser check is
// in two actual Chrome tabs (see the phase report).
const T = () => require('@/utils/tutorial-reward') as typeof import('@/utils/tutorial-reward');
const F = () => require('@/utils/pet-family') as typeof import('@/utils/pet-family');
const FAMILY = '@ProductivityPet:petFamily';

type Callback = () => Promise<unknown>;
function makeLocks(log: string[] = []) {
  const tails = new Map<string, Promise<void>>();
  const requested: string[] = [];
  const manager = {
    request: jest.fn(async (name: string, options: { mode?: string; signal?: AbortSignal }, callback: Callback) => {
      requested.push(name);
      const previous = tails.get(name) ?? Promise.resolve();
      let release!: () => void;
      const gate = new Promise<void>((resolve) => { release = resolve; });
      tails.set(name, previous.then(() => gate));
      try {
        await new Promise<void>((resolve, reject) => {
          const abort = () => reject(Object.assign(new Error('The lock request was aborted'), { name: 'AbortError' }));
          if (options.signal?.aborted) return abort();
          options.signal?.addEventListener('abort', abort, { once: true });
          void previous.then(() => { options.signal?.removeEventListener('abort', abort); resolve(); });
        });
      } catch (error) {
        release(); // a request that never got the lock gives up its place in the queue
        throw error;
      }
      log.push(`granted:${name}`);
      try {
        return await callback();
      } finally {
        log.push(`released:${name}`);
        release();
      }
    }),
  };
  // another tab holding the lock until `release()` is called
  const hold = (name: string) => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    tails.set(name, (tails.get(name) ?? Promise.resolve()).then(() => gate));
    return { release };
  };
  return { manager, hold, requested, log };
}

const realNavigator = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
function setNavigator(value: unknown) {
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true });
}
// (loadApp resets the module registry and mocks, so the platform is set AFTER the app is loaded)
let osReplacement: { restore: () => void } | null = null;
function setOS(os: 'web' | 'ios' | 'android') {
  osReplacement?.restore();
  osReplacement = jest.replaceProperty(ReactNative.Platform, 'OS', os) as unknown as { restore: () => void };
}
const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(async () => {
  for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  unfreezeClock();
  osReplacement?.restore();
  osReplacement = null;
  if (realNavigator) Object.defineProperty(globalThis, 'navigator', realNavigator);
  else delete (globalThis as { navigator?: unknown }).navigator;
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

async function boot(os: 'web' | 'ios' | 'android' = 'web', keep?: Map<string, string>) {
  jest.doMock('react-native', () => ReactNative);
  jest.doMock('react', () => ReactTop);
  const app = await loadApp(undefined, keep);
  setOS(os);
  await app.profiles.ensureProfilesReady();
  await app.family.ensureFamilyLoaded();
  return app;
}
const stored = async (app: App, key = FAMILY) => {
  const raw = await app.AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
};
const events = async (app: App) => (await app.history.getTokenHistory()).events.filter((e) => e.source === 'tutorial-reward');
const wait = () => new Promise<void>((resolve) => setImmediate(() => resolve()));
const settle = async () => { for (let i = 0; i < 30; i += 1) await wait(); };
// the app's own start-up saves also take the (profile) lock: let them finish and forget them before a test looks at the lock traffic
async function quiet(locks: ReturnType<typeof makeLocks>) {
  await settle();
  locks.requested.length = 0;
  locks.log.length = 0;
}
// Watch what is read and saved for the family record, in order (shared log with the fake lock).
function trace(app: App, log: string[]) {
  const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (key: string, value: string) => Promise<void>;
  const realGet = (app.AsyncStorage.getItem as jest.Mock).getMockImplementation() as (key: string) => Promise<string | null>;
  jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
    if (key === FAMILY) log.push('save:family');
    return realSet(key, value);
  }) as never);
  jest.spyOn(app.AsyncStorage, 'getItem').mockImplementation((async (key: string) => {
    if (key === FAMILY) log.push('read:family');
    return realGet(key);
  }) as never);
}

describe('web: two competing claims', () => {
  test('they are served one after the other: the second reads the first one\'s SAVED claim, so one pays and one is "already", and the five is added once', async () => {
    const log: string[] = [];
    const locks = makeLocks(log);
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const before = app.family.getWalletBalance();
    await quiet(locks);
    trace(app, log);
    const [a, b] = await Promise.all([T().claimTutorialReward(), T().claimTutorialReward()]);
    expect([a, b].sort()).toEqual(['already', 'paid']);
    expect(app.family.getWalletBalance()).toBe(before + 5);
    expect((await stored(app)).wallet.pawTokens).toBe(before + 5);
    expect(await events(app)).toHaveLength(1);
    // the lock was taken before the stored record was read, and kept until the save: no read or save of the second claim sits inside the first claim's hold
    const name = `${F().TUTORIAL_REWARD_LOCK_PREFIX}main`;
    const firstGrant = log.indexOf(`granted:${name}`);
    const firstRelease = log.indexOf(`released:${name}`);
    const secondGrant = log.indexOf(`granted:${name}`, firstGrant + 1);
    expect(firstGrant).toBeGreaterThanOrEqual(0);
    expect(firstRelease).toBeGreaterThan(firstGrant);
    expect(secondGrant).toBeGreaterThan(firstRelease); // the second claim was granted only after the first released
    const firstHold = log.slice(firstGrant, firstRelease);
    expect(firstHold.indexOf('read:family')).toBeGreaterThan(-1); // read inside the hold...
    expect(firstHold.indexOf('save:family')).toBeGreaterThan(firstHold.indexOf('read:family')); // ...then the confirmed save, still inside the hold
    expect(log.slice(0, firstGrant)).not.toContain('read:family'); // nothing was read before the lock was granted
    // (in this one app run the second claim finds the marker in memory: it only re-saves the SAME claim, which is what makes 'already' mean 'on storage'; it adds nothing)
    expect((await stored(app)).wallet.pawTokens).toBe(before + 5);
    expect(locks.requested).toEqual([name, name]);
  });

  test('ten competing web claims: exactly one pays', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const before = app.family.getWalletBalance();
    const results = await Promise.all(Array.from({ length: 10 }, () => T().claimTutorialReward()));
    expect(results.filter((r) => r === 'paid')).toHaveLength(1);
    expect(results.filter((r) => r === 'already')).toHaveLength(9);
    expect(app.family.getWalletBalance()).toBe(before + 5);
    expect(await events(app)).toHaveLength(1);
  });

  test('the lock is exclusive and per profile: its name is fixed text plus the profile id, with no personal detail', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    await quiet(locks);
    await T().claimTutorialReward();
    expect(locks.requested).toEqual(['pp-tutorial-reward:main']);
    expect(locks.manager.request.mock.calls[0][1]).toMatchObject({ mode: 'exclusive' });
    expect(app.family.getWalletBalance()).toBeGreaterThan(0);
  });
});

describe('web: a claim already stored by another tab', () => {
  test('the other tab holds the lock and saves its claim; this tab then gets the lock, re-reads the record and answers "already" without adding or saving anything', async () => {
    const log: string[] = [];
    const locks = makeLocks(log);
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    await quiet(locks);
    const holder = locks.hold('pp-tutorial-reward:main'); // "tab B" is in the middle of its own claim
    trace(app, log);
    log.length = 0;
    const claim = F().creditTutorialReward();
    await settle();
    expect(log).not.toContain('read:family'); // waiting: the record is not even read without the lock
    expect(app.family.getWalletBalance()).toBe(base);
    const record = await stored(app);
    const claimedByB = { ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' };
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(claimedByB)); // tab B's confirmed save
    log.length = 0;
    holder.release();
    expect(await claim).toBe('already');
    expect(log).toContain('read:family');
    expect(log).not.toContain('save:family'); // nothing was written by this (stale) tab
    expect(await stored(app)).toEqual(claimedByB);
    expect(app.family.getWalletBalance()).toBe(base + 5); // this tab takes the other tab's claim (its five, once) into memory; it adds no second five and writes nothing
    expect(F().hasClaimedTutorialReward()).toBe(true);
  });

  test('history repair still works when the answer is "already": the missing Tutorial Reward entry is added and the wallet is not paid again', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    const record = await stored(app);
    const claimed = { ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' };
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(claimed)); // claimed elsewhere, but its history entry was never written
    expect(await events(app)).toHaveLength(0);
    expect(await T().claimTutorialReward()).toBe('already');
    expect(await events(app)).toHaveLength(1);
    expect((await events(app))[0]).toMatchObject({ id: 'tutorial:reward', amount: 5, source: 'tutorial-reward' });
    expect(await T().claimTutorialReward()).toBe('already');
    expect(await events(app)).toHaveLength(1); // never twice
    expect(await stored(app)).toEqual(claimed); // and the wallet record was not touched
  });
});

describe('web: when the lock cannot protect the claim, nothing is credited', () => {
  const untouched = async (app: App, base: number) => {
    expect(app.family.getWalletBalance()).toBe(base);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect((await stored(app))?.tutorialRewardClaimedAt).toBeUndefined();
    expect(await events(app)).toHaveLength(0);
  };

  test('Web Locks unavailable (no navigator.locks): "failed", no credit, no history, no marker', async () => {
    setNavigator({});
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    expect(await T().claimTutorialReward()).toBe('failed');
    await untouched(app, base);
  });

  test('no navigator at all, or locks without a request function: "failed"', async () => {
    setNavigator(undefined);
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    expect(await T().claimTutorialReward()).toBe('failed');
    setNavigator({ locks: {} });
    expect(await T().claimTutorialReward()).toBe('failed');
    setNavigator({ locks: { request: 'not a function' } });
    expect(await T().claimTutorialReward()).toBe('failed');
    await untouched(app, base);
  });

  test('lock acquisition fails (the request rejects, or throws at once): "failed", nothing credited, and a later claim with a working lock pays once', async () => {
    const locks = makeLocks();
    setNavigator({ locks: { request: jest.fn(async () => { throw new Error('SecurityError'); }) } });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    expect(await T().claimTutorialReward()).toBe('failed');
    setNavigator({ locks: { request: jest.fn(() => { throw new Error('blocked'); }) } });
    expect(await T().claimTutorialReward()).toBe('failed');
    await untouched(app, base);
    setNavigator({ locks: locks.manager });
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(app.family.getWalletBalance()).toBe(base + 5);
  });

  test('a lock that is never released by another tab: the wait gives up after the limit with "failed" (nothing credited), and the claim works once the other tab lets go', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    await quiet(locks);
    const holder = locks.hold('pp-tutorial-reward:main');
    jest.useFakeTimers({ now: T0, doNotFake: ['nextTick', 'setImmediate', 'clearImmediate', 'queueMicrotask', 'performance', 'hrtime'] });
    const claim = F().creditTutorialReward();
    await jest.advanceTimersByTimeAsync(F().TUTORIAL_REWARD_LOCK_WAIT_MS + 50);
    expect(await claim).toBe('failed');
    freezeClock(T0);
    await untouched(app, base);
    holder.release();
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(app.family.getWalletBalance()).toBe(base + 5);
  });

  test('an error inside the claim releases the lock (the next claim is not blocked)', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    const realGet = (app.AsyncStorage.getItem as jest.Mock).getMockImplementation() as (key: string) => Promise<string | null>;
    let fail = true;
    jest.spyOn(app.AsyncStorage, 'getItem').mockImplementation((async (key: string) => {
      if (fail && key === FAMILY) throw new Error('unreadable');
      return realGet(key);
    }) as never);
    expect(await T().claimTutorialReward()).toBe('failed'); // could not read the record: nothing credited
    fail = false;
    expect(await T().claimTutorialReward()).toBe('paid'); // the lock was released, so this one is served
    expect(app.family.getWalletBalance()).toBe(base + 5);
  });

  test('a failed save inside the lock is "failed" (not paid), the lock is released, and the retry is "already" once it is saved, never a second five', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (key: string, value: string) => Promise<void>;
    let failing = true;
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
      if (failing && key === FAMILY) throw new Error('disk full');
      return realSet(key, value);
    }) as never);
    expect(await T().claimTutorialReward()).toBe('failed');
    expect(await events(app)).toHaveLength(0);
    failing = false;
    expect(await T().claimTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(base + 5);
    expect((await stored(app)).wallet.pawTokens).toBe(base + 5);
    expect(await events(app)).toHaveLength(1);
  });
});

describe('the phones keep the existing behaviour', () => {
  test.each([['ios'], ['android']] as const)('%s: no lock is used, the claim pays once and repeats are "already" (even if a locks object happened to exist)', async (os) => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot(os);
    const base = app.family.getWalletBalance();
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(await T().claimTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(base + 5);
    F().addToWallet(1); // an ordinary save on a phone takes no lock either
    await settle();
    expect(locks.manager.request).not.toHaveBeenCalled();
    setNavigator(undefined); // and with no navigator at all (a phone has none)
    const again = await boot(os, await app.dump());
    expect(await T().claimTutorialReward()).toBe('already');
    expect(again.family.getWalletBalance()).toBe(base + 6);
  });
});

describe('profiles and automatic credit', () => {
  test('each profile has its own lock name (the internal id, never a child\'s name), and a claim in one profile does not take the other\'s lock or pay it', async () => {
    jest.doMock('react-native', () => ReactNative);
    jest.doMock('react', () => ReactTop);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app: App = await loadApp();
    await app.profiles.ensureProfilesReady();
    await configurePin(app, { unlocked: true });
    const H = require('@/utils/household') as typeof import('@/utils/household');
    const ids: Record<string, string> = {};
    for (const name of ['Billy', 'Sarah']) {
      const added = await H.addChild(name);
      if (!added.ok || !added.id) throw new Error('child not added');
      ids[name] = added.id;
    }
    await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
    setOS('web'); // the children are set up as on a phone; the claims below run as on the web
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    const billyStart = app.family.getWalletBalance();
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(await app.profiles.switchProfile(ids.Sarah)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    const sarahStart = app.family.getWalletBalance();
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(app.family.getWalletBalance()).toBe(sarahStart + 5);
    const allowed = new Set([`pp-tutorial-reward:${ids.Billy}`, `pp-tutorial-reward:${ids.Sarah}`, 'pp-tutorial-reward:main']); // (every web save of a profile takes that profile's lock)
    expect(locks.requested.every((name) => allowed.has(name))).toBe(true);
    expect(locks.requested).toContain(`pp-tutorial-reward:${ids.Billy}`);
    expect(locks.requested).toContain(`pp-tutorial-reward:${ids.Sarah}`);
    expect(locks.requested.some((name) => /Billy|Sarah/.test(name))).toBe(false);
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    expect(app.family.getWalletBalance()).toBe(billyStart + 5);
    await settle();
  });

  test('nothing takes the lock or credits anything by itself: loading the app and running the tutorial never claims', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    const base = app.family.getWalletBalance();
    await quiet(locks);
    const tutorial = require('@/utils/tutorial') as typeof import('@/utils/tutorial');
    await tutorial.ensureTutorial();
    tutorial.startTutorial();
    tutorial.finishTutorial();
    tutorial.startTutorial();
    tutorial.skipTutorial();
    await app.history.getTokenHistory();
    await settle();
    expect(locks.requested).toEqual([]);
    expect(app.family.getWalletBalance()).toBe(base);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect(await events(app)).toHaveLength(0);
    const steps = require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');
    expect(steps.TUTORIAL_LENGTH).toBe(23); // the tour is unchanged
  });
});

describe('web: stale-tab protection (the claim and exactly its five tokens are kept; nothing else of another tab is merged)', () => {
  const CLAIMED_AT = '2026-11-22T10:00:00.000Z';
  // "tab B" is this app instance: it loaded BEFORE "tab A" claimed. Tab A's confirmed claim is put on storage by hand.
  async function staleTab(locks: ReturnType<typeof makeLocks>) {
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    await quiet(locks);
    const base = app.family.getWalletBalance();
    const record = await stored(app);
    const claimedByA = { ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: CLAIMED_AT };
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(claimedByA));
    return { app, base, record, claimedByA };
  }

  test('THE ORIGINAL OVERWRITE IS PREVENTED: the stale tab saves something ordinary; the claim marker and the five tokens survive, once', async () => {
    const locks = makeLocks();
    const { app, base } = await staleTab(locks);
    F().addToWallet(1);
    await settle();
    const after = await stored(app);
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT); // the marker is still there (the very time tab A recorded)
    expect(after.wallet.pawTokens).toBe(base + 1 + 5); // this tab's own balance (base + 1) plus exactly the five
    expect(F().hasClaimedTutorialReward()).toBe(true); // and this tab knows the claim now
    expect(app.family.getWalletBalance()).toBe(base + 6); // memory and storage agree
    // a claim from this stale tab can no longer pay again
    expect(await T().claimTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(base + 6);
    expect((await stored(app)).wallet.pawTokens).toBe(base + 6);
    expect(await events(app)).toHaveLength(1); // history repaired once
  });

  test('several stale saves in a row (back to back, and spaced out): the five is restored once, never added again', async () => {
    const locks = makeLocks();
    const { app, base } = await staleTab(locks);
    F().addToWallet(1);
    F().addToWallet(1);
    F().addToWallet(1); // three snapshots, all made before the claim was known here
    await settle();
    expect((await stored(app)).wallet.pawTokens).toBe(base + 3 + 5);
    expect(app.family.getWalletBalance()).toBe(base + 8);
    for (let i = 0; i < 3; i += 1) {
      F().addToWallet(1);
      await settle();
    }
    const after = await stored(app);
    expect(after.wallet.pawTokens).toBe(base + 6 + 5); // six ordinary tokens in total, the five once
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT);
    expect(app.family.getWalletBalance()).toBe(base + 11);
    expect(await T().claimTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(base + 11);
  });

  test('a stale save that was already waiting for the lock while the other tab claimed: it restores the claim when it gets the lock', async () => {
    const locks = makeLocks();
    const { app, base, record, claimedByA } = await staleTab(locks);
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(record)); // back to "nothing claimed yet"
    const holder = locks.hold('pp-tutorial-reward:main'); // tab A is in the middle of its claim
    F().addToWallet(1);
    await settle();
    expect((await stored(app)).wallet.pawTokens).toBe(base); // this tab's save is waiting: nothing is written without the lock
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(claimedByA)); // tab A's claim reaches storage
    holder.release();
    await settle();
    const after = await stored(app);
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT);
    expect(after.wallet.pawTokens).toBe(base + 1 + 5);
  });

  test('a claim and ordinary saves at the same moment (this tab): the claim pays once, every save is kept, nothing deadlocks', async () => {
    for (const savesFirst of [false, true]) {
      const locks = makeLocks();
      setNavigator({ locks: locks.manager });
      const app = await boot('web');
      await quiet(locks);
      const base = app.family.getWalletBalance();
      const holder = locks.hold('pp-tutorial-reward:main'); // another tab holds the lock for a moment
      if (savesFirst) F().addToWallet(1);
      const claim = T().claimTutorialReward();
      if (!savesFirst) F().addToWallet(1);
      F().addToWallet(1);
      await settle();
      holder.release();
      expect(await claim).toBe('paid');
      await settle();
      const after = await stored(app);
      expect(after.tutorialRewardClaimedAt).toBeTruthy();
      expect(after.wallet.pawTokens).toBe(base + 2 + 5);
      expect(app.family.getWalletBalance()).toBe(base + 7);
      expect(await events(app)).toHaveLength(1);
      expect(await T().claimTutorialReward()).toBe('already');
      expect(app.family.getWalletBalance()).toBe(base + 7);
    }
  });

  test('this tab\'s claim is overtaken by the other tab\'s: "already", and the save made meanwhile restores the one five', async () => {
    const locks = makeLocks();
    const { app, base, record, claimedByA } = await staleTab(locks);
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(record));
    const holder = locks.hold('pp-tutorial-reward:main');
    const claim = T().claimTutorialReward();
    F().addToWallet(1);
    await settle();
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(claimedByA));
    holder.release();
    expect(await claim).toBe('already');
    await settle();
    const after = await stored(app);
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT);
    expect(after.wallet.pawTokens).toBe(base + 1 + 5);
    expect(app.family.getWalletBalance()).toBe(base + 6);
    expect(await events(app)).toHaveLength(1);
  });

  test('FAILS CLOSED: when the lock cannot be taken, an ordinary save writes nothing (the stored claim is never overwritten); the next save with a working lock restores it', async () => {
    const locks = makeLocks();
    const { app, base, claimedByA } = await staleTab(locks);
    setNavigator({ locks: { request: jest.fn(async () => { throw new Error('SecurityError'); }) } });
    F().addToWallet(1);
    await settle();
    expect(await stored(app)).toEqual(claimedByA); // untouched
    setNavigator({ locks: { request: jest.fn(() => { throw new Error('blocked'); }) } });
    F().addToWallet(1);
    await settle();
    expect(await stored(app)).toEqual(claimedByA);
    setNavigator({ locks: locks.manager });
    F().addToWallet(1); // the next save (a snapshot of the current state, holding all three tokens) goes through
    await settle();
    const after = await stored(app);
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT);
    expect(after.wallet.pawTokens).toBe(base + 3 + 5);
    expect(app.family.getWalletBalance()).toBe(base + 8);
  });

  test('FAILS CLOSED: when the stored record cannot be read, an ordinary save writes nothing; once it can be read the claim is restored', async () => {
    const locks = makeLocks();
    const { app, base, claimedByA } = await staleTab(locks);
    const realGet = (app.AsyncStorage.getItem as jest.Mock).getMockImplementation() as (key: string) => Promise<string | null>;
    let unreadable = true;
    jest.spyOn(app.AsyncStorage, 'getItem').mockImplementation((async (key: string) => {
      if (unreadable && key === FAMILY) throw new Error('unreadable');
      return realGet(key);
    }) as never);
    F().addToWallet(1);
    await settle();
    expect(await (async () => JSON.parse((await realGet(FAMILY)) as string))()).toEqual(claimedByA);
    unreadable = false;
    F().addToWallet(1);
    await settle();
    const after = await stored(app);
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT);
    expect(after.wallet.pawTokens).toBe(base + 2 + 5);
    expect(app.family.getWalletBalance()).toBe(base + 7);
  });

  test('a stored record that cannot be parsed holds no claim: the save goes through and repairs it (as before)', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    await quiet(locks);
    const base = app.family.getWalletBalance();
    await app.AsyncStorage.setItem(FAMILY, '{not json');
    F().addToWallet(1);
    await settle();
    const after = await stored(app);
    expect(after.wallet.pawTokens).toBe(base + 1);
    expect(after).not.toHaveProperty('tutorialRewardClaimedAt');
    await app.AsyncStorage.removeItem(FAMILY); // nothing stored at all
    F().addToWallet(1);
    await settle();
    expect((await stored(app)).wallet.pawTokens).toBe(base + 2);
  });

  test('only the claim marker and exactly five tokens are changed: no other key is written, and every other field of the saved record is the stale tab\'s own', async () => {
    const locks = makeLocks();
    const { app, base, claimedByA } = await staleTab(locks);
    const before = await app.dump();
    const writes: string[] = [];
    const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (key: string, value: string) => Promise<void>;
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
      writes.push(key);
      return realSet(key, value);
    }) as never);
    F().addToWallet(1);
    await settle();
    expect([...new Set(writes)]).toEqual([FAMILY]);
    const after = await app.dump();
    for (const [key, value] of before) if (key !== FAMILY) expect(after.get(key)).toBe(value);
    const saved = await stored(app);
    const { wallet: w1, tutorialRewardClaimedAt: t1, ...restSaved } = saved;
    const { wallet: w2, tutorialRewardClaimedAt: t2, ...restA } = claimedByA;
    expect(restSaved).toEqual(restA); // pets, items, markers... are exactly what the stale record held (here they equal tab A's)
    expect(w1.pawTokens).toBe(base + 6);
    expect(t1).toBe(t2);
  });

  test('LIMITATION (documented, not solved): a stale tab\'s save still replaces another tab\'s OTHER wallet changes; only the claim\'s five is protected', async () => {
    const locks = makeLocks();
    const { app, base, claimedByA } = await staleTab(locks);
    // tab A also earned ten tokens from a task after its claim: base + 5 + 10 on storage
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify({ ...claimedByA, wallet: { pawTokens: base + 5 + 10 } }));
    F().addToWallet(1);
    await settle();
    const after = await stored(app);
    expect(after.wallet.pawTokens).toBe(base + 1 + 5); // the ten earned in the other tab are NOT kept: the stale snapshot wins, as it always did
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT); // but the claim is never lost
  });

  test('reload after a claim: the claim is loaded, later saves keep it, take no lock, and a claim says "already"', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    expect(await T().claimTutorialReward()).toBe('paid');
    const base = app.family.getWalletBalance();
    await settle();
    const reloaded = await boot('web', await app.dump());
    expect(F().hasClaimedTutorialReward()).toBe(true);
    expect(reloaded.family.getWalletBalance()).toBe(base);
    await quiet(locks);
    F().addToWallet(1);
    await settle();
    expect(locks.requested).toEqual([]); // a snapshot that holds the marker cannot erase a claim: no lock, no extra read
    const after = await stored(reloaded);
    expect(after.tutorialRewardClaimedAt).toBeTruthy();
    expect(after.wallet.pawTokens).toBe(base + 1);
    expect(await T().claimTutorialReward()).toBe('already');
    expect(reloaded.family.getWalletBalance()).toBe(base + 1);
  });

  test('a failed write of a claim in progress is "failed", is never reported paid, and the retry (or a reload) never pays twice', async () => {
    const locks = makeLocks();
    setNavigator({ locks: locks.manager });
    const app = await boot('web');
    await quiet(locks);
    const base = app.family.getWalletBalance();
    const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (key: string, value: string) => Promise<void>;
    let failing = true;
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
      if (failing && key === FAMILY) throw new Error('disk full');
      return realSet(key, value);
    }) as never);
    expect(await T().claimTutorialReward()).toBe('failed');
    F().addToWallet(1); // an ordinary save after the failed claim: its snapshot holds the claim, so the claim is saved with it
    failing = false;
    F().addToWallet(1);
    await settle();
    expect(await T().claimTutorialReward()).toBe('already');
    const after = await stored(app);
    expect(after.wallet.pawTokens).toBe(base + 5 + 2);
    const reloaded = await boot('web', await app.dump());
    expect(await T().claimTutorialReward()).toBe('already');
    expect(reloaded.family.getWalletBalance()).toBe(base + 7);
  });

  test('existing rewards are untouched: task payouts and household rewards still pay once each and keep the claim', async () => {
    const locks = makeLocks();
    const { app, base } = await staleTab(locks);
    expect(await F().creditHouseholdReward('task-1', 3)).toBe('paid'); // saves (stale: restores the claim), pays once
    expect(await F().creditHouseholdReward('task-1', 3)).toBe('already');
    await settle();
    const after = await stored(app);
    expect(after.tutorialRewardClaimedAt).toBe(CLAIMED_AT);
    expect(after.householdRewards).toEqual(['task-1']);
    expect(app.family.getWalletBalance()).toBe(base + 8);
    expect(after.wallet.pawTokens).toBe(base + 3 + 5);
  });
});

describe('web: profile switching with saves in flight', () => {
  async function twoChildren(locks: ReturnType<typeof makeLocks>) {
    jest.doMock('react-native', () => ReactNative);
    jest.doMock('react', () => ReactTop);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    setNavigator({ locks: locks.manager });
    const app: App = await loadApp();
    await app.profiles.ensureProfilesReady();
    await configurePin(app, { unlocked: true });
    const H = require('@/utils/household') as typeof import('@/utils/household');
    const ids: Record<string, string> = {};
    for (const name of ['Billy', 'Sarah']) {
      const added = await H.addChild(name);
      if (!added.ok || !added.id) throw new Error('child not added');
      ids[name] = added.id;
    }
    await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
    setOS('web');
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    return { app, ids };
  }
  const keyOf = (id: string) => (require('@/utils/profiles') as typeof import('@/utils/profiles')).scopedKeyFor(id, 'petFamily');

  test('a save waiting for its profile\'s lock is finished (under that profile\'s lock) before the switch happens, and the other profile is not written', async () => {
    const locks = makeLocks();
    const { app, ids } = await twoChildren(locks);
    await quiet(locks);
    const billyKey = keyOf(ids.Billy);
    const sarahKey = keyOf(ids.Sarah);
    const sarahBefore = await app.AsyncStorage.getItem(sarahKey);
    const base = app.family.getWalletBalance();
    const record = JSON.parse((await app.AsyncStorage.getItem(billyKey)) as string);
    const holder = locks.hold(`pp-tutorial-reward:${ids.Billy}`);
    F().addToWallet(1);
    let switched = false;
    const sw = app.profiles.switchProfile(ids.Sarah).then((r) => { switched = true; return r; });
    await settle();
    expect(switched).toBe(false); // the switch waits for Billy's save
    await app.AsyncStorage.setItem(billyKey, JSON.stringify({ ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' })); // Billy's claim from another tab
    holder.release();
    expect(await sw).toMatchObject({ ok: true });
    const billy = JSON.parse((await app.AsyncStorage.getItem(billyKey)) as string);
    expect(billy.tutorialRewardClaimedAt).toBe('2026-11-22T10:00:00.000Z'); // restored into Billy's own record
    expect(billy.wallet.pawTokens).toBe(base + 1 + 5);
    expect(await app.AsyncStorage.getItem(sarahKey)).toBe(sarahBefore); // nothing of Billy's reached Sarah's record
    await app.family.ensureFamilyLoaded();
    expect(F().hasClaimedTutorialReward()).toBe(false); // Sarah has not claimed
  });

  test('a guarded save that failed closed is remembered: the switch reports it unsaved, and once the lock works the retry (also guarded) restores the claim', async () => {
    const locks = makeLocks();
    const { app, ids } = await twoChildren(locks);
    await quiet(locks);
    const billyKey = keyOf(ids.Billy);
    const base = app.family.getWalletBalance();
    const record = JSON.parse((await app.AsyncStorage.getItem(billyKey)) as string);
    const claimed = { ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' };
    await app.AsyncStorage.setItem(billyKey, JSON.stringify(claimed));
    setNavigator({ locks: { request: jest.fn(async () => { throw new Error('SecurityError'); }) } });
    F().addToWallet(1);
    expect(await app.profiles.switchProfile(ids.Sarah)).toMatchObject({ ok: false, reason: 'unsaved-changes' }); // never dropped silently
    expect(JSON.parse((await app.AsyncStorage.getItem(billyKey)) as string)).toEqual(claimed); // and the claim was not overwritten
    setNavigator({ locks: locks.manager });
    expect(await app.profiles.switchProfile(ids.Sarah)).toMatchObject({ ok: true });
    const billy = JSON.parse((await app.AsyncStorage.getItem(billyKey)) as string);
    expect(billy.tutorialRewardClaimedAt).toBe('2026-11-22T10:00:00.000Z');
    expect(billy.wallet.pawTokens).toBe(base + 1 + 5);
  });
});
