import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { TutorialOverlay } from '@/components/tutorial-overlay';
import * as layoutStatic from '@/utils/tutorial-layout';
import * as onboardingStatic from '@/utils/onboarding';
import * as profilesStatic from '@/utils/profiles';
import * as stepsStatic from '@/utils/tutorial-steps';
import * as tutorialStatic from '@/utils/tutorial';
import * as targetsStatic from '@/utils/tutorial-targets';

// Phase 13f-4: the Stats and Reflect steps (Lifetime Stats, Completed by Category, Reflect, My Mood Journey, My Year in Review) and the Stats scroll reveal.
// Information only: nothing is opened, created or changed (no journal or mood entry, no statistics, no pet, task or wallet data).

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
const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockPath = '/stats';
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath, Link: 'Link' }));
const HATCHED = { pets: [{ id: 'p1', growthUnits: 20 * 27720, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' };
jest.mock('@/hooks/use-pet-family', () => ({ ...jest.requireActual('@/hooks/use-pet-family'), usePetFamily: () => HATCHED_MOCK.value }));
const HATCHED_MOCK: { value: unknown } = { value: null };
jest.mock('@/utils/assigned-tasks', () => ({ useIsChildProfile: () => false }));

const fs = require('fs');
const path = require('path');
const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8') as string;
const { TUTORIAL_STEPS } = stepsStatic;
const indexOf = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
const stepOf = (id: string) => TUTORIAL_STEPS.find((s) => s.id === id)!;
const { en, es } = require('@/i18n') as typeof import('@/i18n');
const NEW = ['stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review'];

describe('the new steps and their order', () => {
  test('five short steps come after the Stats introduction and before the Alerts bell, all on the Stats screen; the tour is 23 steps', () => {
    expect(TUTORIAL_STEPS).toHaveLength(23);
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks', 'tasks-practice', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats', ...NEW, 'alerts-bell', 'replay', 'done',
    ]);
    for (const id of NEW) {
      expect(stepOf(id)).toMatchObject({ route: '/stats', kind: 'info', target: id });
      expect(stepOf(id).tapTo).toBeUndefined();
      expect(stepOf(id).nextTo).toBeUndefined(); // the tour stays on Stats
    }
  });

  test('every step still leads to the next one, and the earlier steps are unchanged', () => {
    for (let i = 0; i < TUTORIAL_STEPS.length - 1; i += 1) {
      const step = TUTORIAL_STEPS[i];
      const arrival = step.kind === 'tap' ? step.tapTo : (step.nextTo ?? step.route);
      expect([step.id, arrival]).toEqual([step.id, TUTORIAL_STEPS[i + 1].route]);
    }
    expect(stepOf('stats')).toMatchObject({ target: 'stats-main', kind: 'info' });
    expect(stepOf('alerts-bell')).toMatchObject({ kind: 'tap', tapTo: '/pet-alerts' });
    expect(stepOf('replay')).toMatchObject({ kind: 'info', nextTo: '/' });
  });

  test('the Stats steps reuse the existing tutorial texts (Lifetime, Category, Reflect) and add short ones for the two Reflect pages', () => {
    expect(stepOf('stats-lifetime')).toMatchObject({ title: 'tutLifetimeTitle', text: 'tutLifetimeText' });
    expect(stepOf('stats-categories')).toMatchObject({ title: 'tutCategoryTitle', text: 'tutCategoryText' });
    expect(stepOf('stats-reflect')).toMatchObject({ title: 'tutReflectTitle', text: 'tutReflectText' });
    expect(stepOf('stats-mood')).toMatchObject({ title: 'tutMoodTitle', text: 'tutMoodText' });
    expect(stepOf('stats-review')).toMatchObject({ title: 'tutYearTitle', text: 'tutYearText' });
  });
});

describe('stable ids: 12-, 15-, 17- and 22-step records', () => {
  const { resolveStepIndex, LEGACY_V1_STEP_IDS } = stepsStatic;

  test('every old 12-step position still lands on the same step; the steps after Stats moved by the five new ones', () => {
    const landed = LEGACY_V1_STEP_IDS.map((_, position) => TUTORIAL_STEPS[resolveStepIndex({ step: position })].id);
    expect(landed).toEqual([...LEGACY_V1_STEP_IDS]);
    expect(resolveStepIndex({ step: 10 })).toBe(indexOf('stats')); // an old "Stats" record is on the Stats introduction (the new steps follow it)
    expect(resolveStepIndex({ step: 11 })).toBe(indexOf('done'));
  });

  test('version 2 records written by the 15-step and 17-step tours resume at their own step by id (their positions are stale)', () => {
    // the 17-step tour: alerts-bell 14, replay 15, done 16; the 15-step tour: alerts-bell 12, replay 13, done 14
    expect(TUTORIAL_STEPS[resolveStepIndex({ step: 14, stepId: 'alerts-bell' })].id).toBe('alerts-bell');
    expect(resolveStepIndex({ step: 15, stepId: 'replay' })).toBe(indexOf('replay'));
    expect(resolveStepIndex({ step: 16, stepId: 'done' })).toBe(indexOf('done'));
    expect(resolveStepIndex({ step: 12, stepId: 'alerts-bell' })).toBe(indexOf('alerts-bell'));
    expect(resolveStepIndex({ step: 13, stepId: 'stats' })).toBe(indexOf('stats'));
    expect(resolveStepIndex({ step: 3, stepId: 'home-features' })).toBe(indexOf('home-features'));
  });

  async function boot(record: object) {
    await AsyncStorageStatic.clear();
    tutorialStatic.resetTutorialForTests();
    await profilesStatic.ensureProfilesReady();
    await AsyncStorageStatic.setItem('@ProductivityPet:tutorial', JSON.stringify(record));
    return tutorialStatic.ensureTutorial();
  }

  test('saved records: active ones resume at the right step; completed and skipped ones are never restarted', async () => {
    expect(await boot({ version: 2, status: 'active', step: 14, stepId: 'alerts-bell', updatedAt: 'x' })).toEqual({ status: 'active', step: indexOf('alerts-bell') });
    expect(await boot({ version: 1, status: 'active', step: 10, updatedAt: 'x' })).toEqual({ status: 'active', step: indexOf('stats') });
    expect(await boot({ version: 2, status: 'completed', step: 16, stepId: 'done', updatedAt: 'x' })).toEqual({ status: 'completed', step: indexOf('done') });
    expect(await boot({ version: 1, status: 'skipped', step: 4, updatedAt: 'x' })).toEqual({ status: 'skipped', step: indexOf('rooms-tab') });
    await tutorialStatic.reconsiderTutorialOffer();
    expect(tutorialStatic.getTutorial().status).toBe('skipped');
  });

  test('Replay still starts at step one and writes only the tutorial record', async () => {
    await boot({ version: 2, status: 'completed', step: 21, stepId: 'done', updatedAt: 'x' });
    await AsyncStorageStatic.setItem('@ProductivityPet:journal', '[{"id":"j1"}]');
    const before = await AsyncStorageStatic.multiGet((await AsyncStorageStatic.getAllKeys()).filter((k) => !/tutorial/.test(k)));
    tutorialStatic.startTutorial();
    await new Promise<void>((resolve) => setTimeout(resolve, 20));
    expect(tutorialStatic.getTutorial()).toEqual({ status: 'active', step: 0 });
    const after = await AsyncStorageStatic.multiGet((await AsyncStorageStatic.getAllKeys()).filter((k) => !/tutorial/.test(k)));
    expect(JSON.stringify(after)).toBe(JSON.stringify(before));
  });
});

describe('the wording', () => {
  test('English and Spanish exist for every Stats step, are short, differ between the languages, and carry no emoji or "her/she"', () => {
    const emoji = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B50}\u{2764}]/u;
    for (const key of ['tutLifetimeTitle', 'tutLifetimeText', 'tutCategoryTitle', 'tutCategoryText', 'tutReflectTitle', 'tutReflectText', 'tutMoodTitle', 'tutMoodText', 'tutYearTitle', 'tutYearText'] as const) {
      expect(en[key].length).toBeGreaterThan(3);
      expect(es[key].length).toBeGreaterThan(3);
      expect(en[key].length).toBeLessThanOrEqual(key.endsWith('Title') ? 40 : 160);
      expect(es[key].length).toBeLessThanOrEqual(key.endsWith('Title') ? 40 : 170);
      expect(emoji.test(en[key]) || emoji.test(es[key])).toBe(false);
      expect(en[key]).not.toMatch(/\b(her|hers|she|kitty|kitten)\b/i);
      if (key !== 'tutMoodTitle' && key !== 'tutYearTitle') expect(es[key]).not.toBe(en[key]);
    }
  });

  test('the two Reflect page titles are exactly the names on the Stats screen, and the texts say what each page is for', () => {
    expect(en.tutMoodTitle).toBe(en.statsMoodJourney);
    expect(es.tutMoodTitle).toBe(es.statsMoodJourney);
    expect(en.tutYearTitle).toBe(en.statsYearReview);
    expect(es.tutYearTitle).toBe(es.statsYearReview);
    expect(en.tutMoodText).toMatch(/mood/);
    expect(en.tutMoodText).toMatch(/felt/);
    expect(en.tutYearText).toMatch(/year/);
    expect(es.tutMoodText).toMatch(/ánimo/);
    expect(es.tutYearText).toMatch(/año/);
  });
});

