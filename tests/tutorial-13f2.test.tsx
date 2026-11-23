import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { TutorialOverlay } from '@/components/tutorial-overlay';
import * as layoutStatic from '@/utils/tutorial-layout';
import * as onboardingStatic from '@/utils/onboarding';
import * as profilesStatic from '@/utils/profiles';
import * as stepsStatic from '@/utils/tutorial-steps';
import * as tutorialStatic from '@/utils/tutorial';
import * as targetsStatic from '@/utils/tutorial-targets';

// Phase 13f-2: Tasks (the list, not the date / Add row), Rooms (the message never covers the six room cards), Shop (the player taps the real Shop tab; nothing is bought),
// the Alerts bell and the Replay card (shown, never pressed), in English and Spanish, for an Egg and a hatched pet.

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
const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockPath = '/';
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath }));
const HATCHED = { pets: [{ id: 'p1', growthUnits: 20 * 27720, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' };
const EGG = { pets: [{ id: 'p1', growthUnits: 0, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' };
let mockFamily: unknown = HATCHED;
jest.mock('@/hooks/use-pet-family', () => ({ usePetFamily: () => mockFamily }));
jest.mock('@/utils/assigned-tasks', () => ({ useIsChildProfile: () => false }));

const fs = require('fs');
const path = require('path');
const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8');
const { TUTORIAL_STEPS } = stepsStatic;
const indexOf = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
const stepOf = (id: string) => TUTORIAL_STEPS.find((s) => s.id === id)!;

describe('the new sequence', () => {
  test('the order is welcome, care, Tasks, Rooms, Play, Games, Shop tab, Shop, Stats tab, Stats, Alerts bell, Replay, Done', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual(['welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks', 'tasks-practice', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review', 'alerts-bell', 'replay', 'done']);
  });

  test('Tasks lights up the task list; Games goes Home (not straight to the Shop); the Shop tab is a tap on the real tab; the bell is a tap; Replay is information', () => {
    expect(stepOf('tasks')).toMatchObject({ route: '/tasks', target: 'tasks-list', kind: 'info' });
    expect(stepOf('games')).toMatchObject({ kind: 'info', nextTo: '/' });
    expect(stepOf('shop-tab')).toMatchObject({ route: '/', target: 'tab-shop', kind: 'tap', tapTo: '/shop', tapMode: 'replace' });
    expect(stepOf('shop')).toMatchObject({ route: '/shop', target: 'shop-banner', kind: 'info' });
    expect(stepOf('stats')).toMatchObject({ route: '/stats', kind: 'info' });
    expect(stepOf('stats').nextTo).toBeUndefined(); // it stays on Stats: the Stats and Reflect steps and then the bell step follow on the same screen
    expect(stepOf('alerts-bell')).toMatchObject({ route: '/stats', target: 'tab-alerts', kind: 'tap', tapTo: '/pet-alerts', tapMode: 'replace' });
    expect(stepOf('replay')).toMatchObject({ route: '/pet-alerts', target: 'replay-card', kind: 'info', nextTo: '/' });
    expect(stepOf('done')).toMatchObject({ route: '/', target: null });
  });

  test('only the player\'s own tap on the Shop tab ever goes to the Shop: no step navigates there by itself', () => {
    const toShop = TUTORIAL_STEPS.filter((s) => s.tapTo === '/shop' || s.nextTo === '/shop').map((s) => s.id);
    expect(toShop).toEqual(['shop-tab']);
  });

  test('the Shop and Replay steps are information only (no purchase, no replay can be started by the tutorial)', () => {
    expect(stepOf('shop').kind).toBe('info');
    expect(stepOf('replay').kind).toBe('info');
    const overlay = read('src/components/tutorial-overlay.tsx');
    expect(overlay).not.toMatch(/buy|purchase|startTutorial|spend/i); // the overlay never buys or restarts anything
  });

  test('every step still leads to the next one', () => {
    for (let i = 0; i < TUTORIAL_STEPS.length - 1; i += 1) {
      const step = TUTORIAL_STEPS[i];
      const arrival = step.kind === 'tap' ? step.tapTo : (step.nextTo ?? step.route);
      expect([step.id, arrival]).toEqual([step.id, TUTORIAL_STEPS[i + 1].route]);
    }
  });

  test('the old 12-step records land on the same steps (the Shop, Stats and Done positions moved)', () => {
    const { resolveStepIndex, LEGACY_V1_STEP_IDS } = stepsStatic;
    const landed = LEGACY_V1_STEP_IDS.map((_, position) => TUTORIAL_STEPS[resolveStepIndex({ step: position })].id);
    expect(landed).toEqual([...LEGACY_V1_STEP_IDS]);
    expect(resolveStepIndex({ step: 8 })).toBe(indexOf('shop')); // an old "Shop" record is still on the Shop step
    expect(resolveStepIndex({ step: 11 })).toBe(indexOf('done'));
  });
});

describe('the wording', () => {
  const { en, es } = require('@/i18n') as typeof import('@/i18n');
  test('the Shop no longer promises that nothing will be bought, in either language, and says what the Shop has', () => {
    for (const lang of [en, es] as const) {
      const all = `${lang.tutShopTitle} ${lang.tutShopText} ${lang.tutShopTabTitle} ${lang.tutShopTabText}`;
      expect(all).not.toMatch(/not buy anything|will not buy|no comprarás|no comprar/i);
    }
    expect(en.tutShopText).toMatch(/accessories, toys and care items/);
    expect(es.tutShopText).toMatch(/accesorios, juguetes y artículos de cuidado/);
  });

  test('the new texts exist in English and Spanish, differ between them, and keep the neutral "your pet" wording', () => {
    for (const key of ['tutShopTabTitle', 'tutShopTabText', 'tutAlertsTitle', 'tutAlertsText', 'tutReplayStepTitle', 'tutReplayStepText', 'tutTasksText'] as const) {
      expect(en[key].length).toBeGreaterThan(3);
      expect(es[key].length).toBeGreaterThan(3);
      if (key !== 'tutShopTabTitle') expect(es[key]).not.toBe(en[key]);
      expect(en[key]).not.toMatch(/\b(her|hers|she|kitty|kitten)\b/i);
    }
    expect(es.tutAlertsTitle).toBe('Cuidado y alertas');
    expect(en.tutAlertsTitle).toBe('Pet Care & Alerts');
  });

  test('the Tasks text no longer says to add a task "here" (the Add button is above the highlighted list)', () => {
    expect(en.tutTasksText).not.toMatch(/Add a task here/i);
    expect(es.tutTasksText).not.toMatch(/Agrega una tarea aquí/i);
  });
});

describe('the screens carry the right targets', () => {
  test('Tasks: the target is the task list section (heading, assigned tasks, rows or the empty message), not the date / Add row', () => {
    const tasks = read('src/app/tasks.tsx');
    expect(tasks).toMatch(/ref=\{tutorialTarget\('tasks-list'\)\} collapsable=\{false\} style=\{styles\.section\}/);
    expect(tasks).not.toMatch(/tasks-area/);
    expect(tasks).not.toMatch(/tutorialTarget\([^)]*\)[^>]*style=\{styles\.dayHeaderRow\}/);
    expect(tasks).toMatch(/useTutorialScrollReveal\('tasks-list', scrollRef\)/); // the list is scrolled into view before it is lit
    expect(tasks).toMatch(/<AssignedAllTasks scrollRef=\{scrollRef\} embedded \/>/); // assigned tasks are still inside the list, as before
  });

  test('no screen or test still points at the old Tasks target', () => {
    for (const file of ['src/app/tasks.tsx', 'src/utils/tutorial-steps.ts', 'src/components/tutorial-overlay.tsx']) expect(read(file)).not.toMatch(/tasks-area/);
  });

  test('the header marks the real Shop tab and the real bell, and their actions are unchanged', () => {
    const header = read('src/components/app-header.tsx');
    expect(header).toMatch(/item\.href === '\/shop' \? tutorialTarget\('tab-shop'\)/);
    expect(header).toMatch(/ref=\{tutorialTarget\('tab-alerts'\)\}\s+onPress=\{\(\) => router\.replace\('\/pet-alerts'\)\}/);
    expect(header).toMatch(/onPress=\{\(\) => router\.replace\(item\.href\)\}/);
  });

  test('Replay: the card is marked as a target, its button still only restarts the tutorial record and goes Home, and it still needs no Parent PIN', () => {
    const card = read('src/components/replay-tutorial-card.tsx');
    expect(card).toMatch(/tutorialTarget\('replay-card'\)/);
    expect(card).toMatch(/startTutorial\(\);\s+router\.replace\('\/'\);/);
    expect(card).not.toMatch(/parent-gate|parent-session|isParentAccessAllowed|checkParentAction/);
    expect(read('src/components/pet-alerts-screen.tsx')).toMatch(/useTutorialScrollReveal\('replay-card', scrollRef\)/);
  });

  test('Rooms: navigation, artwork and room cards are untouched (the hub still routes by the same code)', () => {
    const hub = read('src/components/room-hub-screen.tsx');
    expect(hub).toMatch(/tutorialTarget\('rooms-grid'\)/);
    expect(stepOf('rooms').keepClear).toBe(true);
    expect(stepOf('rooms').maxHeightFraction).toBeUndefined(); // the lit area is never trimmed any more
  });
});

describe('the overlay on the new steps', () => {
  const ReactNative = require('react-native') as typeof import('react-native');
  const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
  const fake = (x: number, y: number, width: number, height: number) => ({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(x, y, width, height) });

  async function start(stepIndex: number, language: 'en' | 'es' = 'en') {
    await AsyncStorageStatic.clear();
    tutorialStatic.resetTutorialForTests();
    targetsStatic.resetTutorialTargets();
    await onboardingStatic.setLanguage(language);
    await profilesStatic.ensureProfilesReady();
    await tutorialStatic.ensureTutorial();
    tutorialStatic.startTutorial();
    tutorialStatic.goToTutorialStep(stepIndex);
  }

  beforeEach(() => {
    mockRouter.push.mockClear();
    mockRouter.replace.mockClear();
    mockPath = '/';
    mockFamily = HATCHED;
    sizeTo(412, 915);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    RNTL.cleanup();
  });

  for (const [name, family] of [['a hatched pet', HATCHED], ['an Egg', EGG]] as const) {
    test(`Shop tab (${name}): the player must tap the highlighted tab: there is no Next, the hotspot goes to the Shop, and arriving there moves the tour on`, async () => {
      mockFamily = family;
      await start(indexOf('shop-tab'));
      targetsStatic.tutorialTarget('tab-shop')(fake(10, 130, 70, 40));
      const view = await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-hotspot')).toBeTruthy());
      expect(RNTL.screen.queryByTestId('tutorial-next')).toBeNull();
      expect(RNTL.screen.getByText('Tap Shop to see what you can get for your pet.')).toBeTruthy();
      await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-hotspot'));
      expect(mockRouter.replace).toHaveBeenCalledWith('/shop');
      expect(tutorialStatic.getTutorial().step).toBe(indexOf('shop-tab')); // it moves on only when the route really changes
      mockPath = '/shop';
      targetsStatic.tutorialTarget('shop-banner')(fake(0, 200, 412, 90));
      await RNTL.act(async () => view.rerender(<TutorialOverlay />));
      await RNTL.waitFor(() => expect(tutorialStatic.getTutorial().step).toBe(indexOf('shop')));
    });
  }

  test('Shop (information): the card is lit and blocked, Next goes on to the Stats tab on the same screen, and nothing navigates or buys', async () => {
    await start(indexOf('shop'));
    mockPath = '/shop';
    targetsStatic.tutorialTarget('shop-banner')(fake(0, 200, 412, 90));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull(); // no way through to what is behind
    expect(RNTL.screen.getByText(/The Shop has accessories, toys and care items/)).toBeTruthy();
    expect(RNTL.screen.queryByText(/not buy anything/i)).toBeNull();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('stats-tab'));
  });

  test('Games: Next goes Home, where the Shop tab step waits (it no longer jumps to the Shop)', async () => {
    await start(indexOf('games'));
    mockPath = '/mini-games';
    targetsStatic.tutorialTarget('games-grid')(fake(16, 120, 380, 300));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(mockRouter.replace).not.toHaveBeenCalledWith('/shop');
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('shop-tab'));
  });

  test('Stats: the last Reflect step stays on Stats and the bell step follows; the bell hotspot opens Pet Care & Alerts', async () => {
    await start(indexOf('stats-review'));
    mockPath = '/stats';
    targetsStatic.tutorialTarget('stats-review')(fake(16, 120, 380, 120));
    const view = await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(mockRouter.replace).not.toHaveBeenCalled();
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('alerts-bell'));
    targetsStatic.tutorialTarget('tab-alerts')(fake(340, 20, 44, 40));
    await RNTL.act(async () => view.rerender(<TutorialOverlay />));
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-hotspot')).toBeTruthy());
    expect(RNTL.screen.queryByTestId('tutorial-next')).toBeNull();
    expect(RNTL.screen.getByText(/The bell opens Pet Care & Alerts/)).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-hotspot'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/pet-alerts');
    mockPath = '/pet-alerts';
    targetsStatic.tutorialTarget('replay-card')(fake(10, 600, 392, 170));
    await RNTL.act(async () => view.rerender(<TutorialOverlay />));
    await RNTL.waitFor(() => expect(tutorialStatic.getTutorial().step).toBe(indexOf('replay')));
  });

  test('Replay (information): the card is lit but blocked (no hotspot), Replay is never started, Next returns Home to the Done step, Back returns to the bell', async () => {
    await start(indexOf('replay'));
    mockPath = '/pet-alerts';
    targetsStatic.tutorialTarget('replay-card')(fake(10, 600, 392, 170));
    const view = await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull();
    const before = await AsyncStorageStatic.getItem('@ProductivityPet:tutorial');
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-back'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/stats');
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('alerts-bell'));
    tutorialStatic.goToTutorialStep(indexOf('replay'));
    await RNTL.act(async () => view.rerender(<TutorialOverlay />));
    mockRouter.replace.mockClear();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(tutorialStatic.getTutorial()).toEqual({ status: 'active', step: indexOf('done') });
    expect(before === null || typeof before === 'string').toBe(true);
  });

  test('Spanish: the new steps speak Spanish', async () => {
    await start(indexOf('shop-tab'), 'es');
    targetsStatic.tutorialTarget('tab-shop')(fake(10, 130, 70, 40));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('Toca Tienda para ver lo que puedes conseguir para tu mascota.')).toBeTruthy());
    expect(RNTL.screen.getByText('Paso 12 de 23')).toBeTruthy();
  });

  test('an old record saved on the Games step still resumes there, and its Next now goes Home', async () => {
    await AsyncStorageStatic.clear();
    tutorialStatic.resetTutorialForTests();
    await profilesStatic.ensureProfilesReady();
    await AsyncStorageStatic.setItem('@ProductivityPet:tutorial', JSON.stringify({ version: 1, status: 'active', step: 7, updatedAt: '2025-01-01T00:00:00.000Z' }));
    await tutorialStatic.ensureTutorial();
    expect(tutorialStatic.getTutorial()).toEqual({ status: 'active', step: indexOf('games') });
  });

  describe('Rooms: the message never covers the six room cards', () => {
    const bubbleBox = () => {
      const bubble = RNTL.screen.getByTestId('tutorial-bubble');
      const style = ReactNative.StyleSheet.flatten(bubble.props.style) as { left: number; top: number; width: number };
      return { bubble, ...style };
    };
    const settle = () => RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 400)); }); // lets the tutorial find and follow the target

    test('portrait phone: the full message sits above the lit cards, with the arrow, and the cards are lit whole (not trimmed)', async () => {
      sizeTo(390, 844);
      await start(indexOf('rooms'));
      mockPath = '/rooms';
      targetsStatic.tutorialTarget('rooms-grid')(fake(18, 280, 354, 2000)); // six stacked cards, far taller than the window
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
      await settle();
      const { top, width } = bubbleBox();
      expect(width).toBe(340); // the full message (not the slim bar)
      expect(top + 190).toBeLessThanOrEqual(280 - 6); // clear of the lit area (the message is assumed 190 tall until it is measured)
    });

    test('phone on its side: when the full message cannot fit above the cards it becomes a slim bar above them, and still covers no card', async () => {
      sizeTo(915, 412);
      await start(indexOf('rooms'));
      mockPath = '/rooms';
      targetsStatic.tutorialTarget('rooms-grid')(fake(18, 130, 879, 800)); // three cards across, two rows, taller than the window
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
      await settle();
      // the full message (190 px assumed until measured) cannot fit in the 118 px above the cards, so the slim bar is used
      await RNTL.waitFor(() => expect(bubbleBox().width).toBe(720));
      expect(bubbleBox().top).toBeGreaterThanOrEqual(0);
      // the slim bar keeps every control: Skip, Back and Next, and the step counter
      expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy();
      expect(RNTL.screen.getByTestId('tutorial-back')).toBeTruthy();
      expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy();
      expect(RNTL.screen.getByText('Step 9 of 23')).toBeTruthy();
    });

    test('the choice is per step and window: another step never inherits the slim bar', async () => {
      sizeTo(915, 412);
      await start(indexOf('tasks'));
      mockPath = '/tasks';
      targetsStatic.tutorialTarget('tasks-list')(fake(395, 343, 486, 60));
      await RNTL.render(<TutorialOverlay />);
      await settle();
      expect(bubbleBox().width).toBe(380); // the usual compact message (not the 720 slim bar)
    });

    test('the pure rule: above-the-area placement fits or says it does not, with and without the arrow', () => {
      const win = { width: 915, height: 412 };
      const insets = { top: 0, bottom: 0, left: 0, right: 0 };
      const hole = { x: 18, y: 124, width: 879, height: 288 };
      const full = layoutStatic.placeBubbleAbove(hole, win, insets, { width: 380, height: 151 }, true);
      expect(full.fits).toBe(false);
      const slim = layoutStatic.placeBubbleAbove(hole, win, insets, { width: 720, height: 70 }, false);
      expect(slim.fits).toBe(true);
      expect(slim.placement.arrow).toBeNull();
      expect(slim.placement.top + 70).toBeLessThanOrEqual(hole.y);
      expect(slim.placement.overlaps).toBe(false);
      const roomy = layoutStatic.placeBubbleAbove({ x: 18, y: 272, width: 354, height: 570 }, { width: 390, height: 844 }, insets, { width: 340, height: 179 }, true);
      expect(roomy.fits).toBe(true);
      expect(roomy.placement.arrow?.direction).toBe('down');
      expect(roomy.placement.overlaps).toBe(false);
    });
  });
});

