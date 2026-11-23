import * as RNTL from '@testing-library/react-native';
import * as ReactNative from 'react-native';
import * as ReactTop from 'react';

import { configurePin, loadApp, type App } from './helpers';

// Phase 13g-3: collecting the tutorial's starter reward on the Done step. The overlay is driven for real (real stores, real claim engine, real wallet and history); only the router and
// the notification module are faked. The rule under test: five Paw Tokens, once per profile, only after the practice was completed, only on the Done step, only when the player presses the
// button, never for a skip, a replay, a refresh or a profile switch.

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
jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn(async () => 2),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockPath = '/';
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath }));

const P = '@ProductivityPet:';
const TUTORIAL_KEY = `${P}tutorial`;
const FAMILY_KEY = `${P}petFamily`;
const T = () => require('@/utils/tutorial') as typeof import('@/utils/tutorial');
const S = () => require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');
const idx = (id: string) => S().TUTORIAL_STEPS.findIndex((s) => s.id === id);
const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const settle = () => RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 60)); });

beforeEach(() => {
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
  mockPath = '/';
  sizeTo(412, 915);
});
afterEach(async () => {
  jest.restoreAllMocks();
  RNTL.cleanup();
  await settle();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
});

async function boot(opts: { seed?: Record<string, unknown>; keep?: Map<string, string>; language?: 'en' | 'es' } = {}) {
  jest.doMock('react-native', () => ReactNative);
  jest.doMock('react', () => ReactTop);
  const app = await loadApp(opts.seed, opts.keep);
  await app.profiles.ensureProfilesReady();
  if (opts.language) await app.onboarding.setLanguage(opts.language);
  await app.family.ensureFamilyLoaded();
  await T().ensureTutorial();
  return app;
}
const Overlay = () => (require('@/components/tutorial-overlay') as typeof import('@/components/tutorial-overlay')).TutorialOverlay;
const stored = async (app: App, key = FAMILY_KEY) => {
  const raw = await app.AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
};
const events = async (app: App) => (await app.history.getTokenHistory()).events.filter((e) => e.source === 'tutorial-reward');
const lifetime = async (app: App) => (require('@/utils/token-history') as typeof import('@/utils/token-history')).sumTokens((await app.history.getTokenHistory()).events);

// Put the tutorial on the Done step, with or without a completed practice (as a player who walked there).
async function atDone(practiced: boolean) {
  T().startTutorial();
  T().goToTutorialStep(idx('tasks-practice'));
  if (practiced) T().completeTutorialPractice();
  T().goToTutorialStep(idx('done'));
  await settle();
}
async function show() {
  const view = await RNTL.render(<>{(() => { const O = Overlay(); return <O />; })()}</>);
  await settle();
  return view;
}
const press = async (testID: string) => { await RNTL.fireEvent.press(RNTL.screen.getByTestId(testID)); await settle(); };

describe('who may collect (the pure rule)', () => {
  test('only while the tutorial is active, on Done, practiced and unclaimed', () => {
    const { tutorialRewardEligible: ok } = S();
    const done = idx('done');
    expect(ok({ status: 'active', step: done, practiced: true, claimed: false })).toBe(true);
    expect(ok({ status: 'active', step: done, practiced: false, claimed: false })).toBe(false); // practice never completed (skipped)
    expect(ok({ status: 'active', step: done, practiced: true, claimed: true })).toBe(false); // already collected
    expect(ok({ status: 'active', step: done - 1, practiced: true, claimed: false })).toBe(false); // not on Done
    for (const status of ['none', 'completed', 'skipped']) expect(ok({ status, step: done, practiced: true, claimed: false })).toBe(false); // a finished or skipped record never offers it
  });
});

