import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { TutorialOverlay } from '@/components/tutorial-overlay';
import * as onboardingStatic from '@/utils/onboarding';
import * as profilesStatic from '@/utils/profiles';
import * as tutorialStatic from '@/utils/tutorial';
import * as targetsStatic from '@/utils/tutorial-targets';

// Phase 13f-1: the tutorial's web keyboard support (arrows, Escape with a confirmation, Tab kept inside, typing left alone) and the reveal call that runs before a target
// is measured. The key rules themselves are tested in tutorial-foundation.test.tsx; here the overlay is driven through a fake `document`.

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
jest.mock('@/hooks/use-pet-family', () => ({ usePetFamily: () => ({ pets: [{ id: 'p1', growthUnits: 20 * 27720, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' }) }));
jest.mock('@/utils/assigned-tasks', () => ({ useIsChildProfile: () => false }));

type Handler = (event: unknown) => void;
const idx = (id: string) => (require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps')).TUTORIAL_STEPS.findIndex((s) => s.id === id);


describe('the tutorial keyboard (web)', () => {
  const ReactNative = require('react-native') as typeof import('react-native');
  const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
  const fake = (x: number, y: number, width: number, height: number) => ({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(x, y, width, height) });
  let listeners: { type: string; handler: Handler; capture: unknown }[] = [];

  function installDocument() {
    (globalThis as { document?: unknown }).document = {
      activeElement: null,
      addEventListener: (type: string, handler: Handler, capture?: unknown) => {
        listeners.push({ type, handler, capture });
      },
      removeEventListener: (type: string, handler: Handler) => {
        listeners = listeners.filter((l) => !(l.type === type && l.handler === handler));
      },
    };
  }
  const press = async (key: string, extra: object = {}) => {
    const event = { key, target: { tagName: 'DIV' }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: jest.fn(), stopPropagation: jest.fn(), ...extra };
    await RNTL.act(async () => {
      listeners.filter((l) => l.type === 'keydown').forEach((l) => l.handler(event));
    });
    return event;
  };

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
  async function showInfoStep() {
    await start(idx('tasks')); // "tasks": an information step on /tasks
    mockPath = '/tasks';
    targetsStatic.tutorialTarget('tasks-list')(fake(16, 120, 380, 56));
    const view = await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    return view;
  }

  beforeEach(() => {
    listeners = [];
    mockRouter.push.mockClear();
    mockRouter.replace.mockClear();
    mockPath = '/';
    sizeTo(412, 915);
    installDocument();
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
  });
  afterEach(() => {
    jest.restoreAllMocks();
    RNTL.cleanup();
    delete (globalThis as { document?: unknown }).document;
  });

  test('the keys are listened for only while the tutorial is dimming a screen, in the capture phase, and are removed when it goes', async () => {
    await start(idx('tasks'));
    mockPath = '/shop'; // not this step's screen: only the small "paused" pill, no dimming, no key handling
    await RNTL.render(<TutorialOverlay />);
    expect(listeners).toHaveLength(0);
    RNTL.cleanup();
    await showInfoStep();
    expect(listeners.map((l) => l.type).sort()).toEqual(['focusin', 'keydown']);
    expect(listeners.every((l) => l.capture === true)).toBe(true);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-skip'));
    await RNTL.waitFor(() => expect(listeners).toHaveLength(0));
  });

  test('on a phone (not the web) nothing is listened for', async () => {
    jest.replaceProperty(ReactNative.Platform, 'OS', 'ios');
    await showInfoStep();
    expect(listeners).toHaveLength(0);
  });

  test('Right goes Next and Left goes Back on an information step, the same as the buttons', async () => {
    await showInfoStep(); // "tasks" = step index 3
    const left = await press('ArrowLeft');
    expect(left.preventDefault).toHaveBeenCalled();
    expect(tutorialStatic.getTutorial().step).toBe(idx('tasks-tab'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/'); // Back returns to the previous step's screen
    mockRouter.replace.mockClear();
    tutorialStatic.goToTutorialStep(idx('rooms')); // "rooms": Next leaves for Home
    mockPath = '/rooms';
    targetsStatic.tutorialTarget('rooms-grid')(fake(16, 120, 380, 500));
    await RNTL.act(async () => undefined);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    await press('ArrowRight');
    expect(tutorialStatic.getTutorial().step).toBe(idx('play'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/');
  });

  test('the arrows do nothing on a "tap the glowing button" step, and no real control is ever pressed by a key', async () => {
    await start(idx('tasks-tab')); // "tasks-tab": a tap step
    targetsStatic.tutorialTarget('tab-tasks')(fake(120, 40, 80, 36));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-hotspot')).toBeTruthy());
    const right = await press('ArrowRight');
    const left = await press('ArrowLeft');
    expect(right.preventDefault).not.toHaveBeenCalled();
    expect(left.preventDefault).not.toHaveBeenCalled();
    expect(tutorialStatic.getTutorial().step).toBe(idx('tasks-tab'));
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('Escape asks before skipping: Escape alone skips nothing; Escape again or "Keep going" closes the question; "Yes, skip" skips', async () => {
    await showInfoStep();
    const esc = await press('Escape');
    expect(esc.preventDefault).toHaveBeenCalled();
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-ask-title')).toBeTruthy());
    expect(RNTL.screen.getByText('Skip the tutorial?')).toBeTruthy();
    expect(tutorialStatic.getTutorial().status).toBe('active');
    expect(RNTL.screen.queryByTestId('tutorial-next')).toBeNull(); // the question replaces the step's buttons
    await press('Escape'); // closes it
    await RNTL.waitFor(() => expect(RNTL.screen.queryByTestId('tutorial-ask-title')).toBeNull());
    expect(tutorialStatic.getTutorial()).toEqual({ status: 'active', step: idx('tasks') });

    await press('Escape');
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-ask-no')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-ask-no'));
    await RNTL.waitFor(() => expect(RNTL.screen.queryByTestId('tutorial-ask-title')).toBeNull());
    expect(tutorialStatic.getTutorial().status).toBe('active');

    await press('Escape');
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-ask-yes')).toBeTruthy());
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-ask-yes'));
    expect(tutorialStatic.getTutorial().status).toBe('skipped');
    await RNTL.waitFor(() => expect(RNTL.screen.queryByTestId('tutorial-overlay')).toBeNull());
  });

  test('while the question is open the arrows do not move the tour', async () => {
    await showInfoStep();
    await press('Escape');
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-ask-title')).toBeTruthy());
    const right = await press('ArrowRight');
    expect(right.preventDefault).not.toHaveBeenCalled();
    expect(tutorialStatic.getTutorial().step).toBe(idx('tasks'));
  });

  test('typing is left alone: keys pressed in a text field, or with Ctrl / Alt / Cmd, are ignored', async () => {
    await showInfoStep();
    for (const extra of [{ target: { tagName: 'INPUT' } }, { target: { tagName: 'TEXTAREA' } }, { ctrlKey: true }, { altKey: true }, { metaKey: true }]) {
      const event = await press('Escape', extra);
      expect(event.preventDefault).not.toHaveBeenCalled();
      const arrow = await press('ArrowLeft', extra);
      expect(arrow.preventDefault).not.toHaveBeenCalled();
    }
    expect(RNTL.screen.queryByTestId('tutorial-ask-title')).toBeNull();
    expect(tutorialStatic.getTutorial().step).toBe(idx('tasks'));
  });

  test('the Skip button still skips at once (only Escape asks first), and Enter / Space are left to the focused button', async () => {
    await showInfoStep();
    const enter = await press('Enter');
    const space = await press(' ');
    expect(enter.preventDefault).not.toHaveBeenCalled();
    expect(space.preventDefault).not.toHaveBeenCalled();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('tutorial-skip'));
    expect(tutorialStatic.getTutorial().status).toBe('skipped');
  });

  test('Tab with no real page to move focus in changes nothing and does not break', async () => {
    await showInfoStep();
    const tab = await press('Tab');
    expect(tab.preventDefault).not.toHaveBeenCalled();
    expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy();
  });

  test('the question is in Spanish too', async () => {
    await start(idx('tasks'), 'es');
    mockPath = '/tasks';
    targetsStatic.tutorialTarget('tasks-list')(fake(16, 120, 380, 56));
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
    await press('Escape');
    await RNTL.waitFor(() => expect(RNTL.screen.getByText('¿Saltar el tutorial?')).toBeTruthy());
    expect(RNTL.screen.getByText('Seguir')).toBeTruthy();
    expect(RNTL.screen.getByText('Sí, saltar')).toBeTruthy();
  });

  test('a registered reveal runs before the target is measured', async () => {
    await start(idx('tasks'));
    mockPath = '/tasks';
    const order: string[] = [];
    targetsStatic.tutorialTarget('tasks-list')({
      measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => {
        order.push('measure');
        cb(16, 120, 380, 56);
      },
    });
    targetsStatic.registerTutorialReveal('tasks-list', async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      order.push('reveal');
    });
    await RNTL.render(<TutorialOverlay />);
    await RNTL.waitFor(() => expect(order).toContain('measure'));
    expect(order[0]).toBe('reveal');
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-next')).toBeTruthy());
  });
});
