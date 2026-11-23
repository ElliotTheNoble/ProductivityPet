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

// Phase 13g-1: the tutorial's starter-reward ENGINE. Five real Paw Tokens, once per profile; the credit and its claim marker are one write in the pet-family record; the history event has a
// fixed id and can be put back without paying again. Nothing in the app calls the engine yet (13g-3 does), and these tests are the only caller.
//
// STORAGE NOTES (what the tests below pin, and what they cannot):
//  - AsyncStorage keeps ONE value per key and a save replaces the whole value. The pet-family record is saved as a whole-record snapshot; writes inside one app run are queued in order.
//  - Inside one app run (one tab, one app process) the engine is exactly-once, including overlapping and repeated calls.
//  - Another tab or process of the same profile has its own in-memory copy and the app has no cross-tab lock or revision number (only Family Mode on the web takes a single-tab Web Lock).
//    The engine reads the stored record before crediting and does nothing if the marker is already there, which covers a claim made EARLIER in another tab. Two tabs claiming within the same
//    few milliseconds (between one tab's read and its write) are not excluded by this alone.
const T = () => require('@/utils/tutorial-reward') as typeof import('@/utils/tutorial-reward');
const F = () => require('@/utils/pet-family') as typeof import('@/utils/pet-family');
const FAMILY = '@ProductivityPet:petFamily';
const HISTORY = '@ProductivityPet:tokenEarnings';

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(async () => {
  for (let i = 0; i < 20; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve())); // let any queued save finish before the next test
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

async function boot(seed?: Record<string, unknown>, keep?: Map<string, string>) {
  const app = await loadApp(seed, keep);
  await app.profiles.ensureProfilesReady();
  await app.family.ensureFamilyLoaded();
  return app;
}
const stored = async (app: App, key = FAMILY) => {
  const raw = await app.AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
};
const events = async (app: App) => (await app.history.getTokenHistory()).events.filter((e) => e.source === 'tutorial-reward');
const earned = async (app: App) => app.history.sumTokens((await app.history.getTokenHistory()).events);
const wait = () => new Promise<void>((resolve) => setImmediate(() => resolve()));
const settle = async () => { for (let i = 0; i < 30; i += 1) await wait(); };
// Wraps the storage double's setItem (which is already a jest mock) so a test can make saving a key fail, or watch what is saved.
function watchSaves(app: App) {
  const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (key: string, value: string) => Promise<void>;
  const control = { failing: null as string | null, saved: [] as { key: string; value: string }[] };
  jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
    if (control.failing && key.includes(control.failing)) throw new Error('disk full');
    control.saved.push({ key, value });
    return realSet(key, value);
  }) as never);
  return control;
}

describe('the first claim', () => {
  test('adds exactly five, saves the five and the claim marker together, logs ONE Tutorial Reward event, and Tokens Earned rises by five', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const earnedBefore = await earned(app);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(app.family.getWalletBalance()).toBe(before + 5);
    expect(F().hasClaimedTutorialReward()).toBe(true);
    const record = await stored(app);
    expect(record.wallet.pawTokens).toBe(before + 5);
    expect(typeof record.tutorialRewardClaimedAt).toBe('string');
    expect(new Date(record.tutorialRewardClaimedAt).getTime()).toBeGreaterThan(0);
    const list = await events(app);
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: T().TUTORIAL_REWARD_EVENT_ID, amount: 5, source: 'tutorial-reward', refId: 'tutorial-starter' });
    expect(T().TUTORIAL_REWARD_EVENT_ID).toBe('tutorial:reward');
    expect(T().TUTORIAL_REWARD_EVENT_ID.startsWith('earn:')).toBe(false); // that prefix means a task payout in paw-tokens.ts
    expect(await earned(app)).toBe(earnedBefore + 5); // Lifetime Tokens Earned
  });

  test('the amount is exactly five and comes from one constant', () => {
    expect((require('@/utils/pet-family-config') as typeof import('@/utils/pet-family-config')).TUTORIAL_REWARD_TOKENS).toBe(5);
    expect(F().creditTutorialReward.length).toBe(0); // no amount parameter: it cannot be asked for more or less
  });

  test('the credit and the marker are never saved apart: every saved snapshot has both or neither', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    const watch = watchSaves(app);
    await T().claimTutorialReward();
    await settle();
    const snapshots = watch.saved.filter((s) => s.key === FAMILY).map((s) => JSON.parse(s.value));
    expect(snapshots.length).toBeGreaterThan(0);
    for (const snap of snapshots) {
      const hasMarker = typeof snap.tutorialRewardClaimedAt === 'string';
      const hasFive = snap.wallet.pawTokens === base + 5;
      expect([hasMarker, hasFive]).toEqual([hasFive, hasMarker]);
    }
    expect(snapshots.some((s) => typeof s.tutorialRewardClaimedAt === 'string')).toBe(true);
  });
});