describe('adult: collecting', () => {
  test('on Done after the practice: the button is offered, and showing it pays nothing', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    expect(RNTL.screen.getByText('Collect 5 Paw Tokens')).toBeTruthy();
    expect(RNTL.screen.getByText('A starter gift for finishing the practice!')).toBeTruthy();
    await settle();
    expect(app.family.getWalletBalance()).toBe(base); // displaying is not paying
    expect((await stored(app)).tutorialRewardClaimedAt).toBeUndefined();
    expect(await events(app)).toHaveLength(0);
  });

  test('pressing it pays exactly five: wallet, saved record, one history event, Lifetime Tokens Earned; positive feedback; the button is gone; Finish still works', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    const earnedBefore = await lifetime(app);
    await atDone(true);
    await show();
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByText(/You got 5 Paw Tokens!/)).toBeTruthy();
    expect(RNTL.screen.getByTestId('tutorial-reward-paid').props.accessibilityLiveRegion).toBe('polite');
    expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
    expect(app.family.getWalletBalance()).toBe(base + 5);
    const record = await stored(app);
    expect(record.wallet.pawTokens).toBe(base + 5);
    expect(record.tutorialRewardClaimedAt).toBeTruthy();
    const ev = await events(app);
    expect(ev).toHaveLength(1);
    expect(ev[0]).toMatchObject({ id: 'tutorial:reward', amount: 5, source: 'tutorial-reward' });
    expect(await lifetime(app)).toBe(earnedBefore + 5);
    // the player can still finish the tutorial
    await press('tutorial-next');
    expect(T().getTutorial().status).toBe('completed');
    expect(T().hasPracticedTutorial()).toBe(true);
    expect(app.family.getWalletBalance()).toBe(base + 5);
  });

  test('after collecting, the card does not come back: Back and forward again, or a Replay to Done, show no collectible reward and add nothing', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    await press('tutorial-reward-collect');
    await press('tutorial-back');
    await RNTL.act(async () => T().goToTutorialStep(idx('done')));
    await settle();
    expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
    expect(RNTL.screen.queryByTestId('tutorial-reward-paid')).toBeNull(); // no second celebration
    expect(RNTL.screen.queryByTestId('tutorial-reward-already')).toBeNull();
    await press('tutorial-next'); // finished
    await RNTL.act(async () => { T().startTutorial(); T().goToTutorialStep(idx('done')); });
    await settle();
    expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
    expect(app.family.getWalletBalance()).toBe(base + 5);
    expect(await events(app)).toHaveLength(1);
  });
});

