import * as RNTL from '@testing-library/react-native';

import * as homeFitStatic from '@/utils/home-fit';
import * as layoutStatic from '@/utils/tutorial-layout';
import * as stepsStatic from '@/utils/tutorial-steps';
import * as targetsStatic from '@/utils/tutorial-targets';

// Checkpoint 13f-5: (1) the scroll reveal on large desktop windows (the 1.5x CSS zoom) puts the section where it should be, (2) Home keeps Feed / Play / Rest on screen on those windows,
// (3) the tutorial no longer tells the player to tap things the tutorial itself blocks. The 23 steps, their ids and their order are unchanged.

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

const fs = require('fs');
const path = require('path');
const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8') as string;
const { en, es } = require('@/i18n') as typeof import('@/i18n');
const { TUTORIAL_STEPS } = stepsStatic;

describe('the scroll reveal under the large-window zoom', () => {
  const { useTutorialScrollReveal } = require('@/hooks/use-tutorial-scroll-reveal') as typeof import('@/hooks/use-tutorial-scroll-reveal');

  // A scroll view whose page moves `zoom` screen pixels for every unit of scrollTo (like a page inside CSS `zoom: 1.5`), clamped to [0, maxUnits].
  // Each target sits at a fixed place in the page, in screen pixels at scroll 0.
  function page(viewportTop: number, viewportHeight: number, zoom: number, maxUnits: number, targets: Record<string, { y: number; h: number }>) {
    let units = 0;
    const scrollTo = jest.fn(({ y }: { y: number }) => { units = Math.min(Math.max(0, y), maxUnits); });
    const scrollRef = { current: { scrollTo, measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(0, viewportTop, 1920, viewportHeight) } };
    targetsStatic.resetTutorialTargets();
    for (const [id, t] of Object.entries(targets)) {
      targetsStatic.tutorialTarget(id as never)({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(100, viewportTop + t.y - units * zoom, 1700, t.h) });
    }
    return { scrollTo, scrollRef, rectY: (id: string) => viewportTop + targets[id].y - units * zoom, get units() { return units; }, setUnits: (n: number) => { units = n; } };
  }
  const IDS = ['stats-main', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review'] as const;
  const OPTS = { margin: 84 };

  test('1.5x zoom (1920 x 1080): Categories is put 84 px below the top of the page, not scrolled far past it (the bug: 987 units moved the page 1,480 px)', async () => {
    const env = page(104, 976, 1.5, 986, { 'stats-lifetime': { y: 1100, h: 500 }, 'stats-categories': { y: 1332, h: 639 }, 'stats-reflect': { y: 1900, h: 420 } });
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, OPTS));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-categories');
    const top = env.rectY('stats-categories');
    expect(top).toBeGreaterThanOrEqual(104 + 84 - 2); // its heading is below the app header, never above the top of the page
    expect(top).toBeLessThan(104 + 976);
    expect(env.scrollTo.mock.calls.length).toBeLessThanOrEqual(3);
  });

  test('the zoom is learned from what the first scroll did, so a later reveal needs one scroll only', async () => {
    const env = page(104, 976, 1.5, 3000, { 'stats-lifetime': { y: 1000, h: 400 }, 'stats-categories': { y: 1800, h: 500 }, 'stats-reflect': { y: 2600, h: 400 } });
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, OPTS));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-lifetime');
    expect(env.rectY('stats-lifetime')).toBeGreaterThanOrEqual(104 + 84 - 2);
    expect(env.rectY('stats-lifetime')).toBeLessThanOrEqual(104 + 976 - 84 + 2);
    env.scrollTo.mockClear();
    await targetsStatic.revealTutorialTarget('stats-categories');
    expect(env.scrollTo).toHaveBeenCalledTimes(1);
    expect(env.rectY('stats-categories')).toBeGreaterThanOrEqual(104 + 84 - 2);
  });

  test('going back up under the zoom (Back to the Stats introduction) returns the page to the top', async () => {
    const env = page(104, 976, 1.5, 986, { 'stats-main': { y: 20, h: 90 }, 'stats-categories': { y: 1332, h: 639 } });
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, OPTS));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-categories');
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: env.units } } } as never);
    await targetsStatic.revealTutorialTarget('stats-main');
    expect(env.units).toBe(0);
    expect(env.rectY('stats-main')).toBeGreaterThanOrEqual(104);
  });

  test('without any zoom (phones, ordinary windows) the first scroll is exact, as before: one scrollTo, the same offset the plain rule gives', async () => {
    const env = page(110, 734, 1, 5000, { 'stats-lifetime': { y: 760, h: 260 } });
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, OPTS));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('stats-lifetime');
    expect(env.scrollTo).toHaveBeenCalledTimes(1);
    expect((env.scrollTo.mock.calls[0][0] as { y: number }).y).toBe(layoutStatic.revealScrollTop({ x: 100, y: 110 + 760, width: 1700, height: 260 }, { top: 110, height: 734 }, 0, 84));
  });

  test('a page that cannot scroll any further never loops: at most three tries, and nothing throws', async () => {
    const env = page(104, 976, 1.5, 50, { 'stats-reflect': { y: 2600, h: 420 } }); // the page ends long before the section
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, OPTS));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await expect(targetsStatic.revealTutorialTarget('stats-reflect')).resolves.toBeUndefined();
    expect(env.scrollTo.mock.calls.length).toBeLessThanOrEqual(3);
  });

  test('a section already where it should be is left alone, and the Tasks and Alerts hooks (one id, no options) behave the same way', async () => {
    const env = page(110, 734, 1.5, 3000, { 'tasks-list': { y: 200, h: 120 }, 'replay-card': { y: 5000, h: 170 } });
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(['tasks-list', 'replay-card'] as const, env.scrollRef as never));
    hook.result.current.onScroll({ nativeEvent: { contentOffset: { y: 0 } } } as never);
    await targetsStatic.revealTutorialTarget('tasks-list');
    expect(env.scrollTo).not.toHaveBeenCalled();
    await targetsStatic.revealTutorialTarget('replay-card');
    const bottom = env.rectY('replay-card') + 170;
    expect(env.rectY('replay-card')).toBeGreaterThanOrEqual(110);
    expect(bottom).toBeLessThanOrEqual(110 + 734 + 2); // Replay card fully on screen under the zoom too
  });

  test('unmounting still removes every reveal', async () => {
    const env = page(104, 976, 1.5, 986, {});
    const hook = await RNTL.renderHook(() => useTutorialScrollReveal(IDS, env.scrollRef as never, OPTS));
    expect(IDS.every((id) => targetsStatic.hasTutorialReveal(id))).toBe(true);
    await RNTL.act(async () => { hook.unmount(); });
    expect(IDS.some((id) => targetsStatic.hasTutorialReveal(id))).toBe(false);
  });
});