describe('repeats, overlaps and retries never pay twice', () => {
  test('repeated claims: the first pays, every later one is "already"; the balance, the record and the history do not change again', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    expect(await T().claimTutorialReward()).toBe('paid');
    const marker = (await stored(app)).tutorialRewardClaimedAt;
    for (let i = 0; i < 4; i += 1) expect(await T().claimTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(before + 5);
    expect((await stored(app)).tutorialRewardClaimedAt).toBe(marker); // the original claim time is kept
    expect((await stored(app)).wallet.pawTokens).toBe(before + 5);
    expect(await events(app)).toHaveLength(1);
  });

  test('ten overlapping claims at once: exactly one pays, nine are "already", the wallet rises by five once', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const results = await Promise.all(Array.from({ length: 10 }, () => T().claimTutorialReward()));
    expect(results.filter((r) => r === 'paid')).toHaveLength(1);
    expect(results.filter((r) => r === 'already')).toHaveLength(9);
    expect(app.family.getWalletBalance()).toBe(before + 5);
    expect((await stored(app)).wallet.pawTokens).toBe(before + 5);
    expect(await events(app)).toHaveLength(1);
  });

  test('the credit function itself (without the history step) is exactly-once under overlap too', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const results = await Promise.all([F().creditTutorialReward(), F().creditTutorialReward(), F().creditTutorialReward()]);
    expect(results.sort()).toEqual(['already', 'already', 'paid']);
    expect(app.family.getWalletBalance()).toBe(before + 5);
  });
});

describe('failed saves', () => {
  test('if the save fails the claim is NOT reported paid and no history is written; asking again, once saving works, never adds a second five', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const watch = watchSaves(app);
    watch.failing = 'petFamily';
    expect(await T().claimTutorialReward()).toBe('failed');
    await settle();
    expect(await events(app)).toHaveLength(0); // nothing is logged for a claim that is not on storage
    expect(await stored(app)).not.toHaveProperty('tutorialRewardClaimedAt'); // storage never got the marker...
    expect((await stored(app)).wallet.pawTokens).toBe(before); // ...nor the five
    expect(app.family.getWalletBalance()).toBe(before + 5); // (in memory the credit stays WITH its marker)
    expect(F().hasClaimedTutorialReward()).toBe(true);
    watch.failing = null;
    expect(await T().claimTutorialReward()).toBe('already'); // saved now, and only now reported as claimed
    expect(app.family.getWalletBalance()).toBe(before + 5);
    expect((await stored(app)).wallet.pawTokens).toBe(before + 5);
    expect(typeof (await stored(app)).tutorialRewardClaimedAt).toBe('string');
    expect(await events(app)).toHaveLength(1); // and the history entry is added by that retry
  });

  test('a failed save followed by an ordinary save of anything else brings the claim to storage with its marker (never one without the other)', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const watch = watchSaves(app);
    watch.failing = 'petFamily';
    expect(await F().creditTutorialReward()).toBe('failed');
    watch.failing = null;
    F().addToWallet(1); // any later save of the record
    await settle();
    const record = await stored(app);
    expect(record.wallet.pawTokens).toBe(before + 6);
    expect(typeof record.tutorialRewardClaimedAt).toBe('string');
    expect(await F().creditTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(before + 6);
  });

  test('storage that cannot be READ: nothing can be verified, so nothing is credited', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const realGet = (app.AsyncStorage.getItem as jest.Mock).getMockImplementation() as (key: string) => Promise<string | null>;
    jest.spyOn(app.AsyncStorage, 'getItem').mockImplementation((async (key: string) => {
      if (key === FAMILY) throw new Error('unreadable');
      return realGet(key);
    }) as never);
    expect(await T().claimTutorialReward()).toBe('failed');
    expect(app.family.getWalletBalance()).toBe(before);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect(await events(app)).toHaveLength(0);
  });
});