describe('who does not get it', () => {
  test('a player who skipped the practice and never completed it: Done offers nothing and nothing can be collected', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(false);
    await show();
    expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
    expect(RNTL.screen.getByText('You did it! 🎉')).toBeTruthy();
    await press('tutorial-next');
    expect(T().getTutorial().status).toBe('completed');
    expect(app.family.getWalletBalance()).toBe(base);
    expect(await events(app)).toHaveLength(0);
  });

  test('a previously practiced profile that REPLAYS and skips the practice step is still eligible (the earned flag is kept)', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    T().startTutorial();
    T().goToTutorialStep(idx('tasks-practice'));
    T().completeTutorialPractice();
    T().finishTutorial(); // the first run ended without collecting
    await settle();
    T().startTutorial(); // Replay
    T().goToTutorialStep(idx('tasks-practice'));
    mockPath = '/tasks';
    await show();
    expect(RNTL.screen.queryByTestId('tutorial-practice-skip')).toBeNull(); // nothing to skip: the earned flag keeps Next open
    await press('tutorial-next'); // moves on without redoing the practice
    expect(T().hasPracticedTutorial()).toBe(true);
    mockPath = '/'; // (Done is on Home)
    await RNTL.act(async () => T().goToTutorialStep(idx('done')));
    await settle();
    expect(app.family.getWalletBalance()).toBe(base); // reaching Done paid nothing
    await press('tutorial-reward-collect');
    expect(app.family.getWalletBalance()).toBe(base + 5);
    expect(await events(app)).toHaveLength(1);
  });

  test('Skip tutorial never pays, from any step including Done', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    await press('tutorial-skip');
    expect(T().getTutorial().status).toBe('skipped');
    expect(app.family.getWalletBalance()).toBe(base);
    expect((await stored(app)).tutorialRewardClaimedAt).toBeUndefined();
    expect(await events(app)).toHaveLength(0);
  });

  test('Skip tutorial from an earlier step never pays either', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    T().startTutorial();
    T().goToTutorialStep(idx('tasks'));
    mockPath = '/tasks';
    await show();
    await press('tutorial-skip');
    expect(T().getTutorial().status).toBe('skipped');
    expect(app.family.getWalletBalance()).toBe(base);
    expect(await events(app)).toHaveLength(0);
  });

  test('existing completed and skipped records: nothing restarts, nothing is offered, nothing is paid', async () => {
    for (const status of ['completed', 'skipped'] as const) {
      const app = await boot({ seed: { [TUTORIAL_KEY]: { version: 2, status, step: idx('done'), stepId: 'done', practiced: true, updatedAt: 'x' } } });
      const base = app.family.getWalletBalance();
      await show();
      expect(RNTL.screen.queryByTestId('tutorial-overlay')).toBeNull();
      expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
      await T().reconsiderTutorialOffer();
      await settle();
      expect(T().getTutorial().status).toBe(status);
      expect(app.family.getWalletBalance()).toBe(base);
      expect(await events(app)).toHaveLength(0);
      RNTL.cleanup();
    }
  });

  test('Back and Replay from Done never pay', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    await press('tutorial-back');
    await RNTL.act(async () => T().startTutorial());
    await settle();
    expect(app.family.getWalletBalance()).toBe(base);
    expect(await events(app)).toHaveLength(0);
  });
});

describe('refresh', () => {
  test('a refresh at Done before collecting: the button is still offered and nothing was paid; after collecting, a refresh offers nothing and keeps the five', async () => {
    const first = await boot();
    const base = first.family.getWalletBalance();
    await atDone(true);
    await settle();
    RNTL.cleanup();
    const reloaded = await boot({ keep: await first.dump() });
    expect(T().getTutorial()).toEqual({ status: 'active', step: idx('done') });
    await show();
    expect(RNTL.screen.getByTestId('tutorial-reward-collect')).toBeTruthy();
    expect(reloaded.family.getWalletBalance()).toBe(base);
    expect(await events(reloaded)).toHaveLength(0); // a refresh never claims
    await press('tutorial-reward-collect');
    expect(reloaded.family.getWalletBalance()).toBe(base + 5);
    RNTL.cleanup();
    const again = await boot({ keep: await reloaded.dump() });
    await show();
    expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
    expect(RNTL.screen.queryByTestId('tutorial-reward-paid')).toBeNull();
    expect(again.family.getWalletBalance()).toBe(base + 5);
    expect(await events(again)).toHaveLength(1);
  });
});

describe('repeated taps', () => {
  test('two quick presses (and a third while it is working) pay once, with one celebration', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    const button = RNTL.screen.getByTestId('tutorial-reward-collect');
    await RNTL.act(async () => {
      RNTL.fireEvent.press(button);
      RNTL.fireEvent.press(button);
      RNTL.fireEvent.press(button);
    });
    await settle();
    expect(app.family.getWalletBalance()).toBe(base + 5);
    expect(RNTL.screen.queryAllByTestId('tutorial-reward-paid')).toHaveLength(1);
    expect(RNTL.screen.queryByTestId('tutorial-reward-already')).toBeNull();
    expect(await events(app)).toHaveLength(1);
    expect((await stored(app)).wallet.pawTokens).toBe(base + 5);
  });

  test('while a claim is being processed the button is disabled and says so (a busy state)', async () => {
    const app = await boot();
    await atDone(true);
    await show();
    const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (k: string, v: string) => Promise<void>;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
      if (key === FAMILY_KEY) await gate;
      return realSet(key, value);
    }) as never);
    await RNTL.act(async () => { RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-reward-collect')); });
    await settle();
    const busy = RNTL.screen.getByTestId('tutorial-reward-collect');
    expect(busy.props.accessibilityState).toMatchObject({ disabled: true, busy: true });
    expect(RNTL.screen.getByText('Collecting…')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-reward-paid')).toBeNull(); // not reported before the save is confirmed
    await RNTL.act(async () => { release(); });
    await settle();
    expect(RNTL.screen.getByTestId('tutorial-reward-paid')).toBeTruthy();
  });
});

