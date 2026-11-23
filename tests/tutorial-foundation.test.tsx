import { flush, loadApp } from './helpers';

// Phase 13f-1, the tutorial foundation: every step has a permanent id, saved progress is written with that id (record version 2) and old records are read safely,
// a screen can register a "reveal" that scrolls a target into view before the tutorial measures it, and the keyboard rules are pure and testable.
// (13f-1 added no visible step; 13f-2 later added three, so the tour is now 15 steps and the frozen original 12 are all still in it, in the same order.)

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

const P = '@ProductivityPet:';
const TUTORIAL_KEY = `${P}tutorial`;
const childKey = (id: string) => `${P}p:${id}:tutorial`;
const steps = () => require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');

describe('stable step ids', () => {
  test('every step has its own permanent id, and the frozen original 12 are all still in the tour, in their original order', () => {
    const { TUTORIAL_STEPS, TUTORIAL_LENGTH, LEGACY_V1_STEP_IDS } = steps();
    expect(TUTORIAL_LENGTH).toBe(23);
    const ids = TUTORIAL_STEPS.map((step) => step.id);
    expect(new Set(ids).size).toBe(ids.length); // no id is used twice
    expect(ids.every((id) => /^[a-z]+(-[a-z]+)*$/.test(id))).toBe(true);
    expect(Object.isFrozen(LEGACY_V1_STEP_IDS)).toBe(true);
    expect(LEGACY_V1_STEP_IDS).toEqual(['welcome', 'care', 'tasks-tab', 'tasks', 'rooms-tab', 'rooms', 'play', 'games', 'shop', 'stats-tab', 'stats', 'done']); // frozen: never edited
    expect(ids.filter((id) => LEGACY_V1_STEP_IDS.includes(id))).toEqual([...LEGACY_V1_STEP_IDS]); // same order
  });

  test('every id the original tour had is still a step of the tour (a step is never silently dropped)', () => {
    const { LEGACY_V1_STEP_IDS, stepIndexById } = steps();
    for (const id of LEGACY_V1_STEP_IDS) expect(stepIndexById(id)).toBeGreaterThanOrEqual(0);
    expect(stepIndexById('no-such-step')).toBe(-1);
    expect(stepIndexById(7)).toBe(-1);
    expect(stepIndexById(undefined)).toBe(-1);
  });

  // A pretend FUTURE tour: two steps were inserted (one before 'tasks', one before 'stats') and one was added at the end.
  const future = [
    'welcome', 'care', 'home-tabs', 'tasks-tab', 'tasks-add', 'tasks', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats', 'lifetime', 'stats-reflect', 'done',
  ].map((id) => ({ id }));

  test('a version 2 record goes to its step wherever it now sits', () => {
    const { resolveStepIndex } = steps();
    expect(resolveStepIndex({ step: 5, stepId: 'tasks' }, future)).toBe(5);
    expect(resolveStepIndex({ step: 3, stepId: 'shop' }, future)).toBe(11); // the saved position is stale: the id wins
    expect(resolveStepIndex({ step: 0, stepId: 'done' }, future)).toBe(16);
  });

  test('an old record (a position only) lands on the same step it was on, even when steps have been inserted since', () => {
    const { resolveStepIndex, LEGACY_V1_STEP_IDS } = steps();
    const expected: Record<string, number> = { welcome: 0, care: 1, 'tasks-tab': 3, tasks: 5, 'rooms-tab': 6, rooms: 7, play: 8, games: 9, shop: 11, 'stats-tab': 12, stats: 13, done: 16 };
    LEGACY_V1_STEP_IDS.forEach((id, position) => {
      expect(resolveStepIndex({ step: position }, future)).toBe(expected[id]);
    });
  });

  test('anything unusable stays inside the tour: an unknown id, a missing position, a damaged one', () => {
    const { resolveStepIndex } = steps();
    expect(resolveStepIndex({ step: 4, stepId: 'a-step-that-was-removed' }, future)).toBe(4);
    expect(resolveStepIndex({ step: 99, stepId: 'a-step-that-was-removed' }, future)).toBe(16);
    expect(resolveStepIndex({}, future)).toBe(0);
    expect(resolveStepIndex({ step: -3 }, future)).toBe(0);
    expect(resolveStepIndex({ step: 2.5 }, future)).toBeGreaterThanOrEqual(0);
    expect(resolveStepIndex({ step: 'x', stepId: 12 }, future)).toBe(0);
    expect(resolveStepIndex({ step: 40 }, future)).toBe(16); // beyond the original 12 positions: kept inside the tour
    expect(resolveStepIndex({ step: Number.NaN }, future)).toBe(0);
  });

  test('with today\'s tour an old position lands on the same step it was on (steps added since sit in between), and a version 2 record is read by its id', () => {
    const { resolveStepIndex, TUTORIAL_STEPS, LEGACY_V1_STEP_IDS } = steps();
    LEGACY_V1_STEP_IDS.forEach((id, position) => {
      expect(TUTORIAL_STEPS[resolveStepIndex({ step: position })].id).toBe(id);
    });
    const expected = { welcome: 0, care: 1, 'tasks-tab': 4, tasks: 5, 'rooms-tab': 7, rooms: 8, play: 9, games: 10, shop: 12, 'stats-tab': 13, stats: 14, done: 22 } as Record<string, number>;
    LEGACY_V1_STEP_IDS.forEach((id, position) => expect(resolveStepIndex({ step: position })).toBe(expected[id]));
    TUTORIAL_STEPS.forEach((step, index) => expect(resolveStepIndex({ step: index, stepId: step.id })).toBe(index));
  });
});