describe('the Stats screen carries the five targets and the reveal', () => {
  const stats = read('src/components/stats-screen.tsx');

  test('each target is on the real section', () => {
    expect(stats).toMatch(/<ThemedView ref=\{tutorialTarget\('stats-lifetime'\)\} collapsable=\{false\} type="backgroundElementOverlay"/);
    expect(stats).toMatch(/<View ref=\{tutorialTarget\('stats-categories'\)\} collapsable=\{false\} style=\{\[styles\.categoryPanel/);
    expect(stats).toMatch(/<View ref=\{tutorialTarget\('stats-reflect'\)\} collapsable=\{false\} style=\{\[styles\.categoryPanel/);
    expect(stats).toMatch(/ref=\{tutorialTarget\(link\.id === 'mood' \? 'stats-mood' : 'stats-review'\)\}/);
    expect(stats).toMatch(/tutorialTarget\('stats-main'\)/);
  });

  test('the page registers a reveal for each of them, and the scroll bookkeeping keeps the existing follow-scroll animation', () => {
    expect(stats).toMatch(/STATS_TUTORIAL_TARGETS = \['stats-main', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review'\] as const/);
    expect(stats).toMatch(/useTutorialScrollReveal\(STATS_TUTORIAL_TARGETS, statsScrollRef, STATS_REVEAL_OPTIONS\)/);
    expect(stats).toMatch(/Animated\.event\(\[\{ nativeEvent: \{ contentOffset: \{ y: scrollY \} \} \}\], \{ useNativeDriver: true, listener: tutorialScroll\.onScroll \}\)/);
    expect(stats).toMatch(/<ScrollComp ref=\{statsScrollRef\}/);
  });

  test('the five steps keep the message clear of the lit section (the same rule as the Rooms step) and leave the lit area whole', () => {
    for (const id of NEW) {
      expect(stepOf(id).keepClear).toBe(true);
      expect(stepOf(id).maxHeightFraction).toBeUndefined();
    }
    expect(stats).toMatch(/STATS_REVEAL_OPTIONS = \{ margin: 84 \}/);
  });

  test('the cards keep their own press actions (the same routes as before) and the tutorial code never opens or writes anything', () => {
    expect(stats).toMatch(/onPress=\{\(\) => router\.push\(link\.href\)\}/);
    expect(stats).toMatch(/href: '\/stats\/mood' as const/);
    expect(stats).toMatch(/href: '\/stats\/review' as const/);
    const overlay = read('src/components/tutorial-overlay.tsx') + read('src/hooks/use-tutorial-scroll-reveal.ts');
    expect(overlay).not.toMatch(/mood-log|journal|saveMood|toggleMood|AsyncStorage|setItem|writeScoped/);
  });

  async function renderStats() {
    targetsStatic.resetTutorialTargets();
    const { StatsHubScreen } = require('@/components/stats-screen') as typeof import('@/components/stats-screen');
    const view = await RNTL.render(<StatsHubScreen />);
    await RNTL.act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });
    return view;
  }

  test('an EMPTY profile still has every section, so every target exists (nothing is skipped, nothing hangs)', async () => {
    await AsyncStorageStatic.clear();
    await renderStats();
    for (const id of ['stats-main', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review'] as const) expect([id, targetsStatic.hasTutorialTarget(id)]).toEqual([id, true]);
    expect(targetsStatic.hasTutorialReveal('stats-lifetime')).toBe(true);
    expect(RNTL.screen.getByText(en.statsLifetime)).toBeTruthy();
    expect(RNTL.screen.getByText(en.statsByCategory)).toBeTruthy();
    expect(RNTL.screen.getByText(en.statsReflect)).toBeTruthy();
  });

  test('a profile WITH completed tasks has the same targets', async () => {
    await AsyncStorageStatic.clear();
    const today = new Date().toISOString().slice(0, 10);
    await AsyncStorageStatic.setItem('@ProductivityPet:tasks', JSON.stringify([{ id: 't1', text: 'Read', kind: 'task', date: today, completed: true, completedDates: [today], category: 'Study' }]));
    await renderStats();
    for (const id of ['stats-main', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review'] as const) expect([id, targetsStatic.hasTutorialTarget(id)]).toEqual([id, true]);
  });

  test('leaving the screen removes its reveals and targets', async () => {
    const view = await renderStats();
    expect(targetsStatic.hasTutorialReveal('stats-reflect')).toBe(true);
    await RNTL.act(async () => { view.unmount(); });
    expect(targetsStatic.hasTutorialReveal('stats-reflect')).toBe(false);
    expect(targetsStatic.hasTutorialTarget('stats-reflect')).toBe(false);
  });
});

describe('the scroll reveal on Stats (below the fold, short landscape screens)', () => {
  const { useTutorialScrollReveal } = require('@/hooks/use-tutorial-scroll-reveal') as typeof import('@/hooks/use-tutorial-scroll-reveal');
  const IDS = ['stats-main', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review'] as const;

  // a scroll view of `viewportTop`/`viewportHeight` whose content places each target at a fixed content position
  function setup(viewportTop: number, viewportHeight: number, contentY: Record<string, { y: number; h: number }>) {
    let scrollTop = 0;
    const scrollTo = jest.fn(({ y }: { y: number }) => { scrollTop = y; });
    const scrollRef = { current: { scrollTo, measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(0, viewportTop, 390, viewportHeight) } };
    targetsStatic.resetTutorialTargets();
    for (const id of IDS) {
      const spot = contentY[id];
      if (spot) targetsStatic.tutorialTarget(id)({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(16, viewportTop + spot.y - scrollTop, 358, spot.h) });
    }
    return { scrollTo, scrollRef, get scrollTop() { return scrollTop; } };
  }
  const content = { 'stats-main': { y: 10, h: 90 }, 'stats-lifetime': { y: 500, h: 260 }, 'stats-categories': { y: 900, h: 420 }, 'stats-reflect': { y: 1400, h: 330 }, 'stats-mood': { y: 1500, h: 160 }, 'stats-review': { y: 1700, h: 160 } };

  test('portrait: each section below the fold is scrolled fully into view, and a section already in view is left alone', async () => {
    const env = setup(110, 734, content);
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-main');
    expect(env.scrollTo).not.toHaveBeenCalled(); // the banner is already on screen
    await targetsStatic.revealTutorialTarget('stats-lifetime');
    expect(env.scrollTo).toHaveBeenCalledTimes(1); // 110 + 500 + 260 = 870 > 844: scrolled
    let rect = await targetsStatic.measureTutorialTarget('stats-lifetime');
    expect(rect && rect.y >= 110 && rect.y + rect.height <= 844).toBe(true);
    await targetsStatic.revealTutorialTarget('stats-categories');
    rect = await targetsStatic.measureTutorialTarget('stats-categories');
    expect(rect && rect.y >= 110 && rect.y + rect.height <= 844).toBe(true); // 420 tall: fits a 734 viewport whole
    await targetsStatic.revealTutorialTarget('stats-review');
    rect = await targetsStatic.measureTutorialTarget('stats-review');
    expect(rect && rect.y >= 110 && rect.y + rect.height <= 844).toBe(true);
  });

  test('short landscape window: a section taller than the visible part is scrolled so its TOP is in view (the overlay trims the lit part)', async () => {
    const env = setup(60, 352, content); // 915 x 412: only 352 px of page under the header
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-categories'); // 420 tall > 352
    const rect = await targetsStatic.measureTutorialTarget('stats-categories');
    expect(rect && rect.y >= 60 && rect.y < 60 + 352).toBe(true); // its top is visible
    await targetsStatic.revealTutorialTarget('stats-mood'); // 160 tall: fits whole
    const mood = await targetsStatic.measureTutorialTarget('stats-mood');
    expect(mood && mood.y >= 60 && mood.y + mood.height <= 412).toBe(true);
  });

  test('with a margin the section stops that far below the top of the page, leaving room for the message above it', async () => {
    const env = setup(110, 734, { 'stats-lifetime': { y: 340, h: 260 } });
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, { margin: 84 }));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 300 } } } as never); // the page is scrolled to 300, so the section is at 110 + 340 - 300 = 150: too close to the top
    env.scrollTo({ y: 300 }); // (the fake page starts where the page really is)
    env.scrollTo.mockClear();
    await targetsStatic.revealTutorialTarget('stats-lifetime');
    expect(env.scrollTo).toHaveBeenCalledTimes(1);
    const rect = await targetsStatic.measureTutorialTarget('stats-lifetime');
    expect(rect && rect.y).toBe(110 + 84);
    expect(layoutStatic.revealScrollTop({ x: 0, y: 130, width: 300, height: 200 }, { top: 110, height: 734 }, 200, 84)).toBe(136);
  });

  test('going back up (Back to the Stats introduction) scrolls the page back to the top banner', async () => {
    const env = setup(110, 734, content);
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-review');
    const down = env.scrollTop;
    expect(down).toBeGreaterThan(0);
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: down } } } as never);
    await targetsStatic.revealTutorialTarget('stats-main');
    expect(env.scrollTop).toBeLessThan(down);
    const rect = await targetsStatic.measureTutorialTarget('stats-main');
    expect(rect && rect.y >= 110).toBe(true);
  });

  test('a target that is missing or cannot be measured never throws and never scrolls', async () => {
    const env = setup(110, 734, {}); // nothing registered
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never));
    await expect(targetsStatic.revealTutorialTarget('stats-lifetime')).resolves.toBeUndefined();
    expect(env.scrollTo).not.toHaveBeenCalled();
    await RNTL.act(async () => { hook.unmount(); });
    expect(IDS.some((id) => targetsStatic.hasTutorialReveal(id))).toBe(false);
  });

  test('the scroll position only ever moves forward the page: the pure rule never returns a negative offset or one past the end', () => {
    expect(layoutStatic.revealScrollTop({ x: 0, y: -50, width: 100, height: 100 }, { top: 110, height: 734 }, 20)).toBe(0);
    expect(layoutStatic.revealScrollTop({ x: 0, y: 3000, width: 100, height: 100 }, { top: 110, height: 734 }, 0, 12, 900)).toBe(900);
  });
});

