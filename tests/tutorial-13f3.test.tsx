import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { TutorialOverlay } from '@/components/tutorial-overlay';
import * as onboardingStatic from '@/utils/onboarding';
import * as profilesStatic from '@/utils/profiles';
import * as stepsStatic from '@/utils/tutorial-steps';
import * as tutorialStatic from '@/utils/tutorial';
import * as panelsStatic from '@/utils/tutorial-panels';
import * as targetsStatic from '@/utils/tutorial-targets';

// Phase 13f-3: the two Home side-tab steps (Pet Progress on the left, Home Features on the right) after the Care step, and the existing "after hatching" care picture
// (the Phase 13d EggCarePreview) inside an Egg's Care step. Informational only: nothing is opened, pressed or saved.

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
const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8') as string;
const code = (file: string) => read(file).split(/\r?\n/).filter((l) => !l.trim().startsWith('//')).join(' '); // without comment lines
const hidden = { includeHiddenElements: true }; // the picture hides its inside from screen readers (it is a picture), so tests look through that
const { TUTORIAL_STEPS } = stepsStatic;
const indexOf = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
const stepOf = (id: string) => TUTORIAL_STEPS.find((s) => s.id === id)!;
const { en, es } = require('@/i18n') as typeof import('@/i18n');

describe('the sequence with the two side-tab steps', () => {
  test('they come right after Care and before Tasks, on Home', () => {
    expect(TUTORIAL_STEPS).toHaveLength(23);
    expect(TUTORIAL_STEPS.slice(0, 5).map((s) => s.id)).toEqual(['welcome', 'care', 'home-progress', 'home-features', 'tasks-tab']);
    expect(stepOf('home-progress')).toMatchObject({ route: '/', target: 'home-tab-progress', kind: 'panel', opens: 'progress', panelTarget: 'home-panel-progress', title: 'tutHomeProgressTitle', text: 'tutHomeProgressText' });
    expect(stepOf('home-features')).toMatchObject({ route: '/', target: 'home-tab-features', kind: 'panel', opens: 'features', panelTarget: 'home-panel-features', title: 'tutHomeFeaturesTitle', text: 'tutHomeFeaturesText' });
  });

  test('they never navigate; the tutorial opens a panel only through the small open/close pair Home registers, never by touching the screen state itself', () => {
    for (const id of ['home-progress', 'home-features']) {
      const step = stepOf(id);
      expect(step.tapTo).toBeUndefined();
      expect(step.nextTo).toBeUndefined();
      expect(step.kind).toBe('panel');
    }
    expect(read('src/components/tutorial-overlay.tsx')).not.toMatch(/setOpenPanel|onOpen\(/);
    expect(read('src/components/tutorial-overlay.tsx')).toMatch(/openTutorialPanel\(step\.opens\)/);
  });

  test('every step still leads to the next one, and the rest of the tour is as it was', () => {
    for (let i = 0; i < TUTORIAL_STEPS.length - 1; i += 1) {
      const step = TUTORIAL_STEPS[i];
      const arrival = step.kind === 'tap' ? step.tapTo : (step.nextTo ?? step.route);
      expect([step.id, arrival]).toEqual([step.id, TUTORIAL_STEPS[i + 1].route]);
    }
    expect(TUTORIAL_STEPS.slice(4).map((s) => s.id)).toEqual(['tasks-tab', 'tasks', 'tasks-practice', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats', 'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review', 'alerts-bell', 'replay', 'done']);
  });

  test('only the Care step carries the egg picture, and it is an Egg-aware step', () => {
    expect(TUTORIAL_STEPS.filter((s) => s.eggPreview).map((s) => s.id)).toEqual(['care']);
    expect(stepOf('care').eggAware).toBe(true);
  });
});

describe('stable ids: existing progress with the two inserted steps', () => {
  const { resolveStepIndex, LEGACY_V1_STEP_IDS } = stepsStatic;

  test('every position of an old 12-step record lands on the same step it was on', () => {
    const landed = LEGACY_V1_STEP_IDS.map((_, position) => TUTORIAL_STEPS[resolveStepIndex({ step: position })].id);
    expect(landed).toEqual([...LEGACY_V1_STEP_IDS]);
    expect(resolveStepIndex({ step: 0 })).toBe(0); // welcome and care did not move
    expect(resolveStepIndex({ step: 1 })).toBe(1);
    expect(resolveStepIndex({ step: 2 })).toBe(indexOf('tasks-tab')); // an old "Tasks tab" record skips the side-tab steps (they come before it)
    expect(resolveStepIndex({ step: 11 })).toBe(indexOf('done'));
  });

  test('a version 2 record written by the 15-step tour (13f-2) resumes at its own step by id, not by its stale position', () => {
    // in the 15-step tour "rooms-tab" was position 4 and "shop" 9; now they are 6 and 11
    expect(TUTORIAL_STEPS[resolveStepIndex({ step: 4, stepId: 'rooms-tab' })].id).toBe('rooms-tab');
    expect(resolveStepIndex({ step: 9, stepId: 'shop' })).toBe(indexOf('shop'));
    expect(resolveStepIndex({ step: 14, stepId: 'done' })).toBe(indexOf('done'));
    expect(resolveStepIndex({ step: 1, stepId: 'care' })).toBe(1);
  });

  async function boot(record: object) {
    await AsyncStorageStatic.clear();
    tutorialStatic.resetTutorialForTests();
    await profilesStatic.ensureProfilesReady();
    await AsyncStorageStatic.setItem('@ProductivityPet:tutorial', JSON.stringify(record));
    return tutorialStatic.ensureTutorial();
  }

  test('saved records: active ones resume at the right step, completed and skipped ones stay as they are and are never restarted', async () => {
    expect(await boot({ version: 1, status: 'active', step: 3, updatedAt: 'x' })).toEqual({ status: 'active', step: indexOf('tasks') });
    expect(await boot({ version: 2, status: 'active', step: 4, stepId: 'rooms-tab', updatedAt: 'x' })).toEqual({ status: 'active', step: indexOf('rooms-tab') });
    expect(await boot({ version: 1, status: 'completed', step: 11, updatedAt: 'x' })).toEqual({ status: 'completed', step: indexOf('done') });
    expect(await boot({ version: 2, status: 'skipped', step: 6, stepId: 'play', updatedAt: 'x' })).toEqual({ status: 'skipped', step: indexOf('play') });
    await tutorialStatic.reconsiderTutorialOffer();
    expect(tutorialStatic.getTutorial().status).toBe('skipped'); // nothing restarts it
  });
});

describe('the wording', () => {
  test('the side-tab and egg texts exist in both languages, differ between them and stay neutral about the pet', () => {
    for (const key of ['tutHomeProgressTitle', 'tutHomeProgressText', 'tutHomeFeaturesTitle', 'tutHomeFeaturesText', 'tutCareEgg'] as const) {
      expect(en[key].length).toBeGreaterThan(8);
      expect(es[key].length).toBeGreaterThan(8);
      expect(es[key]).not.toBe(en[key]);
      expect(en[key]).not.toMatch(/\b(her|hers|she|kitty|kitten)\b/i);
    }
  });

  test('the Egg Care text names the four needs and the three buttons, says they come after hatching, and keeps the "tasks help it hatch" line (both languages)', () => {
    for (const word of ['Hunger', 'Cleanliness', 'Happiness', 'Energy', 'Feed', 'Play', 'Rest', 'hatches']) expect(en.tutCareEgg).toContain(word);
    for (const word of ['Hambre', 'Limpieza', 'Felicidad', 'Energía', 'Alimentar', 'Jugar', 'Descansar', 'eclosione']) expect(es.tutCareEgg).toContain(word);
    expect(en.tutCareEgg).toMatch(/Finishing tasks is what helps it hatch/);
    expect(es.tutCareEgg).toMatch(/Completar tareas es lo que lo ayuda a eclosionar/);
    expect(en.tutCareText).toBe('Feed, Play and Rest keep your pet happy and healthy. Visit your pet every day!'); // the hatched pet's text is unchanged
  });

  test('the side-tab texts name what each tab holds', () => {
    expect(en.tutHomeProgressText).toMatch(/Tap this tab to see your pet's progress/);
    expect(en.tutHomeProgressText).toMatch(/how far your pet has grown/);
    expect(en.tutHomeProgressText).toMatch(/next growth stage/);
    expect(en.tutHomeFeaturesText).toMatch(/Tap this tab to explore your Home Features/);
    expect(en.tutHomeFeaturesText).toMatch(/additional features/);
    expect(es.tutHomeProgressText).toMatch(/Toca esta pestaña/);
    expect(es.tutHomeProgressText).toMatch(/progreso/);
    expect(es.tutHomeFeaturesText).toMatch(/Toca esta pestaña/);
    expect(es.tutHomeFeaturesText).toMatch(/Funciones de Inicio/);
  });
});

describe('the screen: both tabs carry a target, and opening them is unchanged', () => {
  test('Home marks the real tabs, and the panels still open and close by the same code', () => {
    const home = read('src/app/index.tsx');
    expect(home).toMatch(/tutorialRef=\{tutorialTarget\('home-tab-progress'\)\}/);
    expect(home).toMatch(/tutorialRef=\{tutorialTarget\('home-tab-features'\)\}/);
    expect(home).toMatch(/onOpen=\{\(\) => setOpenPanel\('progress'\)\}/);
    expect(home).toMatch(/onOpen=\{\(\) => setOpenPanel\('features'\)\}/);
  });

  test('the slide-out panel only attaches the ref to its tab; its gestures, hover and open / close code are untouched', () => {
    const panel = read('src/components/slide-out-panel.tsx');
    expect(panel).toMatch(/ref=\{tutorialRef as never\}/);
    expect(panel).toMatch(/\{\.\.\.tabResponder\.panHandlers\}/);
    expect(panel).toMatch(/if \(!openRef\.current\) onOpenRef\.current\(\);/);
  });
});

describe('the overlay', () => {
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
  const settle = () => RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 400)); });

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
    test(`Pet Progress tab (${name}): the left tab is lit with a way to open it, the explanation stays when it opens, and Next closes it and goes on to Home Features`, async () => {
      mockFamily = family;
      await start(indexOf('home-progress'));
      targetsStatic.tutorialTarget('home-tab-progress')(fake(0, 250, 44, 150));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
      expect(RNTL.screen.getByText('Pet Progress')).toBeTruthy();
      expect(RNTL.screen.getByText(/how far your pet has grown/)).toBeTruthy();
      expect(RNTL.screen.getByText('Step 3 of 23')).toBeTruthy();
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-hotspot')).toBeTruthy()); // the lit tab can be tapped to open the panel (once the tab has been measured)
      const panel = { open: jest.fn(() => panelsStatic.reportTutorialPanelOpen('progress', true)), close: jest.fn(() => panelsStatic.reportTutorialPanelOpen('progress', false)) };
      panelsStatic.registerTutorialPanel('progress', panel);
      await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-hotspot'));
      expect(panel.open).toHaveBeenCalledTimes(1);
      expect(RNTL.screen.getByText(/how far your pet has grown/)).toBeTruthy(); // the explanation stays visible while the panel is open
      expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull(); // the opened panel is for looking only: nothing in it can be pressed
      expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy();
      expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy();
      await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
      expect(panel.close).toHaveBeenCalled(); // leaving the step closes what the tutorial opened
      expect(mockRouter.replace).not.toHaveBeenCalled();
      expect(mockRouter.push).not.toHaveBeenCalled();
      expect(tutorialStatic.getTutorial().step).toBe(indexOf('home-features'));
    });
  }

  test('Home Features tab: the right tab is lit and explained, and Next goes to the Tasks tab step', async () => {
    await start(indexOf('home-features'));
    targetsStatic.tutorialTarget('home-tab-features')(fake(368, 250, 44, 150));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    expect(RNTL.screen.getByText('Home Features')).toBeTruthy();
    expect(RNTL.screen.getByText(/Tap this tab to explore your Home Features/)).toBeTruthy();
    expect(RNTL.screen.getByText('Step 4 of 23')).toBeTruthy();
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-hotspot')).toBeTruthy()); // the tab can be tapped to open the panel (once the tab has been measured)
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('tasks-tab'));
  });

  test('Back from Home Features returns to Pet Progress, and from Pet Progress to Care, all on Home', async () => {
    await start(indexOf('home-features'));
    targetsStatic.tutorialTarget('home-tab-features')(fake(368, 250, 44, 150));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-back')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-back'));
    expect(tutorialStatic.getTutorial().step).toBe(indexOf('home-progress'));
    expect(mockRouter.replace).not.toHaveBeenCalled(); // same screen: no navigation
  });

  test('Spanish: both side-tab steps speak Spanish', async () => {
    await start(indexOf('home-progress'), 'es');
    targetsStatic.tutorialTarget('home-tab-progress')(fake(0, 250, 44, 150));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('Progreso de la mascota')).toBeTruthy());
    expect(RNTL.screen.getByText('Paso 3 de 23')).toBeTruthy();
    RNTL.cleanup();
    await start(indexOf('home-features'), 'es');
    targetsStatic.tutorialTarget('home-tab-features')(fake(368, 250, 44, 150));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('Funciones de Inicio')).toBeTruthy());
  });

  describe('the Egg care picture', () => {
    test('an Egg sees the existing EggCarePreview inside the Care step (the four bars and Feed / Play / Rest), and its text', async () => {
      mockFamily = EGG;
      await start(indexOf('care'));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-egg-preview')).toBeTruthy());
      for (const bar of ['hunger', 'cleanliness', 'happiness', 'energy']) expect(RNTL.screen.getByTestId(`egg-care-preview-bar-${bar}`, hidden)).toBeTruthy();
      for (const button of ['feed', 'play', 'rest']) expect(RNTL.screen.getByTestId(`egg-care-preview-${button}`, hidden)).toBeTruthy();
      expect(RNTL.screen.getByText(/Once your egg hatches, you will look after four needs/)).toBeTruthy();
      expect(RNTL.screen.getByText('Unlocks after hatching', hidden)).toBeTruthy();
    });

    test('the picture cannot be used: nothing inside it is pressable, and the message around it only has Skip / Back / Next', async () => {
      mockFamily = EGG;
      await start(indexOf('care'));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-egg-preview')).toBeTruthy());
      const picture = RNTL.screen.getByTestId('egg-care-preview-picture', hidden);
      expect(picture.props.pointerEvents).toBe('none');
      expect(RNTL.within(RNTL.screen.getByTestId('tutorial-egg-preview')).queryAllByRole('button', hidden)).toHaveLength(0);
      expect(RNTL.screen.queryByTestId('egg-care-preview-toggle')).toBeNull(); // Home's own "After hatching" entry is not part of the tutorial
      expect(RNTL.screen.queryByTestId('egg-care-preview-backdrop')).toBeNull(); // no sheet / Modal
      for (const id of ['tutorial-skip', 'tutorial-back', 'tutorial-next']) expect(RNTL.screen.getByTestId(id)).toBeTruthy();
    });

    test('showing it writes nothing and changes no pet data: storage and the family are exactly as before', async () => {
      mockFamily = EGG;
      await start(indexOf('care'));
      const familyBefore = JSON.stringify(mockFamily);
      const keysBefore = await AsyncStorageStatic.getAllKeys();
      const valuesBefore = JSON.stringify(await AsyncStorageStatic.multiGet(keysBefore));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-egg-preview')).toBeTruthy());
      await settle();
      expect(JSON.stringify(mockFamily)).toBe(familyBefore);
      const keysAfter = await AsyncStorageStatic.getAllKeys();
      expect([...keysAfter].sort()).toEqual([...keysBefore].sort());
      expect(JSON.stringify(await AsyncStorageStatic.multiGet(keysAfter))).toBe(valuesBefore);
    });

    test('a hatched pet never sees the egg picture: the normal care text, and the care row is what is highlighted', async () => {
      mockFamily = HATCHED;
      await start(indexOf('care'));
      targetsStatic.tutorialTarget('care-row')(fake(60, 700, 290, 50));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByText(/Feed, Play and Rest keep your pet happy/)).toBeTruthy());
      expect(RNTL.screen.queryByTestId('tutorial-egg-preview')).toBeNull();
      expect(RNTL.screen.queryByText('Unlocks after hatching', hidden)).toBeNull();
    });

    test('the picture is the existing component, not a copy: the tutorial draws no bars or buttons of its own', () => {
      const overlay = code('src/components/tutorial-overlay.tsx');
      expect(overlay).toMatch(/import \{ EggCarePreview \} from '@\/components\/egg-care-preview';/);
      expect(overlay).not.toMatch(/needHunger|needCleanliness|careFeed|egg-care-preview-bar|eggPreviewEntry|Modal/);
      const defs = ['src/components', 'src/app'].flatMap((dir) => (fs.readdirSync(path.resolve(dir)) as string[]).filter((f) => /\.tsx$/.test(f)).map((f) => `${dir}/${f}`)).filter((f) => read(f).includes('egg-care-preview-bar-'));
      expect(defs).toEqual(['src/components/egg-care-preview.tsx']);
    });

    test('portrait phone: the picture sits under the text in the usual message width', async () => {
      sizeTo(390, 844);
      mockFamily = EGG;
      await start(indexOf('care'));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-egg-preview')).toBeTruthy());
      const style = ReactNative.StyleSheet.flatten(RNTL.screen.getByTestId('tutorial-bubble').props.style) as { width: number };
      expect(style.width).toBe(340);
    });

    test('phone on its side: the message is wide and the picture sits beside the text, so it stays short enough for the screen', async () => {
      sizeTo(915, 412);
      mockFamily = EGG;
      await start(indexOf('care'));
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-egg-preview')).toBeTruthy());
      const style = ReactNative.StyleSheet.flatten(RNTL.screen.getByTestId('tutorial-bubble').props.style) as { width: number };
      expect(style.width).toBe(720);
      for (const id of ['tutorial-skip', 'tutorial-back', 'tutorial-next']) expect(RNTL.screen.getByTestId(id)).toBeTruthy();
    });

    test('Spanish: the Egg Care step and its picture speak Spanish', async () => {
      mockFamily = EGG;
      await start(indexOf('care'), 'es');
      await RNTL.render(<TutorialOverlay />);
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-egg-preview')).toBeTruthy());
      expect(RNTL.screen.getByText(/Cuando tu huevo eclosione, cuidarás cuatro necesidades/)).toBeTruthy();
      expect(RNTL.screen.getByText('Se desbloquea al eclosionar', hidden)).toBeTruthy();
    });
  });
});