describe('saved progress: version 2 and the existing records', () => {
  async function boot(seed?: Record<string, unknown>, keep?: Map<string, string>) {
    const app = await loadApp(seed, keep);
    await app.profiles.ensureProfilesReady();
    const tutorial = require('@/utils/tutorial') as typeof import('@/utils/tutorial');
    return { app, tutorial, onboarding: app.onboarding };
  }
  const record = (status: string, step: number, extra: object = {}) => JSON.stringify({ version: 1, status, step, updatedAt: '2025-01-01T00:00:00.000Z', ...extra });

  test('a record written by the 12-step version (version 1, a position only) is read exactly as before: active resumes, completed and skipped stay', async () => {
    // (the position is read through the original 12 steps, so "done" (11) is now position 21 and "shop" (8) is position 11; only the welcome and care steps did not move)
    for (const [status, step, now] of [['active', 6, 9], ['active', 8, 12], ['completed', 11, 22], ['skipped', 3, 5]] as const) {
      const { tutorial } = await boot({ [`${P}petFamily`]: { version: 1, pets: [], selectedPetId: '' }, [TUTORIAL_KEY]: record(status, step) });
      expect(await tutorial.ensureTutorial()).toEqual({ status, step: now });
    }
  });

  test('reading an old record does not rewrite it: the stored text is byte for byte what it was until the player acts', async () => {
    const stored = record('active', 6);
    const { tutorial, app } = await boot({ [TUTORIAL_KEY]: stored });
    await tutorial.ensureTutorial();
    await flush();
    expect(await app.AsyncStorage.getItem(TUTORIAL_KEY)).toBe(stored);
  });

  test('the next save writes version 2 with the step id (and the position), and reading it back gives the same step', async () => {
    let { tutorial, app } = await boot({ [TUTORIAL_KEY]: record('active', 6) });
    await tutorial.ensureTutorial();
    tutorial.nextTutorialStep();
    await flush();
    const saved = JSON.parse((await app.AsyncStorage.getItem(TUTORIAL_KEY)) as string);
    expect(saved).toMatchObject({ version: 2, status: 'active', step: 10, stepId: 'games' }); // old position 6 ("play") is now 9, so the next step is "games" (10)
    expect(typeof saved.updatedAt).toBe('string');
    ({ tutorial, app } = await boot(undefined, await app.dump()));
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'active', step: 10 });
  });

  test('a version 2 record whose step id sits at a different position than its saved one resumes at the id', async () => {
    const { TUTORIAL_STEPS } = steps();
    const target = TUTORIAL_STEPS.findIndex((s) => s.id === 'shop');
    const { tutorial } = await boot({ [TUTORIAL_KEY]: JSON.stringify({ version: 2, status: 'active', step: 0, stepId: 'shop', updatedAt: 'x' }) });
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'active', step: target });
  });

  test('damaged records never restart or break anything: an unknown status or garbage is "no record", and an existing player is still not offered the tour', async () => {
    for (const raw of ['{"status":"weird","step":1}', 'not json', '[]', 'null', '{"version":2,"status":"active"}']) {
      const { tutorial, app } = await boot({ [`${P}petFamily`]: { version: 1, pets: [], selectedPetId: '' }, [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }], [TUTORIAL_KEY]: raw });
      const state = await tutorial.ensureTutorial();
      if (raw === '{"version":2,"status":"active"}') expect(state).toEqual({ status: 'active', step: 0 }); // a valid status with no position starts at step one
      else expect(state.status).toBe('none');
      await tutorial.reconsiderTutorialOffer();
      if (raw !== '{"version":2,"status":"active"}') expect(tutorial.getTutorial().status).toBe('none');
      expect(await app.AsyncStorage.getItem(`${P}tasks`)).not.toBeNull();
    }
  });

  test('an existing player with no record is not started automatically; completed and skipped players are not restarted by a reload or by reconsidering the offer', async () => {
    const existing = { [`${P}petFamily`]: { version: 1, pets: [], selectedPetId: '' }, [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }] };
    let { tutorial, app } = await boot(existing);
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'none', step: 0 });
    await tutorial.reconsiderTutorialOffer();
    expect(tutorial.getTutorial().status).toBe('none');
    expect(await app.AsyncStorage.getItem(TUTORIAL_KEY)).toBeNull();
    for (const status of ['completed', 'skipped'] as const) {
      ({ tutorial, app } = await boot({ ...existing, [TUTORIAL_KEY]: record(status, 11) }));
      expect((await tutorial.ensureTutorial()).status).toBe(status);
      await tutorial.reconsiderTutorialOffer();
      expect(tutorial.getTutorial().status).toBe(status);
      expect(await app.AsyncStorage.getItem(TUTORIAL_KEY)).toBe(record(status, 11));
    }
  });

  test('Replay still starts at step one from any state, writes version 2, and changes no other record', async () => {
    const family = { version: 1, pets: [], selectedPetId: '' };
    const { tutorial, app } = await boot({ [`${P}petFamily`]: family, [TUTORIAL_KEY]: record('completed', 11) });
    const before = await app.dump();
    await tutorial.ensureTutorial();
    tutorial.startTutorial();
    await flush();
    expect(tutorial.getTutorial()).toEqual({ status: 'active', step: 0 });
    const after = await app.dump();
    expect(JSON.parse(after.get(TUTORIAL_KEY) as string)).toMatchObject({ version: 2, status: 'active', step: 0, stepId: 'welcome' });
    for (const [key, value] of before) if (key !== TUTORIAL_KEY) expect(after.get(key)).toBe(value);
    for (const key of after.keys()) if (key !== TUTORIAL_KEY && !before.has(key)) expect(key).toMatch(/tutorialEpoch/);
  });

  test('each profile keeps its own record: a child\'s old record is read for that child only, the main player\'s is not touched', async () => {
    const { tutorial, app } = await boot({ [TUTORIAL_KEY]: record('completed', 11), [childKey('kid')]: record('active', 4) });
    await tutorial.ensureTutorial();
    expect(tutorial.getTutorial()).toEqual({ status: 'completed', step: 22 }); // (the old last step, now the last of 23)
    tutorial.startTutorial();
    await flush();
    expect(await app.AsyncStorage.getItem(childKey('kid'))).toBe(record('active', 4));
  });
});