describe('Home keeps Feed / Play / Rest on screen on large desktop windows', () => {
  const { petFitScaleFor, MIN_PET_FIT_SCALE } = homeFitStatic;

  test('without a zoom the rule is exactly what Home always did (fits: 1, too tall: room / group, never below 0.45)', () => {
    const old = (room: number, group: number) => (room > 0 && group > room ? Math.max(0.45, room / group) : 1);
    for (const [room, group] of [[0, 500], [500, 0], [500, 400], [500, 500], [500, 600], [300, 900], [100, 900], [412, 650]]) expect(petFitScaleFor(room, group)).toBe(old(room, group));
    expect(MIN_PET_FIT_SCALE).toBe(0.45);
  });

  test('with the 1.5x zoom the group is compared at its zoomed height: 1440 x 900 and 1536 x 730 now shrink it to fit', () => {
    // the measured group height is the layout height; its shown height is 1.5 times that
    expect(petFitScaleFor(520, 460, 1.5)).toBeCloseTo(520 / 690, 5); // 690 shown > 520: shrunk
    expect(petFitScaleFor(900, 600, 1.5)).toBe(1); // 900 shown = 900 room: fits
    expect(petFitScaleFor(1000, 600, 1.5)).toBe(1); // a tall window (1920 x 1080) is not shrunk
    expect(petFitScaleFor(100, 900, 1.5)).toBe(0.45);
    // after the scale, the shown group fits the room
    const scale = petFitScaleFor(520, 460, 1.5);
    expect(460 * 1.5 * scale).toBeLessThanOrEqual(520 + 0.001);
  });

  test('bad numbers never break Home: no room yet, zero or negative zoom', () => {
    expect(petFitScaleFor(0, 500, 1.5)).toBe(1);
    expect(petFitScaleFor(Number.NaN, 500, 1.5)).toBe(1);
    expect(petFitScaleFor(500, 600, 0)).toBe(500 / 600);
    expect(petFitScaleFor(500, 600, -2)).toBe(500 / 600);
  });

  test('Home passes the large-window zoom only when it is really applied (web, large), and nothing else about its layout changed', () => {
    const home = read('src/app/index.tsx');
    expect(home).toMatch(/const petFitScale = petFitScaleFor\(overlayHeight, petGroupHeight, homeZoom \? LARGE_ZOOM\.home : 1\);/);
    expect(home).toMatch(/import \{ petFitScaleFor \} from '@\/utils\/home-fit';/);
    expect(home).toMatch(/const homeZoom = largeZoomStyle\(large, LARGE_ZOOM\.home\);/);
    expect(home).toMatch(/onLayout=\{\(event\) => setPetGroupHeight\(event\.nativeEvent\.layout\.height\)\}/);
    expect(home).toMatch(/transform: \[\{ scale: petFitScale < 1 \? petFitScale : 1 \}\], transformOrigin: 'top'/);
    expect(home).not.toMatch(/Math\.max\(0\.45, overlayHeight \/ petGroupHeight\)/); // the old, zoom-blind formula is gone
  });
});