describe('reloads', () => {
  test('after a successful claim the app reopens with the five, the marker and the history; claiming again pays nothing', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    await T().claimTutorialReward();
    await settle();
    const reopened = await boot(undefined, await app.dump());
    expect(reopened.family.getWalletBalance()).toBe(before + 5);
    expect(F().hasClaimedTutorialReward()).toBe(true);
    expect(await T().claimTutorialReward()).toBe('already');
    expect(reopened.family.getWalletBalance()).toBe(before + 5);
    expect(await events(reopened)).toHaveLength(1);
    expect(await earned(reopened)).toBe(5);
  });

  test('if the app closed before the save reached storage, the five and the marker are both gone, and a later claim pays the five once', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    const watch = watchSaves(app);
    watch.failing = 'petFamily';
    expect(await T().claimTutorialReward()).toBe('failed');
    const reopened = await boot(undefined, await app.dump()); // closed and reopened: only what reached storage remains
    expect(reopened.family.getWalletBalance()).toBe(before);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(reopened.family.getWalletBalance()).toBe(before + 5);
    expect(await T().claimTutorialReward()).toBe('already');
    expect(reopened.family.getWalletBalance()).toBe(before + 5);
  });

  test('a record with no marker (every save made before this feature) loads unchanged and unclaimed', async () => {
    const app = await boot();
    const record = await stored(app);
    expect(record).not.toHaveProperty('tutorialRewardClaimedAt');
    expect(F().hasClaimedTutorialReward()).toBe(false);
  });
});

describe('history repair', () => {
  test('a history entry lost after the credit is put back by the next claim, WITHOUT paying the wallet again, and Tokens Earned counts it once', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    await T().claimTutorialReward();
    await settle();
    // lose the history entry (an interruption between the two saves), keep the wallet record
    const dump = await app.dump();
    const history = JSON.parse(dump.get(HISTORY) as string);
    history.events = history.events.filter((e: { id: string }) => e.id !== T().TUTORIAL_REWARD_EVENT_ID);
    dump.set(HISTORY, JSON.stringify(history));
    const reopened = await boot(undefined, dump);
    expect(await events(reopened)).toHaveLength(0);
    expect(await earned(reopened)).toBe(0);
    expect(reopened.family.getWalletBalance()).toBe(before + 5);
    expect(await T().claimTutorialReward()).toBe('already'); // the credit is not repeated...
    expect(reopened.family.getWalletBalance()).toBe(before + 5);
    expect(await events(reopened)).toHaveLength(1); // ...but the entry is back
    expect(await earned(reopened)).toBe(5);
    await T().claimTutorialReward();
    expect(await events(reopened)).toHaveLength(1); // and never added twice
    expect((await stored(reopened)).wallet.pawTokens).toBe(before + 5);
  });

  test('the fixed id makes recording idempotent whatever calls it', async () => {
    const app = await boot();
    for (let i = 0; i < 3; i += 1) await app.history.recordTokenEarning({ id: T().TUTORIAL_REWARD_EVENT_ID, amount: 5, source: 'tutorial-reward' });
    expect(await events(app)).toHaveLength(1);
  });
});