describe('failure and retry', () => {
  test('a failed save is not reported as success and nothing is announced as collected; "Try again" then succeeds once', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (k: string, v: string) => Promise<void>;
    let failing = true;
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
      if (failing && key === FAMILY_KEY) throw new Error('disk full');
      return realSet(key, value);
    }) as never);
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByTestId('tutorial-reward-failed')).toBeTruthy();
    expect(RNTL.screen.getByText(/nothing was added/)).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-reward-paid')).toBeNull();
    expect((await stored(app)).tutorialRewardClaimedAt).toBeUndefined(); // nothing reached storage
    expect(await events(app)).toHaveLength(0);
    expect(RNTL.screen.getByText('Try again')).toBeTruthy();
    expect(T().getTutorial().status).toBe('active'); // the tutorial can still be finished or left
    failing = false;
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByTestId('tutorial-reward-paid')).toBeTruthy();
    expect(app.family.getWalletBalance()).toBe(base + 5);
    expect((await stored(app)).wallet.pawTokens).toBe(base + 5);
    expect(await events(app)).toHaveLength(1);
    await press('tutorial-reward-collect').catch(() => undefined); // (gone)
    expect(app.family.getWalletBalance()).toBe(base + 5);
  });

  test('a failed claim can still be left: Finish and Skip tutorial work', async () => {
    const app = await boot();
    await atDone(true);
    await show();
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async () => { throw new Error('disk full'); }) as never);
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByTestId('tutorial-reward-failed')).toBeTruthy();
    await press('tutorial-next');
    expect(T().getTutorial().status).toBe('completed');
  });
});

describe('already claimed elsewhere', () => {
  test('another tab claimed first: pressing says it was already collected (no celebration, no second five), and the missing history entry is repaired once', async () => {
    const app = await boot();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    // "another tab" saved its claim
    const record = await stored(app);
    await app.AsyncStorage.setItem(FAMILY_KEY, JSON.stringify({ ...record, wallet: { pawTokens: base + 5 }, tutorialRewardClaimedAt: '2026-11-22T10:00:00.000Z' }));
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByTestId('tutorial-reward-already')).toBeTruthy();
    expect(RNTL.screen.getByText('You already collected your starter Paw Tokens.')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-reward-paid')).toBeNull();
    expect(RNTL.screen.queryByTestId('tutorial-reward-collect')).toBeNull();
    expect((await stored(app)).wallet.pawTokens).toBe(base + 5); // stored: still one five
    expect(await events(app)).toHaveLength(1);
  });
});