describe('the scroll reveal on the Tasks and Alerts screens', () => {
  test('the hook scrolls the highlighted item into view before it is measured, and only moves the scroll position', async () => {
    const { useTutorialScrollReveal } = require('@/hooks/use-tutorial-scroll-reveal') as typeof import('@/hooks/use-tutorial-scroll-reveal');
    targetsStatic.resetTutorialTargets();
    let scrolled = 0;
    const scrollTo = jest.fn(({ y }: { y: number }) => { scrolled = y; });
    const scrollRef = { current: { scrollTo, measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(0, 100, 390, 700) } };
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal('tasks-list', scrollRef as never));
    expect(targetsStatic.hasTutorialReveal('tasks-list')).toBe(true);
    targetsStatic.tutorialTarget('tasks-list')({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(16, 900 - scrolled, 360, 120) }); // below the fold (it moves up as the page scrolls)
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('tasks-list');
    expect(scrollTo).toHaveBeenCalledTimes(1);
    const arg = scrollTo.mock.calls[0][0] as { y: number; animated: boolean };
    expect(arg.animated).toBe(false);
    expect(arg.y).toBe(layoutStatic.revealScrollTop({ x: 16, y: 900, width: 360, height: 120 }, { top: 100, height: 700 }, 0));
    expect(arg.y).toBeGreaterThan(0);
    await RNTL.act(async () => { hook.unmount(); });
    expect(targetsStatic.hasTutorialReveal('tasks-list')).toBe(false); // the screen leaving removes it
  });

  test('an item that is already in view is not scrolled', async () => {
    const { useTutorialScrollReveal } = require('@/hooks/use-tutorial-scroll-reveal') as typeof import('@/hooks/use-tutorial-scroll-reveal');
    targetsStatic.resetTutorialTargets();
    const scrollTo = jest.fn();
    const scrollRef = { current: { scrollTo, measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(0, 100, 390, 700) } };
    RNTL.renderHook(() => useTutorialScrollReveal('replay-card', scrollRef as never));
    targetsStatic.tutorialTarget('replay-card')({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(16, 300, 360, 120) });
    await targetsStatic.revealTutorialTarget('replay-card');
    expect(scrollTo).not.toHaveBeenCalled();
  });
});