describe('another tab or process of the same profile', () => {
  test('a claim already on storage (made by another tab) is seen: nothing is added or written, and this tab\'s stale copy cannot overwrite the newer record', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    // "tab B" claims and saves: the stored record now holds the five and the marker
    const record = await stored(app);
    const claimedByB = { ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' };
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify(claimedByB));
    const watch = watchSaves(app);
    expect(await F().creditTutorialReward()).toBe('already');
    expect(watch.saved.filter((s) => s.key === FAMILY)).toHaveLength(0); // nothing was written by the stale tab
    expect(await stored(app)).toEqual(claimedByB); // the other tab's record is exactly as it was left
    expect(app.family.getWalletBalance()).toBe(base); // this tab's copy is stale and untouched (it catches up on reload)
    const reopened = await boot(undefined, await app.dump());
    expect(reopened.family.getWalletBalance()).toBe(base + 5);
    expect(await T().claimTutorialReward()).toBe('already');
    expect(reopened.family.getWalletBalance()).toBe(base + 5);
  });

  test('a claim made by another tab WHILE this tab is reading is caught too (the stored record is checked after this tab\'s overlapping call settles)', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    const record = await stored(app);
    const realGet = (app.AsyncStorage.getItem as jest.Mock).getMockImplementation() as (key: string) => Promise<string | null>;
    let first = true;
    jest.spyOn(app.AsyncStorage, 'getItem').mockImplementation((async (key: string) => {
      const value = await realGet(key);
      if (key === FAMILY && first) {
        first = false; // the value this tab reads is the one the other tab has just saved
        return JSON.stringify({ ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' });
      }
      return value;
    }) as never);
    expect(await F().creditTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(base);
  });

  test('KNOWN LIMIT: the engine cannot see a claim another tab makes between this tab\'s read and its write (no lock or revision number exists in the storage layer)', async () => {
    // This documents the limit rather than hiding it: a whole-record snapshot save has no compare-and-swap. If both tabs started from the same balance the final record still holds one +5
    // (each saves base + 5 with the marker), but any OTHER change one tab made meanwhile is lost to the last writer, like every other save in the app.
    const app = await boot();
    const base = app.family.getWalletBalance();
    expect(await F().creditTutorialReward()).toBe('paid');
    const tabA = await stored(app);
    expect(tabA.wallet.pawTokens).toBe(base + 5);
    await app.AsyncStorage.setItem(FAMILY, JSON.stringify({ ...tabA })); // "tab B" saving its own snapshot of the same claim
    expect((await stored(app)).wallet.pawTokens).toBe(base + 5);
  });
});

describe('nothing is credited automatically in 13g-1', () => {
  test('loading the app, the family, the history and the tutorial credits nothing and logs nothing', async () => {
    const app = await boot();
    const before = app.family.getWalletBalance();
    await app.history.getTokenHistory();
    await (require('@/utils/tutorial') as typeof import('@/utils/tutorial')).ensureTutorial();
    (require('@/utils/tutorial') as typeof import('@/utils/tutorial')).startTutorial();
    (require('@/utils/tutorial') as typeof import('@/utils/tutorial')).finishTutorial();
    (require('@/utils/tutorial') as typeof import('@/utils/tutorial')).skipTutorial();
    await settle();
    expect(app.family.getWalletBalance()).toBe(before);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    expect(await events(app)).toHaveLength(0);
  });

  test('no source file other than the engine itself mentions the claim: the tutorial, its overlay and every screen are unchanged', () => {
    const fs = require('fs');
    const path = require('path');
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir) as string[]) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (/\.(ts|tsx)$/.test(name)) files.push(full);
      }
    };
    walk(path.resolve('src'));
    const users = files.filter((f) => /claimTutorialReward|creditTutorialReward|hasClaimedTutorialReward|tutorial-reward/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(process.cwd(), f).split(path.sep).join('/')).sort();
    expect(users).toEqual(['src/utils/pet-family-config.ts', 'src/utils/pet-family.ts', 'src/utils/tutorial-reward.ts', 'src/utils/token-history.ts', 'src/utils/child-activity-model.ts', 'src/components/child-activity-sections.tsx', 'src/components/tutorial-overlay.tsx', 'src/components/tutorial-reward-card.tsx'].sort()); // (13g-3: the overlay's Done-step collect button is the ONE caller; the card only draws it)
    // the other tutorial files do not know the engine
    for (const file of ['src/utils/tutorial.ts', 'src/utils/tutorial-steps.ts', 'src/components/tutorial-practice.tsx', 'src/components/replay-tutorial-card.tsx']) expect(fs.readFileSync(file, 'utf8')).not.toMatch(/TutorialReward|tutorial-reward/);
  });

  test('the tutorial is still the same 23 steps', () => {
    const steps = require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');
    expect(steps.TUTORIAL_LENGTH).toBe(23);
    expect(steps.TUTORIAL_STEPS.map((s) => s.id).slice(0, 6)).toEqual(['welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks']);
    expect(steps.TUTORIAL_STEPS[22].id).toBe('done');
  });
});