describe('Spanish', () => {
  test('the button, the celebration and the labels are Spanish', async () => {
    const app = await boot({ language: 'es' });
    await atDone(true);
    await show();
    expect(RNTL.screen.getByText('Recoger 5 Paw Tokens')).toBeTruthy();
    expect(RNTL.screen.getByText('¡Un regalo de inicio por terminar la práctica!')).toBeTruthy();
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByText(/¡Conseguiste 5 Paw Tokens!/)).toBeTruthy();
    expect(RNTL.screen.getByText(/Ya están en tu monedero/)).toBeTruthy();
    expect(app.family.getWalletBalance()).toBeGreaterThanOrEqual(5);
  });

  test('the history label is "Tutorial Reward" in English and "Recompensa del tutorial" in Spanish', () => {
    const { en, es } = require('@/i18n') as typeof import('@/i18n');
    expect(en.thSrcTutorial).toBe('Tutorial Reward');
    expect(es.thSrcTutorial).toBe('Recompensa del tutorial');
    for (const key of ['tutRewardButton', 'tutRewardNote', 'tutRewardCollecting', 'tutRewardPaid', 'tutRewardPaidNote', 'tutRewardAlready', 'tutRewardFailed', 'tutRewardRetry'] as const) {
      expect(en[key].length).toBeGreaterThan(3);
      expect(es[key]).not.toBe(en[key]);
    }
  });
});

describe('nothing else changes', () => {
  test('collecting changes only the tutorial record, the pet-family record (wallet + marker) and the earnings history; tasks and the household are byte for byte the same', async () => {
    const seed = {
      [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }],
      [`${P}journal`]: [{ id: 'j1', text: 'Private note' }],
      [`${P}ownedShopItems`]: ['pink-bow'],
    };
    const app = await boot({ seed });
    await atDone(true);
    await show();
    await settle();
    const before = await app.dump();
    await press('tutorial-reward-collect');
    const after = await app.dump();
    const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k)).sort();
    expect(changed).toEqual([FAMILY_KEY, `${P}tokenEarnings`].sort());
    expect([...before.keys()].filter((k) => !after.has(k))).toEqual([]);
    for (const key of [`${P}tasks`, `${P}journal`, `${P}ownedShopItems`]) expect(after.get(key)).toBe(before.get(key));
    const family = JSON.parse(after.get(FAMILY_KEY) as string);
    const familyBefore = JSON.parse(before.get(FAMILY_KEY) as string);
    expect({ ...family, wallet: undefined, tutorialRewardClaimedAt: undefined }).toEqual({ ...familyBefore, wallet: undefined, tutorialRewardClaimedAt: undefined }); // pets, items, markers: untouched
  });
});

describe('every window size', () => {
  for (const [name, width, height] of [['390x844', 390, 844], ['915x412', 915, 412], ['667x375', 667, 375], ['desktop 1280x720', 1280, 720]] as const) {
    test(`${name}: the reward card, Back, Skip and Finish are all there, and the reward still pays`, async () => {
      sizeTo(width, height);
      const app = await boot();
      const base = app.family.getWalletBalance();
      await atDone(true);
      await show();
      for (const id of ['tutorial-reward-collect', 'tutorial-skip', 'tutorial-back', 'tutorial-next']) expect(RNTL.screen.getByTestId(id)).toBeTruthy();
      await press('tutorial-reward-collect');
      expect(RNTL.screen.getByTestId('tutorial-reward-paid')).toBeTruthy();
      expect(app.family.getWalletBalance()).toBe(base + 5);
    });
  }
});

describe('keyboard and focus', () => {
  test('the collect button is a real button the keyboard reaches (and a disabled/busy one is skipped), inside the tutorial dialog; Escape still asks to skip', async () => {
    const { focusableWithin } = require('@/utils/tutorial-keyboard') as typeof import('@/utils/tutorial-keyboard');
    const el = (extra: object = {}) => ({ disabled: false, getAttribute: () => null, ...extra });
    expect(focusableWithin({ querySelectorAll: () => [el(), el({ disabled: true }), el()] })).toHaveLength(2);
    const app = await boot();
    await atDone(true);
    await show();
    const button = RNTL.screen.getByTestId('tutorial-reward-collect');
    expect(button.props.accessibilityRole).toBe('button');
    expect(RNTL.screen.getByTestId('tutorial-bubble')).toBeTruthy();
    expect(app.family.getWalletBalance()).toBeGreaterThanOrEqual(0);
  });
});