describe('the reveal hook (a screen scrolls a target into view before the tutorial measures it)', () => {
  const targets = () => require('@/utils/tutorial-targets') as typeof import('@/utils/tutorial-targets');
  beforeEach(() => targets().resetTutorialTargets());

  test('a target with no reveal resolves at once, and a registered reveal runs and is awaited', async () => {
    const t = targets();
    expect(t.hasTutorialReveal('stats-main')).toBe(false);
    await expect(t.revealTutorialTarget('stats-main')).resolves.toBeUndefined();
    const order: string[] = [];
    t.registerTutorialReveal('stats-main', async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      order.push('scrolled');
    });
    expect(t.hasTutorialReveal('stats-main')).toBe(true);
    await t.revealTutorialTarget('stats-main');
    order.push('measured');
    expect(order).toEqual(['scrolled', 'measured']);
  });

  test('a reveal that throws, rejects or never answers cannot hold the tutorial up', async () => {
    jest.useFakeTimers();
    try {
      const t = targets();
      t.registerTutorialReveal('stats-main', () => {
        throw new Error('boom');
      });
      await expect(t.revealTutorialTarget('stats-main')).resolves.toBeUndefined();
      t.registerTutorialReveal('stats-main', () => Promise.reject(new Error('no')));
      await expect(t.revealTutorialTarget('stats-main')).resolves.toBeUndefined();
      t.registerTutorialReveal('stats-main', () => new Promise<void>(() => undefined)); // never answers
      let done = false;
      const pending = t.revealTutorialTarget('stats-main').then(() => {
        done = true;
      });
      await jest.advanceTimersByTimeAsync(t.REVEAL_TIMEOUT_MS - 1);
      expect(done).toBe(false);
      await jest.advanceTimersByTimeAsync(2);
      await pending;
      expect(done).toBe(true);
    } finally {
      jest.useRealTimers();
    }
  });

  test('a screen that leaves removes only its own reveal', () => {
    const t = targets();
    const first = jest.fn();
    const second = jest.fn();
    const removeFirst = t.registerTutorialReveal('stats-main', first);
    const removeSecond = t.registerTutorialReveal('stats-main', second); // the screen came back: the new one replaces the old
    removeFirst(); // the old screen's cleanup must not remove the new reveal
    expect(t.hasTutorialReveal('stats-main')).toBe(true);
    removeSecond();
    expect(t.hasTutorialReveal('stats-main')).toBe(false);
  });
});

