import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { TutorialOverlay } from '@/components/tutorial-overlay';
import * as onboardingStatic from '@/utils/onboarding';
import * as profilesStatic from '@/utils/profiles';
import * as tutorialStatic from '@/utils/tutorial';
import * as targetsStatic from '@/utils/tutorial-targets';

// The tutorial overlay itself: the highlighted control's hotspot navigates, an information step blocks and uses Next, a missing target cannot trap the
// player, Skip and Back always work, and it speaks English and Spanish. (The geometry, the flow, and the saved progress are in tutorial.test.tsx.)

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
let mockFamily: unknown = { pets: [{ id: 'p1', growthUnits: 20 * 27720, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' }; // a hatched pet unless a test says otherwise
jest.mock('@/hooks/use-pet-family', () => ({ usePetFamily: () => mockFamily }));
jest.mock('@/utils/assigned-tasks', () => ({ useIsChildProfile: () => false }));

const idx = (id: string) => (require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps')).TUTORIAL_STEPS.findIndex((s) => s.id === id);

describe('the overlay', () => {
  const ReactNative = require('react-native') as typeof import('react-native');
  const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });

  async function start(stepIndex: number) {
    await AsyncStorageStatic.clear();
    tutorialStatic.resetTutorialForTests();
    targetsStatic.resetTutorialTargets();
    await onboardingStatic.setLanguage('en');
    await profilesStatic.ensureProfilesReady();
    await tutorialStatic.ensureTutorial();
    tutorialStatic.startTutorial();
    tutorialStatic.goToTutorialStep(stepIndex);
    return { tutorial: tutorialStatic, targets: targetsStatic, TutorialOverlay };
  }
  const fake = (x: number, y: number, width: number, height: number) => ({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(x, y, width, height) });

  beforeEach(() => {
    mockRouter.push.mockClear();
    mockRouter.replace.mockClear();
    mockPath = '/';
    sizeTo(412, 915);
    mockFamily = { pets: [{ id: 'p1', growthUnits: 20 * 27720, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' };
  });
  afterEach(() => {
    jest.restoreAllMocks();
    RNTL.cleanup();
  });

  test('a tap step dims the screen, lights the real tab, and its hotspot goes to Tasks; arriving there moves the tour on', async () => {
    const { tutorial, targets, TutorialOverlay } = await start(idx('tasks-tab')); // "tasks-tab"
    targets.tutorialTarget('tab-tasks')(fake(120, 40, 80, 36));
    const view = await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-hotspot')).toBeTruthy());
    expect(RNTL.screen.getByText('Step 5 of 17')).toBeTruthy();
    expect(RNTL.screen.getByText('Tap the glowing button')).toBeTruthy();
    expect(RNTL.screen.getByText('Skip tutorial')).toBeTruthy();
    expect(RNTL.screen.getByText('Back')).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-hotspot'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/tasks');
    expect(tutorial.getTutorial().step).toBe(idx('tasks-tab')); // it moves on only when the route really changes

    mockPath = '/tasks';
    targets.tutorialTarget('tasks-list')(fake(16, 120, 380, 56));
    await RNTL.act(async () => view.rerender(<TutorialOverlay />));
    await RNTL.waitFor(() => expect(tutorial.getTutorial().step).toBe(idx('tasks')));
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('Your tasks')).toBeTruthy());
    expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy(); // an information step: Next, no hotspot
    expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull();
  });

  test('an information step blocks the control and Next navigates where the tour goes next (Rooms goes Home, Games goes to the Shop)', async () => {
    const { tutorial, targets, TutorialOverlay } = await start(idx('rooms')); // "rooms"
    mockPath = '/rooms';
    targets.tutorialTarget('rooms-grid')(fake(16, 120, 380, 600));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    expect(tutorial.getTutorial().step).toBe(idx('play'));
  });

  test('Skip is always there, ends the tour for good, and Back returns to the previous screen', async () => {
    const { tutorial, targets, TutorialOverlay } = await start(idx('tasks')); // "tasks"
    mockPath = '/tasks';
    targets.tutorialTarget('tasks-list')(fake(16, 120, 380, 56));
    const view = await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-back')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-back'));
    expect(tutorial.getTutorial().step).toBe(idx('tasks-tab'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
    mockPath = '/'; // the router has taken the player Home
    targets.tutorialTarget('tab-tasks')(fake(120, 40, 80, 36));
    await RNTL.act(async () => view.rerender(<TutorialOverlay />));
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-skip'));
    expect(tutorial.getTutorial().status).toBe('skipped');
    await RNTL.waitFor(() => expect(RNTL.screen.queryByTestId('tutorial-overlay')).toBeNull());
  });

  test('a target that never appears cannot trap the player: after a moment the message is centred with a way forward and Skip', async () => {
    jest.useFakeTimers();
    try {
      const { tutorial, TutorialOverlay } = await start(idx('tasks-tab')); // "tasks-tab", no tab registered
      await RNTL.render(<TutorialOverlay />);
      await RNTL.act(async () => {
        jest.advanceTimersByTime(3200);
      });
      await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-take-me')).toBeTruthy());
      expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull();
      expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy();
      await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-take-me'));
      expect(mockRouter.replace).toHaveBeenCalledWith('/tasks');
      expect(tutorial.getTutorial().step).toBe(idx('tasks-tab'));
    } finally {
      jest.useRealTimers();
    }
  });

  test('off its screen (Android Back, another tab) nothing is dimmed: a small pill offers Resume or Skip', async () => {
    const { tutorial, TutorialOverlay } = await start(idx('tasks')); // "tasks" belongs to /tasks
    mockPath = '/shop';
    await RNTL.render(<TutorialOverlay />);
    expect(RNTL.screen.getByText('Tutorial paused')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-bubble')).toBeNull();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Resume'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/tasks');
    await RNTL.fireEvent.press(RNTL.screen.getByText('Skip tutorial'));
    expect(tutorial.getTutorial().status).toBe('skipped');
  });

  test('the welcome flow and the parent area never show it, and a finished tutorial shows nothing', async () => {
    const { tutorial, TutorialOverlay } = await start(0);
    mockPath = '/welcome';
    await RNTL.render(<TutorialOverlay />);
    expect(RNTL.screen.queryByTestId('tutorial-overlay')).toBeNull();
    expect(RNTL.screen.queryByText('Tutorial paused')).toBeNull();
    tutorial.skipTutorial();
    mockPath = '/';
    await RNTL.act(async () => undefined);
    expect(RNTL.screen.queryByTestId('tutorial-overlay')).toBeNull();
  });

  const egg = () => ({ pets: [{ id: 'p1', growthUnits: 0, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' });

  test('an Egg has no care buttons: the care step explains at once (no waiting for a missing target) that finishing tasks hatches her', async () => {
    mockFamily = egg();
    await start(1); // "care"
    await RNTL.render(<TutorialOverlay />);
    // no timers advanced and no care row registered: the message is already there, centred, with Next
    expect(RNTL.screen.getByText(/Finishing tasks is what helps it hatch/)).toBeTruthy();
    expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull();
  });

  test('a hatched pet gets the real care buttons highlighted instead', async () => {
    const { targets } = await start(1);
    targets.tutorialTarget('care-row')(fake(60, 700, 290, 50));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText(/Feed, Play and Rest keep your pet happy/)).toBeTruthy());
  });

  test('for an Egg the Play step offers "Take me there" at once and leads to the mini-games', async () => {
    mockFamily = egg();
    await start(idx('play')); // "play"
    await RNTL.render(<TutorialOverlay />);
    expect(RNTL.screen.getByText(/Once your egg hatches, the Play button opens the mini-games/)).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-take-me'));
    expect(mockRouter.push).toHaveBeenCalledWith('/mini-games');
  });

  test('the mini-games step tells an Egg that the Play button opens them once she hatches (the game rules themselves are untouched)', async () => {
    mockFamily = egg();
    const { targets } = await start(idx('games')); // "games"
    mockPath = '/mini-games';
    targets.tutorialTarget('games-grid')(fake(16, 120, 380, 300));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText(/the Play button opens them once your egg hatches/)).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-next'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  test('it waits a moment for the pet to load rather than guessing Egg or hatched', async () => {
    mockFamily = null;
    await start(1);
    await RNTL.render(<TutorialOverlay />);
    expect(RNTL.screen.queryByTestId('tutorial-bubble')).toBeNull();
  });

  test('it speaks Spanish when the app is in Spanish', async () => {
    const { targets, TutorialOverlay } = await start(idx('tasks-tab'));
    await onboardingStatic.setLanguage('es');
    targets.tutorialTarget('tab-tasks')(fake(120, 40, 80, 36));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('Paso 5 de 17')).toBeTruthy());
    expect(RNTL.screen.getByText('Saltar tutorial')).toBeTruthy();
    expect(RNTL.screen.getByText('Toca el botón brillante')).toBeTruthy();
  });
});

describe('Pet Care & Alerts', () => {
  test('the Replay card is on the page and needs no Parent PIN (it only restarts the tutorial record)', () => {
    const fs = require('fs');
    const path = require('path');
    const screen = fs.readFileSync(path.resolve('src/components/pet-alerts-screen.tsx'), 'utf8') as string;
    expect(screen).toMatch(/<ReplayTutorialCard \/>/);
    const card = fs.readFileSync(path.resolve('src/components/replay-tutorial-card.tsx'), 'utf8') as string;
    expect(card).not.toMatch(/parent-gate|parent-session|isParentAccessAllowed|checkParentAction/);
    expect(card).toMatch(/startTutorial\(\)/);
  });
});