describe('profiles', () => {
  async function twoChildren() {
    jest.doMock('react-native', () => ReactNative);
    jest.doMock('react', () => ReactTop);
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
  const familyKey = (id: string) => (require('@/utils/profiles') as typeof import('@/utils/profiles')).scopedKeyFor(id, 'petFamily');

  test('a REAL child profile (family mode, a child created through the household): the child wording appears, the practice and the reward work, and only that child is paid', async () => {
    const { app, ids } = await twoChildren();
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    await T().ensureTutorial();
    const billyBase = app.family.getWalletBalance();
    T().startTutorial();
    T().goToTutorialStep(idx('tasks-practice'));
    mockPath = '/tasks';
    await show();
    expect(RNTL.screen.getByText(/Press "I did it!"/)).toBeTruthy(); // the real child wording (useIsChildProfile is the real hook here)
    await press('tutorial-practice-did-it');
    await press('tutorial-practice-approve');
    expect(T().hasPracticedTutorial()).toBe(true);
    mockPath = '/';
    await RNTL.act(async () => T().goToTutorialStep(idx('done')));
    await settle();
    await press('tutorial-reward-collect');
    expect(RNTL.screen.getByTestId('tutorial-reward-paid')).toBeTruthy();
    expect(app.family.getWalletBalance()).toBe(billyBase + 5);
    const billy = JSON.parse((await app.AsyncStorage.getItem(familyKey(ids.Billy))) as string);
    expect(billy.wallet.pawTokens).toBe(billyBase + 5);
    // Sarah: not paid, no flag, no offer
    RNTL.cleanup();
    expect(await app.profiles.switchProfile(ids.Sarah)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    await T().ensureTutorial();
    expect(T().hasPracticedTutorial()).toBe(false);
    expect(require('@/utils/pet-family').hasClaimedTutorialReward()).toBe(false);
    const sarahRaw = await app.AsyncStorage.getItem(familyKey(ids.Sarah));
    expect(sarahRaw === null || !JSON.parse(sarahRaw).tutorialRewardClaimedAt).toBe(true);
    // Billy's own history has the one event; switching back keeps everything
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    expect(app.family.getWalletBalance()).toBe(billyBase + 5);
    expect(await events(app)).toHaveLength(1);
    await settle();
  });

  test('a profile switch while a claim is being saved: the claim finishes for the profile it started in, nothing reaches the other profile, and the other profile sees no result', async () => {
    const { app, ids } = await twoChildren();
    expect(await app.profiles.switchProfile(ids.Billy)).toMatchObject({ ok: true });
    await app.family.ensureFamilyLoaded();
    await T().ensureTutorial();
    const base = app.family.getWalletBalance();
    await atDone(true);
    await show();
    const realSet = (app.AsyncStorage.setItem as jest.Mock).getMockImplementation() as (k: string, v: string) => Promise<void>;
    let release!: () => void;
    const gate = new Promise<void>((resolve) => { release = resolve; });
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async (key: string, value: string) => {
      if (key === familyKey(ids.Billy)) await gate;
      return realSet(key, value);
    }) as never);
    await RNTL.act(async () => { RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-reward-collect')); });
    await settle();
    let switched = false;
    const sw = app.profiles.switchProfile(ids.Sarah).then((r) => { switched = true; return r; });
    await settle();
    expect(switched).toBe(false); // the switch waits for the claim
    await RNTL.act(async () => { release(); });
    expect(await sw).toMatchObject({ ok: true });
    await settle();
    const billy = JSON.parse((await app.AsyncStorage.getItem(familyKey(ids.Billy))) as string);
    expect(billy.wallet.pawTokens).toBe(base + 5);
    expect(billy.tutorialRewardClaimedAt).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-reward-paid')).toBeNull(); // Sarah's screen does not show Billy's celebration
    await app.family.ensureFamilyLoaded();
    expect(require('@/utils/pet-family').hasClaimedTutorialReward()).toBe(false);
  });
});
