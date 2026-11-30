

import { flush, loadApp } from './helpers';


// The first-time tutorial: the geometry (the message never covers the highlighted control at real Samsung sizes), the flow across real routes, the
// saved progress per profile, who gets it automatically, replay without any data change, and the overlay itself (hotspot navigation, fallback, Skip).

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

// ---------------------------------------------------------------------------------------------------------
describe('geometry', () => {
  const layout = require('@/utils/tutorial-layout') as typeof import('@/utils/tutorial-layout');
  // Real Samsung window sizes, portrait and landscape, with typical system bars.
  const windows: { name: string; win: { width: number; height: number }; insets: { top: number; bottom: number; left: number; right: number } }[] = [
    { name: '360 x 780 portrait', win: { width: 360, height: 780 }, insets: { top: 28, bottom: 24, left: 0, right: 0 } },
    { name: '412 x 915 portrait', win: { width: 412, height: 915 }, insets: { top: 32, bottom: 28, left: 0, right: 0 } },
    { name: '780 x 360 landscape', win: { width: 780, height: 360 }, insets: { top: 24, bottom: 0, left: 0, right: 48 } },
    { name: '915 x 412 landscape', win: { width: 915, height: 412 }, insets: { top: 24, bottom: 0, left: 0, right: 48 } },
    { name: '667 x 375 landscape', win: { width: 667, height: 375 }, insets: { top: 24, bottom: 0, left: 0, right: 48 } },
  ];
  const BUBBLE = { width: 300, height: 190 };

  test('the message never covers a small highlighted control (a tab, a button) and stays inside the safe area', () => {
    for (const { name, win, insets } of windows) {
      // tab-sized controls along the top, a care button low on the screen, and one at the right edge
      const targets = [
        { x: 120, y: insets.top + 6, width: 80, height: 36 },
        { x: win.width / 2 - 40, y: win.height - insets.bottom - 90, width: 80, height: 44 },
        { x: win.width - insets.right - 100, y: insets.top + 50, width: 80, height: 40 },
      ];
      for (const target of targets) {
        const hole = layout.spotlightRect(target, win);
        const placed = layout.placeBubble(hole, win, insets, BUBBLE);
        expect([name, placed.overlaps]).toEqual([name, false]);
        expect(placed.left).toBeGreaterThanOrEqual(insets.left);
        expect(placed.left + BUBBLE.width).toBeLessThanOrEqual(win.width - insets.right);
        expect(placed.top).toBeGreaterThanOrEqual(insets.top);
        expect(placed.top + BUBBLE.height).toBeLessThanOrEqual(win.height - insets.bottom);
        expect(placed.arrow).not.toBeNull();
      }
    }
  });

  test('the arrow sits between the message and the control and points at it', () => {
    const win = { width: 412, height: 915 };
    const insets = { top: 32, bottom: 28, left: 0, right: 0 };
    const hole = layout.spotlightRect({ x: 150, y: 60, width: 100, height: 40 }, win);
    const below = layout.placeBubble(hole, win, insets, { width: 300, height: 190 });
    expect(below.side).toBe('below');
    expect(below.arrow?.direction).toBe('up');
    expect(below.arrow!.top).toBeGreaterThanOrEqual(hole.y + hole.height);
    expect(below.top).toBeGreaterThanOrEqual(below.arrow!.top + layout.ARROW_SIZE);
    const low = layout.spotlightRect({ x: 150, y: 800, width: 100, height: 44 }, win);
    const above = layout.placeBubble(low, win, insets, { width: 300, height: 190 });
    expect(above.side).toBe('above');
    expect(above.arrow?.direction).toBe('down');
  });

  test('a large highlighted area on a short landscape screen (Rooms, mini-games): the message never covers it; the area is trimmed on the message side and stays visible', () => {
    const shortWindows = windows.filter((w) => w.win.width > w.win.height);
    for (const { name, win, insets } of shortWindows) {
      // a row of cards across most of the screen, just under the header (what the Rooms and mini-games steps highlight)
      const target = { x: 16, y: insets.top + 70, width: win.width - insets.right - 40, height: 190 };
      const hole = layout.spotlightRect(target, win, 0.5);
      const compactBubble = { width: 380, height: 140 };
      const result = layout.placeBubbleAvoiding(hole, win, insets, compactBubble);
      const p = result.placement;
      const bubbleBox = { x: p.left, y: p.top, width: compactBubble.width, height: compactBubble.height };
      expect([name, p.overlaps]).toEqual([name, false]);
      if (result.hole) {
        const h = result.hole;
        const apart = bubbleBox.x + bubbleBox.width <= h.x || h.x + h.width <= bubbleBox.x || bubbleBox.y + bubbleBox.height <= h.y || h.y + h.height <= bubbleBox.y;
        expect([name, apart]).toEqual([name, true]);
        expect(h.height).toBeGreaterThanOrEqual(56); // what stays highlighted is still worth looking at
        expect(h.y).toBeGreaterThanOrEqual(hole.y);
        expect(h.y + h.height).toBeLessThanOrEqual(hole.y + hole.height);
      }
      expect(p.left).toBeGreaterThanOrEqual(insets.left);
      expect(p.left + compactBubble.width).toBeLessThanOrEqual(win.width - insets.right);
      expect(p.top).toBeGreaterThanOrEqual(insets.top);
      expect(p.top + compactBubble.height).toBeLessThanOrEqual(win.height - insets.bottom);
    }
  });

  test('a highlighted area that is already clear of the message is left exactly as it is', () => {
    const win = { width: 412, height: 915 };
    const insets = { top: 32, bottom: 28, left: 0, right: 0 };
    const hole = layout.spotlightRect({ x: 150, y: 60, width: 100, height: 40 }, win);
    const result = layout.placeBubbleAvoiding(hole, win, insets, { width: 300, height: 190 });
    expect(result.hole).toEqual(hole);
    expect(result.placement.overlaps).toBe(false);
  });

  test('with no control to show, the message is centred and has no arrow', () => {
    const placed = layout.placeBubble(null, { width: 412, height: 915 }, { top: 32, bottom: 28, left: 0, right: 0 }, { width: 300, height: 190 });
    expect(placed.side).toBe('center');
    expect(placed.arrow).toBeNull();
  });

  test('the four dim panels cover the whole window except the hole', () => {
    const win = { width: 412, height: 915 };
    const hole = layout.spotlightRect({ x: 100, y: 200, width: 120, height: 60 }, win);
    const area = layout.dimPanels(hole, win).reduce((sum, p) => sum + p.width * p.height, 0);
    expect(area).toBe(win.width * win.height - hole.width * hole.height);
  });

  test('a very tall area is trimmed so there is room for the message; an off-screen or empty one is not "visible"', () => {
    const win = { width: 412, height: 915 };
    expect(layout.spotlightRect({ x: 10, y: 100, width: 390, height: 2000 }, win, 0.45).height).toBeLessThanOrEqual(Math.round(915 * 0.45));
    expect(layout.isRectVisible({ x: 0, y: 2000, width: 50, height: 50 }, win)).toBe(false);
    expect(layout.isRectVisible({ x: 10, y: 10, width: 0, height: 50 }, win)).toBe(false);
    expect(layout.isRectVisible(null, win)).toBe(false);
    expect(layout.isRectVisible({ x: 10, y: 10, width: 40, height: 40 }, win)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe('the flow', () => {
  const { TUTORIAL_STEPS, TUTORIAL_LENGTH, isTutorialRouteAllowed, stepTextKey, stepHasNoTarget } = require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');

  test('the tour is short and follows the agreed order across the real screens', () => {
    expect(TUTORIAL_LENGTH).toBe(23);
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual(['welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks', 'tasks-practice', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review', 'alerts-bell', 'replay', 'done']);
  });

  test('every step leads to the next one: by a tap, by Next (which may navigate), or by staying on the same screen', () => {
    for (let i = 0; i < TUTORIAL_STEPS.length - 1; i += 1) {
      const step = TUTORIAL_STEPS[i];
      const next = TUTORIAL_STEPS[i + 1];
      const arrival = step.kind === 'tap' ? step.tapTo : (step.nextTo ?? step.route);
      expect([step.id, arrival]).toEqual([step.id, next.route]);
    }
  });

  test('a tap step navigates (tabs replace, Play pushes the mini-games hub); nothing in the tour starts a game, buys, or creates a task', () => {
    const taps = TUTORIAL_STEPS.filter((s) => s.kind === 'tap');
    expect(taps.map((s) => [s.id, s.tapTo, s.tapMode])).toEqual([
      ['tasks-tab', '/tasks', 'replace'],
      ['rooms-tab', '/rooms', 'replace'],
      ['play', '/mini-games', 'push'],
      ['shop-tab', '/shop', 'replace'],
      ['stats-tab', '/stats', 'replace'],
      ['alerts-bell', '/pet-alerts', 'replace'],
    ]);
    // the controls that could change pet data (Feed / Play / Rest) are only shown or navigated to: the care step is information only
    expect(TUTORIAL_STEPS.find((s) => s.id === 'care')?.kind).toBe('info');
    expect(TUTORIAL_STEPS.find((s) => s.id === 'games')?.kind).toBe('info'); // the cards are shown, never started
    expect(TUTORIAL_STEPS.find((s) => s.id === 'shop')?.kind).toBe('info'); // the Shop is shown, never used: no purchase control is reachable
    expect(TUTORIAL_STEPS.find((s) => s.id === 'replay')?.kind).toBe('info'); // the Replay card is shown, never pressed
  });

  test('every text exists in English and Spanish', () => {
    const { en, es } = require('@/i18n') as typeof import('@/i18n');
    const keys = new Set<string>(['tutSkip', 'tutNext', 'tutBack', 'tutFinish', 'tutTapHint', 'tutTakeMe', 'tutStepOf', 'tutPausedTitle', 'tutResume', 'tutReplayTitle', 'tutReplayBody', 'tutReplayButton']);
    for (const s of TUTORIAL_STEPS) {
      for (const k of [s.title, s.text, s.childText, s.eggText]) if (k) keys.add(k);
    }
    for (const key of keys) {
      expect([key, (en as Record<string, string>)[key]?.length > 0]).toEqual([key, true]);
      expect([key, (es as Record<string, string>)[key]?.length > 0]).toEqual([key, true]);
      expect([key, (es as Record<string, string>)[key] !== (en as Record<string, string>)[key]]).toEqual([key, true]);
    }
  });

  test('the wording follows the player: a child hears about parent-assigned tasks, an egg about hatching', () => {
    const tasks = TUTORIAL_STEPS.find((s) => s.id === 'tasks')!;
    expect(stepTextKey(tasks, { child: true, egg: false })).toBe('tutTasksChild');
    expect(stepTextKey(tasks, { child: false, egg: false })).toBe('tutTasksText');
    const care = TUTORIAL_STEPS.find((s) => s.id === 'care')!;
    expect(stepTextKey(care, { child: false, egg: true })).toBe('tutCareEgg');
    expect(stepHasNoTarget(care, { egg: true })).toBe(false); // an Egg has no care buttons, but it still points at the place where the care bars will appear
    const play = TUTORIAL_STEPS.find((s) => s.id === 'play')!;
    expect(stepHasNoTarget(play, { egg: true })).toBe(true); // an Egg has no Play button: no target is awaited
    expect(stepHasNoTarget(care, { egg: false })).toBe(false);
  });

  test('the tutorial never draws on setup, parent or Parent PIN screens', () => {
    for (const route of ['/welcome', '/parent', '/dashboard', '/parent-security']) expect(isTutorialRouteAllowed(route)).toBe(false);
    for (const route of ['/', '/tasks', '/rooms', '/rooms/gym', '/mini-games', '/shop', '/stats', '/pet-alerts']) expect(isTutorialRouteAllowed(route)).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------------------
describe('saved progress and who gets it', () => {
  async function boot(seed?: Record<string, unknown>, keep?: Map<string, string>) {
    const app = await loadApp(seed, keep);
    await app.profiles.ensureProfilesReady();
    const tutorial = require('@/utils/tutorial') as typeof import('@/utils/tutorial');
    return { app, tutorial, onboarding: app.onboarding };
  }
  const pause = () => new Promise<void>((resolve) => setTimeout(resolve, 8));

  test('a brand-new install: nothing during the welcome flow, then the tutorial starts when it is finished (family mode off ends as "skipped")', async () => {
    const { tutorial, onboarding } = await boot();
    expect((await onboarding.ensureOnboardingLoaded()).status).toBe('pending');
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'none', step: 0 });
    await onboarding.skipOnboarding();
    await tutorial.reconsiderTutorialOffer();
    expect(tutorial.getTutorial()).toEqual({ status: 'active', step: 0 });
    await flush();
  });

  test('an adult who finishes the welcome flow gets it too', async () => {
    const { tutorial, onboarding } = await boot();
    await onboarding.ensureOnboardingLoaded();
    await onboarding.completeOnboarding('independent');
    await tutorial.reconsiderTutorialOffer();
    expect(tutorial.getTutorial().status).toBe('active');
  });

  test('an existing player (saved data) is never started automatically, whatever happens to their onboarding record', async () => {
    const { tutorial, onboarding, app } = await boot({ [`${P}petFamily`]: { version: 1, pets: [], selectedPetId: '' }, [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }] });
    expect((await onboarding.ensureOnboardingLoaded()).status).toBe('existing');
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'none', step: 0 });
    await onboarding.skipOnboarding();
    await onboarding.completeOnboarding('independent');
    await tutorial.reconsiderTutorialOffer();
    expect(tutorial.getTutorial().status).toBe('none');
    expect(await app.AsyncStorage.getItem(TUTORIAL_KEY)).toBeNull();
  });

  test('progress is saved: a restart resumes the same step, and a skipped or finished tutorial never comes back by itself', async () => {
    let { tutorial, onboarding, app } = await boot();
    await onboarding.ensureOnboardingLoaded();
    await onboarding.skipOnboarding();
    await tutorial.reconsiderTutorialOffer();
    tutorial.goToTutorialStep(5);
    await flush();
    ({ tutorial, onboarding, app } = await boot(undefined, await app.dump()));
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'active', step: 5 });
    tutorial.skipTutorial();
    await flush();
    ({ tutorial, onboarding, app } = await boot(undefined, await app.dump()));
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'skipped', step: 5 });
    await tutorial.reconsiderTutorialOffer();
    expect(tutorial.getTutorial().status).toBe('skipped');
  });

  test('finishing the last step completes the tutorial', async () => {
    const { tutorial, onboarding } = await boot();
    await onboarding.ensureOnboardingLoaded();
    await onboarding.skipOnboarding();
    await tutorial.reconsiderTutorialOffer();
    const { TUTORIAL_LENGTH } = require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');
    tutorial.goToTutorialStep(TUTORIAL_LENGTH - 1);
    tutorial.nextTutorialStep();
    expect(tutorial.getTutorial().status).toBe('completed');
  });

  test('Replay starts over and changes nothing but the tutorial record (pets, tasks, tokens, shop, journal and the onboarding record stay byte for byte)', async () => {
    const player = {
      [`${P}petFamily`]: { version: 1, pets: [{ id: 'pet-1', name: 'Mochi' }], selectedPetId: 'pet-1' },
      [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }],
      [`${P}tokenEarnings`]: { total: 42 },
      [`${P}ownedShopItems`]: ['pink-bow'],
      [`${P}journal`]: [{ id: 'j1', text: 'Private note' }],
    };
    const { tutorial, app, onboarding } = await boot(player);
    await onboarding.ensureOnboardingLoaded();
    await tutorial.ensureTutorial();
    await flush();
    const before = await app.dump();
    tutorial.startTutorial();
    tutorial.goToTutorialStep(4);
    tutorial.skipTutorial();
    tutorial.startTutorial();
    await flush();
    const after = await app.dump();
    expect(tutorial.getTutorial()).toEqual({ status: 'active', step: 0 });
    const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k)).sort();
    expect(changed).toEqual([TUTORIAL_KEY]);
    expect([...before.keys()].filter((k) => !after.has(k))).toEqual([]);
  });

  test('children: a child that already existed is never interrupted; a child created afterwards starts it; each profile has its own record', async () => {
    const { tutorial, app, onboarding } = await boot();
    expect(await app.profiles.registerChildProfile('sarah')).toMatchObject({ ok: true });
    await onboarding.ensureOnboardingLoaded();
    await tutorial.ensureTutorial(); // the first run on this device: the start marker is written now (main profile open)
    await pause();
    expect(await app.profiles.registerChildProfile('newkid')).toMatchObject({ ok: true });

    expect(await app.profiles.switchProfile('sarah')).toMatchObject({ ok: true });
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'none', step: 0 }); // existing child: Replay only

    expect(await app.profiles.switchProfile('newkid')).toMatchObject({ ok: true });
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'active', step: 0 }); // new child: automatic
    tutorial.skipTutorial();
    await flush();
    expect(JSON.parse((await app.AsyncStorage.getItem(childKey('newkid'))) as string).status).toBe('skipped');

    expect(await app.profiles.switchProfile('sarah')).toMatchObject({ ok: true });
    expect((await tutorial.ensureTutorial()).status).toBe('none'); // the other child's skip did not touch Sarah
    expect(await app.AsyncStorage.getItem(childKey('sarah'))).toBeNull();
    tutorial.startTutorial(); // Sarah chooses Replay: no Parent PIN involved
    await flush();
    expect(JSON.parse((await app.AsyncStorage.getItem(childKey('sarah'))) as string).status).toBe('active');
  });
});

// ---------------------------------------------------------------------------------------------------------

describe('what React reads', () => {
  test('the hook returns the store snapshot itself (the React Compiler would freeze values read from module variables), and a profile change reloads the record', () => {
    const code = require('fs').readFileSync(require('path').resolve('src/utils/tutorial.ts'), 'utf8') as string;
    expect(code).toMatch(/return useSyncExternalStore\(subscribeToTutorial, getSnapshot, getSnapshot\);/);
    expect(code).toMatch(/subscribeToActiveProfile\(/);
  });
});