describe('the wording: nothing tells the player to tap what the tutorial blocks', () => {
  // (the practice step is the one information step that asks for a press: of its OWN pretend card, not of a control the tutorial blocks; its wording is checked in tutorial-13g2.test.tsx)
  const infoSteps = TUTORIAL_STEPS.filter((s) => s.kind === 'info' && !s.practice);
  const tapEn = /\b[Tt]ap\b|\bpress\b|\bclick\b/;
  const tapEs = /\b[Tt]oca(r|la|lo|n)?\b|\b[Pp]ulsa\b|\b[Hh]az clic\b/;

  test('no information step (English or Spanish, any wording variant) says to tap, press or click', () => {
    for (const step of infoSteps) {
      for (const key of [step.title, step.text, step.childText, step.eggText].filter(Boolean) as (keyof typeof en)[]) {
        expect([step.id, key, tapEn.test(en[key] as string)]).toEqual([step.id, key, false]);
        expect([step.id, key, tapEs.test(es[key] as string)]).toEqual([step.id, key, false]);
      }
    }
  });

  test('the steps where the player really taps still say so (tap steps and the Take me there button)', () => {
    for (const step of TUTORIAL_STEPS.filter((s) => s.kind === 'tap')) {
      expect([step.id, tapEn.test(en[step.text] as string) || /Take me|peek/.test(en[step.text] as string)]).toEqual([step.id, true]);
    }
    expect(en.tutTapHint).toBe('Tap the glowing button');
    expect(es.tutTapHint).toBe('Toca el botón brillante');
  });

  test('the side tabs, Rooms, Lifetime, Categories, Mood and Year point to "after the tour" instead, in both languages', () => {
    expect(en.tutHomeProgressText).toMatch(/after the tour/);
    expect(en.tutHomeFeaturesText).toMatch(/after the tour/);
    expect(en.tutRoomsText).toMatch(/after the tour/);
    expect(en.tutLifetimeText).toMatch(/after the tour/);
    expect(en.tutCategoryText).toMatch(/after the tour/);
    expect(en.tutMoodText).toMatch(/after the tour/);
    expect(en.tutYearText).toMatch(/after the tour/);
    for (const key of ['tutHomeProgressText', 'tutHomeFeaturesText', 'tutRoomsText', 'tutLifetimeText', 'tutCategoryText', 'tutMoodText', 'tutYearText'] as const) expect(es[key]).toMatch(/después del recorrido/);
  });

  test('the Reflect step no longer repeats what the next two steps say, and still introduces them', () => {
    expect(en.tutReflectText).not.toMatch(/Mood Journey|Year in Review/);
    expect(es.tutReflectText).not.toMatch(/recorrido de ánimo|año en resumen/);
    expect(en.tutMoodText).toMatch(/mood/);
    expect(en.tutYearText).toMatch(/year/);
    expect(en.tutReflectText).toMatch(/Two pages/);
    expect(es.tutReflectText).toMatch(/dos páginas/);
    expect(en.tutReflectText.length).toBeLessThan(90);
  });

  test('every tutorial string still has both languages, and the changed ones differ between them', () => {
    const keys = Object.keys(en).filter((k) => k.startsWith('tut')) as (keyof typeof en)[];
    for (const key of keys) {
      expect([key, typeof es[key]]).toEqual([key, 'string']);
      expect([key, (es[key] as string).length > 0]).toEqual([key, true]);
    }
    for (const key of ['tutRoomsText', 'tutHomeProgressText', 'tutHomeFeaturesText', 'tutLifetimeText', 'tutCategoryText', 'tutReflectText', 'tutMoodText', 'tutYearText', 'tutTasksText', 'tutTasksChild'] as const) expect(es[key]).not.toBe(en[key]);
  });

  test('the texts that other tests rely on are intact (what each Stats text names)', () => {
    expect(en.tutLifetimeText).toMatch(/tasks/i);
    expect(en.tutLifetimeText).toMatch(/Paw Tokens/);
    expect(en.tutLifetimeText).toMatch(/streak/i);
    for (const c of ['Study', 'Exercise', 'Clean', 'Health', 'Personal']) expect(en.tutCategoryText).toContain(c);
    for (const c of ['Estudio', 'Ejercicio', 'Limpieza', 'Salud', 'Personal']) expect(es.tutCategoryText).toContain(c);
  });
});

describe('nothing else changed: the 23 steps, their ids and order, and the saved progress', () => {
  test('the same 23 steps in the same order', () => {
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks', 'tasks-practice', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats',
      'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review', 'alerts-bell', 'replay', 'done',
    ]);
    expect(stepsStatic.TUTORIAL_LENGTH).toBe(23);
  });

  test('the progress code and the data code are untouched by this checkpoint (the checkpoint only touches the reveal hook, Home\'s fit, a new fit helper and the texts)', () => {
    const touched = ['src/utils/tutorial.ts', 'src/utils/pet-family.ts', 'src/utils/paw-tokens.ts', 'src/utils/tasks.ts', 'src/utils/profiles.ts'];
    for (const file of touched) expect(read(file)).not.toMatch(/home-fit|petFitScaleFor|use-tutorial-scroll-reveal/);
    expect(read('src/utils/home-fit.ts')).not.toMatch(/AsyncStorage|setItem|writeScoped|pet-family|paw-tokens/);
  });
});