describe('existing wallets, rewards and history keep working beside it', () => {
  test('an existing balance is preserved (+5 on top), and a task payout and a household payout still pay exactly once next to the tutorial reward', async () => {
    const app = await boot();
    app.family.addToWallet(37); // an existing player's balance
    await settle();
    const start = app.family.getWalletBalance();
    // a completed task pays through the ordinary reconcile
    const task = { id: 't1', text: 'Read', category: 'Study', important: false, kind: 'task', date: '2026-11-20', completed: false } as never;
    await app.tokens.reconcilePawTokenEarnings([task]); // first sight of a task: recorded, nothing paid (as before)
    await app.tokens.reconcilePawTokenEarnings([{ ...(task as object), completed: true } as never]);
    const afterTask = app.family.getWalletBalance();
    expect(afterTask).toBeGreaterThan(start);
    expect(await app.tokens.awardHouseholdTaskReward('h1', 7)).toBe('paid');
    expect(await app.tokens.awardHouseholdTaskReward('h1', 7)).toBe('already');
    const afterHousehold = app.family.getWalletBalance();
    expect(afterHousehold).toBe(afterTask + 7);
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(await T().claimTutorialReward()).toBe('already');
    expect(app.family.getWalletBalance()).toBe(afterHousehold + 5);
    const record = await stored(app);
    expect(record.householdRewards).toEqual(['h1']); // the household marker is intact
    expect(typeof record.tutorialRewardClaimedAt).toBe('string');
    const history = (await app.history.getTokenHistory()).events;
    expect(history.filter((e) => e.id === 'earn:household:h1')).toHaveLength(1);
    expect(history.filter((e) => e.source === 'tutorial-reward')).toHaveLength(1);
    expect(app.history.sumTokens(history)).toBe(history.reduce((sum, e) => sum + e.amount, 0));
  });

  test('the new source has its own label in English and Spanish, and the history screen and the child activity totals know it', () => {
    const history = require('@/utils/token-history') as typeof import('@/utils/token-history');
    const i18n = require('@/i18n') as typeof import('@/i18n');
    expect(i18n.translate('en', 'thSrcTutorial' as never)).toBe('Tutorial Reward');
    expect(i18n.translate('es', 'thSrcTutorial' as never)).toBe('Recompensa del tutorial');
    expect(Object.keys(history.TOKEN_SOURCE_LABELS)).toContain('tutorial-reward');
    const model = require('@/utils/child-activity-model') as typeof import('@/utils/child-activity-model');
    expect(model.TOKEN_SOURCES).toContain('tutorial-reward');
    const event = { id: 'tutorial:reward', at: '2026-11-22T10:00:00.000Z', dateISO: '2026-11-22', amount: 5, source: 'tutorial-reward' as const };
    const taskEvent = { id: 'earn:a', at: '2026-11-22T10:00:00.000Z', dateISO: '2026-11-22', amount: 10, source: 'task' as const };
    const summary = model.buildTokenSummary([event, taskEvent], '2026-11-01T00:00:00.000Z');
    expect(summary.total).toBe(15);
    expect(summary.bySource).toEqual({ task: 10, appointment: 0, 'kitty-catch': 0, 'memory-match': 0, 'tutorial-reward': 5 });
    expect(history.sumTokens([event, taskEvent])).toBe(15);
  });

  test('a saved history containing the new source loads (it is recognised, not dropped)', async () => {
    const event = { id: 'tutorial:reward', at: '2026-11-22T10:00:00.000Z', dateISO: '2026-11-22', amount: 5, source: 'tutorial-reward', refId: 'tutorial-starter' };
    const app = await boot({ [HISTORY]: { startedAt: '2026-11-01T00:00:00.000Z', events: [event] } });
    expect((await app.history.getTokenHistory()).events).toHaveLength(1);
    expect(await earned(app)).toBe(5);
  });
});