describe('the overlay on the Stats steps', () => {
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
    mockPath = '/stats';
    HATCHED_MOCK.value = HATCHED;
    sizeTo(390, 844);
  });
  afterEach(() => {
    jest.restoreAllMocks();
    RNTL.cleanup();
  });

  test('walking Next through the five steps: each shows its title and text, has no hotspot, never navigates, and ends at the Alerts bell step', async () => {
    await start(indexOf('stats'));
    const spots: Record<string, [number, number, number, number]> = { 'stats-lifetime': [16, 150, 358, 260], 'stats-categories': [16, 150, 358, 420], 'stats-reflect': [16, 150, 358, 330], 'stats-mood': [16, 200, 358, 160], 'stats-review': [16, 200, 358, 160] };
    targetsStatic.tutorialTarget('stats-main')(fake(16, 120, 358, 90));
    for (const [id, [x, y, w, h]] of Object.entries(spots)) targetsStatic.tutorialTarget(id as never)(fake(x, y, w, h));
    const view = await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    const expected: [string, string][] = [
      ['stats-lifetime', en.tutLifetimeTitle], ['stats-categories', en.tutCategoryTitle], ['stats-reflect', en.tutReflectTitle], ['stats-mood', en.tutMoodTitle], ['stats-review', en.tutYearTitle],
    ];
    for (const [id, title] of expected) {
      await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
      await RNTL.act(async () => view.rerender(<TutorialOverlay />));
      await RNTL.waitFor(() => expect(tutorialStatic.getTutorial().step).toBe(indexOf(id)));
      await RNTL.waitFor(() => expect(RNTL.screen.getByText(title)).toBeTruthy());
      expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull(); // information only: what is lit cannot be pressed
      expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy();
    }
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('alerts-bell'));
    expect(mockRouter.replace).not.toHaveBeenCalled(); // still on Stats
  });

  test('Back walks the same way in reverse, ending at the Stats introduction, with no navigation', async () => {
    await start(indexOf('stats-mood'));
    targetsStatic.tutorialTarget('stats-mood')(fake(16, 200, 358, 160));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-back')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-back'));
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('stats-reflect'));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('Spanish: the Stats steps speak Spanish', async () => {
    await start(indexOf('stats-mood'), 'es');
    targetsStatic.tutorialTarget('stats-mood')(fake(16, 200, 358, 160));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('Mi recorrido de ánimo')).toBeTruthy());
    expect(RNTL.screen.getByText(/Cada estado de ánimo que registras/)).toBeTruthy();
    expect(RNTL.screen.getByText('Paso 19 de 23')).toBeTruthy();
  });

  test('the overlay runs the section\'s reveal BEFORE it measures it, and then lights the section where it ended up', async () => {
    await start(indexOf('stats-lifetime'));
    let scrolled = false;
    const order: string[] = [];
    targetsStatic.tutorialTarget('stats-lifetime')({
      measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => {
        order.push(scrolled ? 'measure-after-scroll' : 'measure-before-scroll');
        cb(16, scrolled ? 150 : 1400, 358, 260); // far below the window until the page is scrolled
      },
    });
    targetsStatic.registerTutorialReveal('stats-lifetime', async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
      scrolled = true;
      order.push('scroll');
    });
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(order).toContain('measure-after-scroll'));
    expect(order[0]).toBe('scroll');
    expect(order).not.toContain('measure-before-scroll');
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
  });

  test('a section the page cannot show (never registered) cannot trap the player: after a moment the message is centred with Next and Skip', async () => {
    jest.useFakeTimers();
    try {
      await start(indexOf('stats-categories'));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.act(async () => { jest.advanceTimersByTime(3200); });
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
      expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy();
      await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
      expect(tutorialStatic.getTutorial().step).toBe(indexOf('stats-reflect'));
    } finally {
      jest.useRealTimers();
    }
  });

  test('phone on its side: the message and the lit part of a tall section never overlap', async () => {
    sizeTo(915, 412);
    await start(indexOf('stats-categories'));
    targetsStatic.tutorialTarget('stats-categories')(fake(18, 62, 879, 420)); // revealed: top just under the header, taller than the window
    await RNTL.render(<TutorialOverlay />);
    await RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 400)); });
    const style = ReactNative.StyleSheet.flatten(RNTL.screen.getByTestId('tutorial-bubble').props.style) as { left: number; top: number; width: number };
    expect(style.top).toBeGreaterThanOrEqual(0);
    expect(style.left).toBeGreaterThanOrEqual(0);
    expect(style.left + style.width).toBeLessThanOrEqual(915);
    expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy();
    expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy();
  });
});