describe('where to scroll so a highlighted item is fully on screen', () => {
  const { revealScrollTop } = require('@/utils/tutorial-layout') as typeof import('@/utils/tutorial-layout');
  const viewport = { top: 80, height: 500 }; // visible from y = 80 to 580

  test('an item that is already fully visible does not move the screen', () => {
    expect(revealScrollTop({ x: 0, y: 150, width: 300, height: 120 }, viewport, 340)).toBe(340);
  });

  test('an item below the visible part is scrolled up into view (its top edge ends up a margin below the top at most)', () => {
    const next = revealScrollTop({ x: 0, y: 700, width: 300, height: 120 }, viewport, 0);
    expect(next).toBe(700 + 120 - (580 - 12)); // its bottom edge sits a margin above the bottom
    expect(700 - next).toBeGreaterThanOrEqual(80 + 12);
  });

  test('an item above the visible part is scrolled down into view', () => {
    expect(revealScrollTop({ x: 0, y: 20, width: 300, height: 120 }, viewport, 400)).toBe(400 + 20 - (80 + 12));
  });

  test('an item taller than the visible part shows its top, and the scroll offset stays between 0 and the maximum', () => {
    expect(revealScrollTop({ x: 0, y: 700, width: 300, height: 900 }, viewport, 0)).toBe(700 - (80 + 12));
    expect(revealScrollTop({ x: 0, y: 5000, width: 300, height: 50 }, viewport, 0, 12, 1200)).toBe(1200);
    expect(revealScrollTop({ x: 0, y: -400, width: 300, height: 50 }, viewport, 100)).toBe(0);
  });
});