describe('profiles: each has its own claim, and switching never moves or repeats it', () => {
  async function bootFamily() {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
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
    return { app, ids };
  }
  const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });
  const balance = async (app: App) => {
    await app.family.ensureFamilyLoaded();
    return app.family.getWalletBalance();
  };

  test('a claim in one profile credits only that profile\'s own wallet and history; another profile and Main are untouched and can claim for themselves', async () => {
    const { app, ids } = await bootFamily();
    const mainStart = await balance(app);
    await enter(app, ids.Billy);
    const billyStart = await balance(app);
    expect(await T().claimTutorialReward()).toBe('paid');
    expect(await balance(app)).toBe(billyStart + 5);
    expect((await app.history.getTokenHistory()).events.filter((e) => e.source === 'tutorial-reward')).toHaveLength(1);
    await settle();
    await enter(app, ids.Sarah);
    const sarahStart = await balance(app);
    expect(F().hasClaimedTutorialReward()).toBe(false); // Sarah has not claimed
    expect((await app.history.getTokenHistory()).events.filter((e) => e.source === 'tutorial-reward')).toHaveLength(0);
    expect(await T().claimTutorialReward()).toBe('paid'); // and her own claim works once
    expect(await T().claimTutorialReward()).toBe('already');
    expect(await balance(app)).toBe(sarahStart + 5);
    await settle();
    await enter(app, ids.Billy);
    expect(await balance(app)).toBe(billyStart + 5); // Billy is not paid again by Sarah's claim or by coming back
    expect(await T().claimTutorialReward()).toBe('already');
    expect(await balance(app)).toBe(billyStart + 5);
    expect(await app.AsyncStorage.getItem(`@ProductivityPet:p:${ids.Billy}:petFamily`)).toContain('tutorialRewardClaimedAt');
    expect(await app.AsyncStorage.getItem(`@ProductivityPet:p:${ids.Sarah}:petFamily`)).toContain('tutorialRewardClaimedAt');
    expect(JSON.parse((await app.AsyncStorage.getItem(FAMILY)) as string)).not.toHaveProperty('tutorialRewardClaimedAt'); // Main never claimed
    expect(JSON.parse((await app.AsyncStorage.getItem(FAMILY)) as string).wallet.pawTokens).toBe(mainStart);
  });

  test('switching profile while a claim is running: the claim finishes for the profile it started in (the switch waits for it) and the other profile is not paid', async () => {
    const { app, ids } = await bootFamily();
    await enter(app, ids.Billy);
    const billyStart = await balance(app);
    const claiming = T().claimTutorialReward(); // not awaited: the switch happens while it runs
    await enter(app, ids.Sarah);
    expect(await claiming).toBe('paid');
    const sarahStart = await balance(app);
    expect(F().hasClaimedTutorialReward()).toBe(false);
    await enter(app, ids.Billy);
    expect(await balance(app)).toBe(billyStart + 5);
    expect(sarahStart).toBeLessThan(billyStart + 5 + 1000);
    expect(F().hasClaimedTutorialReward()).toBe(true);
  });

  test('overlapping claims across a profile switch never pay either profile twice', async () => {
    const { app, ids } = await bootFamily();
    await enter(app, ids.Billy);
    const start = await balance(app);
    const first = T().claimTutorialReward();
    const second = T().claimTutorialReward();
    await enter(app, ids.Sarah);
    const results = await Promise.all([first, second]);
    expect(results.filter((r) => r === 'paid')).toHaveLength(1);
    await enter(app, ids.Billy);
    expect(await balance(app)).toBe(start + 5);
    await settle();
  });
});