describe('keyboard rules (pure)', () => {
  const k = () => require('@/utils/tutorial-keyboard') as typeof import('@/utils/tutorial-keyboard');
  const info = { kind: 'info' as const, hasBack: true, asking: false };

  test('arrows move through information steps only, Left needs a previous step, Escape asks, a second Escape closes the question', () => {
    const { tutorialKeyAction } = k();
    expect(tutorialKeyAction({ key: 'ArrowRight' }, info)).toBe('next');
    expect(tutorialKeyAction({ key: 'ArrowLeft' }, info)).toBe('back');
    expect(tutorialKeyAction({ key: 'ArrowLeft' }, { ...info, hasBack: false })).toBeNull();
    expect(tutorialKeyAction({ key: 'ArrowRight' }, { ...info, kind: 'tap' })).toBeNull();
    expect(tutorialKeyAction({ key: 'ArrowLeft' }, { ...info, kind: 'tap' })).toBeNull();
    expect(tutorialKeyAction({ key: 'Escape' }, info)).toBe('ask-skip');
    expect(tutorialKeyAction({ key: 'Escape' }, { ...info, kind: 'tap' })).toBe('ask-skip');
    expect(tutorialKeyAction({ key: 'Escape' }, { ...info, asking: true })).toBe('close-ask');
    expect(tutorialKeyAction({ key: 'ArrowRight' }, { ...info, asking: true })).toBeNull(); // the question is answered with its buttons
    for (const key of ['Enter', ' ', 'ArrowUp', 'ArrowDown', 'a', 'Tab', 'Backspace']) expect(tutorialKeyAction({ key }, info)).toBeNull();
  });

  test('typing is never taken over, and browser shortcuts keep working', () => {
    const { tutorialKeyAction, isEditableTarget } = k();
    for (const tagName of ['INPUT', 'TEXTAREA', 'SELECT', 'input']) {
      expect(isEditableTarget({ tagName })).toBe(true);
      expect(tutorialKeyAction({ key: 'ArrowRight', target: { tagName } }, info)).toBeNull();
      expect(tutorialKeyAction({ key: 'Escape', target: { tagName } }, info)).toBeNull();
    }
    expect(isEditableTarget({ tagName: 'DIV', isContentEditable: true })).toBe(true);
    expect(isEditableTarget({ tagName: 'DIV', getAttribute: (n: string) => (n === 'contenteditable' ? 'true' : null) })).toBe(true);
    expect(isEditableTarget({ tagName: 'BUTTON' })).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    for (const mod of ['altKey', 'ctrlKey', 'metaKey']) expect(tutorialKeyAction({ key: 'ArrowRight', [mod]: true }, info)).toBeNull();
  });

  test('Tab wraps inside the tutorial, in both directions, and comes back from outside', () => {
    const { nextFocusIndex } = k();
    expect(nextFocusIndex(3, 0, false)).toBe(1);
    expect(nextFocusIndex(3, 2, false)).toBe(0);
    expect(nextFocusIndex(3, 0, true)).toBe(2);
    expect(nextFocusIndex(3, 1, true)).toBe(0);
    expect(nextFocusIndex(3, -1, false)).toBe(0); // the focus was behind the dim layer
    expect(nextFocusIndex(3, -1, true)).toBe(2);
    expect(nextFocusIndex(0, -1, false)).toBeNull();
  });

  test('only visible, enabled controls count as focusable', () => {
    const { focusableWithin } = k();
    const node = (attrs: Record<string, string | null>, disabled = false) => ({ disabled, getAttribute: (n: string) => attrs[n] ?? null });
    const root = { querySelectorAll: () => [node({}), node({ 'aria-hidden': 'true' }), node({ tabindex: '-1' }), node({}, true), node({ tabindex: '0' })] };
    expect(focusableWithin(root)).toHaveLength(2);
    expect(focusableWithin(null)).toEqual([]);
    expect(focusableWithin({})).toEqual([]);
  });
});
