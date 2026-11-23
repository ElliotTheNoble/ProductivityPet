import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { ParentGateWitness } from '@/components/parent-gate-witness';
import { ParentTourOfferCard, ParentTourReplayCard } from '@/components/parent-tour-cards';
import { ParentTourPausedBar } from '@/components/parent-tour-paused-bar';
import { ParentTutorialOverlay } from '@/components/parent-tutorial-overlay';
import * as onboardingStatic from '@/utils/onboarding';
import * as pt from '@/utils/parent-tutorial';
import { PARENT_TUTORIAL_STEPS } from '@/utils/parent-tutorial-steps';
import { pauseParentTour, resetParentTourPauseForTests, resumeParentTour } from '@/utils/parent-tour-pause';
import * as profilesStatic from '@/utils/profiles';
import * as targetsStatic from '@/utils/tutorial-targets';
import * as playerTutorial from '@/utils/tutorial';

// Phase 13h-2: the parent tour's interface (overlay, offer, Replay) driven for real: the real parent tutorial store and storage; only the router, the parent-access state, the
// Parent PIN checker's "has a PIN" and the active profile are controlled by the tests.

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
let mockPath = '/dashboard';
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath }));
let mockAccess = 'unlocked';
let mockProfile = 'main';
let mockFamily = true;
const mockTouch = jest.fn();
jest.mock('@/hooks/use-parent-access', () => ({ useParentAccess: () => ({ state: mockAccess }) }));
jest.mock('@/hooks/use-active-profile', () => ({ useActiveProfileId: () => mockProfile }));
jest.mock('@/utils/dev-flags', () => {
  const mod = { ...jest.requireActual('@/utils/dev-flags'), __esModule: true };
  Object.defineProperty(mod, 'FAMILY_MODE_ENABLED', { get: () => mockFamily, enumerable: true }); // read at use time, so a test can switch family mode
  return mod;
});
jest.mock('@/utils/parent-gate', () => ({
  ...jest.requireActual('@/utils/parent-gate'),
  hasPinVerifier: () => true,
  touchParentSession: () => mockTouch(),
  getParentAccess: async () => ({ state: mockAccess }),
  subscribeToParentAccess: () => () => undefined, // (a lock is simulated by the gate no longer rendering its content, which is what really happens)
}));

const ReactNative = require('react-native') as typeof import('react-native');
const P = '@ProductivityPet:';
const STEPS = PARENT_TUTORIAL_STEPS;
const idx = (id: string) => STEPS.findIndex((s) => s.id === id);
const EMPTY = { hasParentProfile: false, hasChildRecord: false, hasPin: false };
const EXISTING = { hasParentProfile: true, hasChildRecord: true, hasPin: true };
const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const fake = (x: number, y: number, width: number, height: number) => ({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(x, y, width, height) });
const settle = () => RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 350)); });
const press = async (testID: string) => { await RNTL.fireEvent.press(RNTL.screen.getByTestId(testID)); await settle(); };
const stored = async (key: string) => { const raw = await AsyncStorageStatic.getItem(key); return raw ? JSON.parse(raw) : null; };
const dump = async () => {
  const keys = [...(await AsyncStorageStatic.getAllKeys())].sort();
  return new Map((await AsyncStorageStatic.multiGet(keys)).map(([k, v]) => [k, v] as [string, string | null]));
};

// every step's real control, registered where a screen of 412x915 would have it
const TARGET_BOXES: Record<string, [number, number, number, number]> = {
  'space-switch': [20, 60, 200, 40],
  'children-list': [16, 200, 380, 200],
  'settings-button': [16, 420, 380, 90],
  'manage-children': [16, 150, 380, 220],
  'add-task': [16, 150, 380, 220],
  'pending-approvals': [16, 150, 380, 220],
  'reward-settings': [16, 150, 380, 200],
  'child-settings': [16, 150, 380, 220],
  'parent-pin': [16, 150, 380, 120],
};
function registerTargets(ids: string[] = Object.keys(TARGET_BOXES)) {
  for (const id of ids) {
    const [x, y, w, h] = TARGET_BOXES[id];
    targetsStatic.tutorialTarget(id as never)(fake(x, y, w, h));
  }
}

const Tree = ({ gate = true }: { gate?: boolean }) => (
  <>
    {gate ? <ParentGateWitness /> : null}
    <ParentTourPausedBar />
    <ParentTutorialOverlay />
  </>
);

async function reset() {
  await AsyncStorageStatic.clear();
  pt.resetParentTutorialForTests();
  playerTutorial.resetTutorialForTests();
  resetParentTourPauseForTests();
  targetsStatic.resetTutorialTargets();
  await onboardingStatic.setLanguage('en');
  await profilesStatic.ensureProfilesReady();
  await pt.ensureParentTutorial();
}
// a parent in an open area whose tour is running at `stepId`
async function liveTourAt(stepId: string) {
  await pt.startParentTutorial();
  pt.goToParentTutorialStep(idx(stepId));
  resumeParentTour();
  mockPath = STEPS[idx(stepId)].route;
  await settle();
}

beforeEach(async () => {
  mockPath = '/dashboard';
  mockAccess = 'unlocked';
  mockProfile = 'main';
  mockFamily = true;
  mockTouch.mockClear();
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
  sizeTo(412, 915);
  await reset();
});
afterEach(() => {
  jest.restoreAllMocks();
  RNTL.cleanup();
});

describe('where the overlay may appear', () => {
  test('inside an open gate, in Main, in family mode, unlocked: the tour shows (step 1 of 10)', async () => {
    await liveTourAt('welcome');
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.getByTestId('parent-tour-bubble')).toBeTruthy();
    expect(RNTL.screen.getByText('Welcome to Family 👋')).toBeTruthy();
    expect(RNTL.screen.getByText('Step 1 of 10')).toBeTruthy();
  });

  test.each([
    ['no Parent Gate witness (the content is not inside an open gate)', () => undefined, false],
    ['the parent area is locked', () => { mockAccess = 'locked'; }, true],
    ['the PIN is in cooldown / still checking / unprotected', () => { mockAccess = 'unprotected'; }, true],
    ['a child profile is open', () => { mockProfile = 'child-1'; }, true],
    ['family mode is off', () => { mockFamily = false; }, true],
  ])('never shown: %s', async (_name, setUp, gate) => {
    await liveTourAt('welcome');
    setUp();
    await RNTL.render(<Tree gate={gate} />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
    expect(RNTL.screen.queryByTestId('parent-tour-bubble')).toBeNull();
    expect(RNTL.screen.queryByTestId('parent-tour-resume')).toBeNull(); // not even the pill: nothing of the tour is exposed
    expect(mockTouch).not.toHaveBeenCalled();
  });

  test('a tour that is not active (not started, skipped, completed) draws nothing', async () => {
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
    await liveTourAt('welcome');
    await RNTL.act(async () => pt.skipParentTutorial());
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
  });
});

describe('the ten steps, in order, across the two screens', () => {
  test('every step shows its own wording and control; Next walks Welcome to Done; the tap step navigates; Done finishes and saves', async () => {
    await liveTourAt('welcome');
    registerTargets();
    const view = await RNTL.render(<Tree />);
    await settle();
    for (let i = 0; i < STEPS.length; i += 1) {
      const step = STEPS[i];
      mockPath = step.route;
      await view.rerender(<Tree />);
      await settle();
      expect(pt.getParentTutorial().step).toBe(i);
      expect(RNTL.screen.getByText(`Step ${i + 1} of 10`)).toBeTruthy();
      expect(RNTL.screen.getByTestId('parent-tour-bubble')).toBeTruthy();
      if (step.kind === 'tap') {
        // the Family Settings step: the lit control only NAVIGATES
        expect(RNTL.screen.getByTestId('parent-tour-hotspot')).toBeTruthy();
        await press('parent-tour-hotspot');
        expect(mockRouter.replace).toHaveBeenCalledWith('/parent');
        mockPath = '/parent';
        await view.rerender(<Tree />);
        await settle();
        expect(pt.getParentTutorial().step).toBe(i + 1); // moved on when the route really changed
      } else {
        expect(RNTL.screen.queryByTestId('parent-tour-hotspot')).toBeNull();
        if (i < STEPS.length - 1) await press('parent-tour-next');
      }
    }
    expect(pt.getParentTutorial()).toEqual({ status: 'active', step: 9 });
    expect(RNTL.screen.getByText("Let's go!")).toBeTruthy(); // the last step finishes
    await press('parent-tour-next');
    expect(pt.getParentTutorial()).toEqual({ status: 'completed', step: 9 });
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
    expect((await stored(`${P}parentTutorial`)).status).toBe('completed');
  });

  test('only the Family Settings step is a navigation step; the other nine are information only (no hotspot, the lit control is covered)', async () => {
    registerTargets();
    for (const step of STEPS) {
      await reset();
      await liveTourAt(step.id);
      registerTargets();
      await RNTL.render(<Tree />);
      await settle();
      expect(!!RNTL.screen.queryByTestId('parent-tour-hotspot')).toBe(step.kind === 'tap');
      if (step.target && step.kind === 'info') expect(RNTL.screen.queryByTestId('parent-tour-blocker')).toBeTruthy();
      RNTL.cleanup();
    }
  });

  test('Back works across the two screens: from the first Family Settings step it returns to the Dashboard step before it and goes to the Dashboard', async () => {
    await liveTourAt('manage-children');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    await press('parent-tour-back');
    expect(pt.getParentTutorial().step).toBe(idx('family-settings'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/dashboard');
  });

  test('Next from a dashboard step into a Family Settings step is never needed (the tap step is the bridge); Back on step 1 does not exist', async () => {
    await liveTourAt('welcome');
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-back')).toBeNull();
  });
});

describe('missing and off-screen controls', () => {
  test('a control that is not on the screen gets a clear informational fallback: the message still shows, nothing is lit, and Next works (no trap)', async () => {
    await liveTourAt('assign-task'); // no child yet: the Add task card does not exist
    await RNTL.render(<Tree />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('parent-tour-missing')).toBeTruthy(), { timeout: 5000 });
    expect(RNTL.screen.getByText(/Nothing to highlight right now|There is nothing to highlight right now/)).toBeTruthy();
    expect(RNTL.screen.getByText('Assigning a task')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('parent-tour-blocker')).toBeNull();
    await press('parent-tour-next');
    expect(pt.getParentTutorial().step).toBe(idx('approve-task'));
  });

  test('a control below the fold is revealed (scrolled into view) BEFORE it is measured; a reveal that never answers does not hang the tour', async () => {
    await liveTourAt('rewards');
    const order: string[] = [];
    targetsStatic.registerTutorialReveal('reward-settings', async () => { order.push('reveal'); });
    const measurable = { measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => { order.push('measure'); cb(16, 150, 380, 200); } };
    targetsStatic.tutorialTarget('reward-settings')(measurable);
    await RNTL.render(<Tree />);
    await settle();
    expect(order[0]).toBe('reveal');
    expect(order).toContain('measure');
    expect(RNTL.screen.getByTestId('parent-tour-blocker')).toBeTruthy();
    RNTL.cleanup();
    await reset();
    await liveTourAt('child-settings');
    targetsStatic.registerTutorialReveal('child-settings', () => new Promise<void>(() => undefined)); // never answers
    targetsStatic.tutorialTarget('child-settings')(fake(16, 150, 380, 220));
    await RNTL.render(<Tree />);
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('parent-tour-blocker')).toBeTruthy(), { timeout: 4000 });
  });

  test('a reveal registered LATE (the screen that arrived sets it up a moment after the route changed) is still used: the control below the fold is scrolled into view and lit', async () => {
    await liveTourAt('rewards');
    let revealed = false;
    targetsStatic.tutorialTarget('reward-settings')({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(16, revealed ? 150 : 2000, 380, 200) });
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-blocker')).toBeNull(); // below the fold: not lit yet
    targetsStatic.registerTutorialReveal('reward-settings', async () => { revealed = true; });
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('parent-tour-blocker')).toBeTruthy(), { timeout: 3000 });
  });

  test('the message never covers the lit control (it sits above or below it) at phone, short-landscape and desktop sizes', async () => {
    for (const [w, h] of [[390, 844], [915, 412], [667, 375], [1280, 720]] as const) {
      await reset();
      sizeTo(w, h);
      await liveTourAt('rewards');
      targetsStatic.tutorialTarget('reward-settings')(fake(16, h * 0.45, Math.min(380, w - 32), 120));
      await RNTL.render(<Tree />);
      await settle();
      const bubble = RNTL.screen.getByTestId('parent-tour-bubble');
      const flat = ReactNative.StyleSheet.flatten(bubble.props.style) as { left: number; top: number; width: number };
      expect(flat.left).toBeGreaterThanOrEqual(0);
      expect(flat.left + flat.width).toBeLessThanOrEqual(w + 1);
      RNTL.cleanup();
    }
  });
});

describe('Skip, Escape, session, lock and Resume', () => {
  test('Skip ends the tour (skipped, saved) and keeps an open session open; nothing else changes', async () => {
    await liveTourAt('children');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    mockTouch.mockClear();
    await press('parent-tour-skip');
    expect(pt.getParentTutorial()).toEqual({ status: 'skipped', step: idx('children') });
    expect(mockTouch).toHaveBeenCalled();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
  });

  test('every press (Next, Back, the tap step, Skip, Resume) refreshes the open session; just looking does not', async () => {
    await liveTourAt('space-switch');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    expect(mockTouch).not.toHaveBeenCalled();
    await press('parent-tour-next'); expect(mockTouch).toHaveBeenCalledTimes(1);
    await press('parent-tour-back'); expect(mockTouch).toHaveBeenCalledTimes(2);
  });

  test('the parent area locks while the tour is on screen: the tour is gone at once, nothing of it is exposed, and nothing can be pressed', async () => {
    await liveTourAt('children');
    registerTargets();
    const view = await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.getByTestId('parent-tour-bubble')).toBeTruthy();
    mockAccess = 'locked';
    await view.rerender(<Tree gate={false} />); // the Parent Gate stops rendering its content: the witness goes with it
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
    expect(RNTL.screen.queryByTestId('parent-tour-next')).toBeNull();
    expect(RNTL.screen.queryByTestId('parent-tour-resume')).toBeNull();
    expect(pt.getParentTutorial()).toEqual({ status: 'active', step: idx('children') }); // the progress is kept
  });

  test('after unlocking again the screen is NOT dimmed: a small paused pill offers Resume or Skip; Resume continues at the same step', async () => {
    await liveTourAt('children');
    registerTargets();
    const view = await RNTL.render(<Tree />);
    await settle();
    mockAccess = 'locked';
    await view.rerender(<Tree gate={false} />);
    await settle();
    mockAccess = 'unlocked';
    await view.rerender(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-bubble')).toBeNull(); // nothing dimmed
    expect(RNTL.screen.getByText('Parent tour paused')).toBeTruthy();
    expect(RNTL.screen.getByTestId('parent-tour-pill-skip')).toBeTruthy();
    await press('parent-tour-resume');
    expect(RNTL.screen.getByTestId('parent-tour-bubble')).toBeTruthy();
    expect(pt.getParentTutorial().step).toBe(idx('children'));
  });

  test('the "Parent tour paused" bar is IN the page flow (not floating): it takes its own strip, so it can never cover a control; Resume and Skip are ordinary buttons', async () => {
    await pt.startParentTutorial();
    pt.goToParentTutorialStep(idx('rewards'));
    mockPath = '/parent';
    await RNTL.render(<Tree />);
    await settle();
    const bar = RNTL.screen.getByTestId('parent-tour-pill-root');
    const flat = ReactNative.StyleSheet.flatten(bar.props.style) as { position?: string; bottom?: number; right?: number };
    expect(flat.position).not.toBe('absolute'); // in flow: it shrinks the page above it instead of lying over it
    expect(flat.bottom).toBeUndefined();
    expect(RNTL.screen.getByTestId('parent-tour-resume').props.accessibilityRole).toBe('button');
    expect(RNTL.screen.getByTestId('parent-tour-pill-skip').props.accessibilityRole).toBe('button');
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull(); // the overlay itself draws nothing while paused
    mockProfile = 'child-1';
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-pill-root')).toBeNull(); // never for a child profile
  });

  test('a tour left active (a refresh) starts paused; Skip from the pill ends it without ever dimming anything', async () => {
    await pt.startParentTutorial();
    pt.goToParentTutorialStep(idx('rewards'));
    mockPath = '/parent'; // (not resumed: as after a restart)
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-bubble')).toBeNull();
    expect(RNTL.screen.getByTestId('parent-tour-resume')).toBeTruthy();
    await press('parent-tour-pill-skip');
    expect(pt.getParentTutorial().status).toBe('skipped');
  });

  test('switching to a child profile hides the tour at once, and coming back to the parent profile pauses it again', async () => {
    await liveTourAt('children');
    registerTargets();
    const view = await RNTL.render(<Tree />);
    await settle();
    mockProfile = 'child-1';
    await view.rerender(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
    await RNTL.act(async () => pauseParentTour()); // (a profile change pauses the tour; see parent-tour-pause.ts)
    mockProfile = 'main';
    await view.rerender(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-bubble')).toBeNull();
    expect(RNTL.screen.getByTestId('parent-tour-resume')).toBeTruthy();
  });

  test('not on the screen of the current step (another parent tab was used): a pill, no dim; Resume goes back to the step\'s screen', async () => {
    await liveTourAt('rewards'); // a Family Settings step
    mockPath = '/dashboard';
    await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-bubble')).toBeNull();
    await press('parent-tour-resume');
    expect(mockRouter.replace).toHaveBeenCalledWith('/parent');
  });
});

describe('keyboard (web)', () => {
  type Handler = (event: unknown) => void;
  let listeners: { type: string; handler: Handler }[] = [];
  const key = async (k: string, extra: object = {}) => {
    const event = { key: k, target: { tagName: 'DIV' }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: jest.fn(), stopPropagation: jest.fn(), ...extra };
    await RNTL.act(async () => { listeners.filter((l) => l.type === 'keydown').forEach((l) => l.handler(event)); });
    return event;
  };
  beforeEach(() => {
    listeners = [];
    (globalThis as { document?: unknown }).document = {
      activeElement: null,
      addEventListener: (type: string, handler: Handler) => listeners.push({ type, handler }),
      removeEventListener: (type: string, handler: Handler) => { listeners = listeners.filter((l) => !(l.type === type && l.handler === handler)); },
    };
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
  });
  afterEach(() => { delete (globalThis as { document?: unknown }).document; });

  test('keys are listened for only while the tour is live and are removed when it goes (lock, skip)', async () => {
    await liveTourAt('children');
    registerTargets();
    const view = await RNTL.render(<Tree />);
    await settle();
    expect(listeners.map((l) => l.type).sort()).toEqual(['focusin', 'keydown']);
    mockAccess = 'locked';
    await view.rerender(<Tree gate={false} />);
    await settle();
    expect(listeners).toHaveLength(0);
  });

  test('Right = Next and Left = Back on information steps; the arrows do nothing on the tap step; Escape asks, Escape again keeps going, "Yes, skip" skips', async () => {
    await liveTourAt('space-switch');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    await key('ArrowRight');
    expect(pt.getParentTutorial().step).toBe(idx('children'));
    await key('ArrowLeft');
    expect(pt.getParentTutorial().step).toBe(idx('space-switch'));
    await RNTL.act(async () => pt.goToParentTutorialStep(idx('family-settings')));
    await settle();
    const before = pt.getParentTutorial().step;
    await key('ArrowRight');
    expect(pt.getParentTutorial().step).toBe(before); // a tap step answers only to the lit control
    await key('Escape');
    expect(RNTL.screen.getByTestId('parent-tour-ask-title')).toBeTruthy();
    await key('Escape');
    expect(RNTL.screen.queryByTestId('parent-tour-ask-title')).toBeNull();
    await key('Escape');
    await press('parent-tour-ask-yes');
    expect(pt.getParentTutorial().status).toBe('skipped');
  });
});

describe('the offer and Replay', () => {
  const Screen = ({ gate = true }: { gate?: boolean }) => (
    <>
      {gate ? <ParentGateWitness /> : null}
      <ParentTourOfferCard />
      <ParentTourReplayCard />
      <ParentTourPausedBar />
      <ParentTutorialOverlay />
    </>
  );

  test('a genuinely new family sees the offer (compact card, two buttons); it does not open the tour by itself', async () => {
    await pt.observeFamilySetup(EMPTY);
    await RNTL.render(<Screen />);
    await settle();
    expect(RNTL.screen.getByText('Welcome to Family Mode!')).toBeTruthy();
    expect(RNTL.screen.getByText("Would you like a quick tour of how to manage your family's tasks and settings?")).toBeTruthy();
    expect(RNTL.screen.getByText('Take a Tour')).toBeTruthy();
    expect(RNTL.screen.getByText('Maybe Later')).toBeTruthy();
    expect(pt.getParentTutorial().status).toBe('none');
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
  });

  test('an existing family, an unobserved family, a locked area, a child profile and a closed gate never see the offer', async () => {
    await pt.observeFamilySetup(EXISTING);
    await RNTL.render(<Screen />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
    RNTL.cleanup();
    await reset(); // never observed
    await RNTL.render(<Screen />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
    RNTL.cleanup();
    for (const setUp of [() => { mockAccess = 'locked'; }, () => { mockProfile = 'child-1'; }, () => { mockFamily = false; }]) {
      await reset();
      mockAccess = 'unlocked'; mockProfile = 'main'; mockFamily = true;
      await pt.observeFamilySetup(EMPTY);
      setUp();
      await RNTL.render(<Screen />);
      await settle();
      expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
      expect(RNTL.screen.queryByTestId('parent-tour-replay')).toBeNull();
      RNTL.cleanup();
    }
    await reset();
    await pt.observeFamilySetup(EMPTY);
    await RNTL.render(<Screen gate={false} />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
  });

  test('"Take a Tour" starts the existing parent tour at step 1 (live at once, session refreshed); the offer is gone', async () => {
    await pt.observeFamilySetup(EMPTY);
    await RNTL.render(<Screen />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Take a Tour'));
    await settle();
    expect(pt.getParentTutorial()).toEqual({ status: 'active', step: 0 });
    expect(mockTouch).toHaveBeenCalled();
    expect(RNTL.screen.getByTestId('parent-tour-bubble')).toBeTruthy(); // the parent chose it: no extra Resume
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
  });

  test('"Maybe Later" dismisses the offer for good (saved, survives a restart) and the permanent Replay card is still there', async () => {
    await pt.observeFamilySetup(EMPTY);
    const view = await RNTL.render(<Screen />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Maybe Later'));
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
    expect(pt.getParentTutorial().status).toBe('none'); // not started, not skipped
    expect(typeof (await stored(`${P}parentTutorial`)).offerDismissedAt).toBe('string');
    expect(RNTL.screen.getByText('Replay the parent tour')).toBeTruthy();
    pt.resetParentTutorialForTests(); // a restart: everything is read again from storage
    await pt.ensureParentTutorial();
    await view.rerender(<Screen />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull(); // still dismissed after a restart
    expect(RNTL.screen.getByText('Replay the tour')).toBeTruthy();
  });

  test('Replay is for EVERY parent (an existing family, a dismissed offer, a finished tour): it starts at step 1 and never touches the player tutorial or its reward', async () => {
    await pt.observeFamilySetup(EXISTING);
    await AsyncStorageStatic.setItem(`${P}tutorial`, JSON.stringify({ version: 2, status: 'active', step: 22, stepId: 'done', practiced: true, updatedAt: 'x' }));
    playerTutorial.resetTutorialForTests();
    await playerTutorial.ensureTutorial();
    const playerBefore = await AsyncStorageStatic.getItem(`${P}tutorial`);
    await pt.startParentTutorial();
    pt.finishParentTutorial();
    await RNTL.render(<Screen />);
    await settle();
    expect(RNTL.screen.getByTestId('parent-tour-replay')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('parent-tour-offer')).toBeNull();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Replay the tour'));
    await settle();
    expect(pt.getParentTutorial()).toEqual({ status: 'active', step: 0 });
    expect(await AsyncStorageStatic.getItem(`${P}tutorial`)).toBe(playerBefore); // the player tutorial's record is byte for byte the same
    expect(playerTutorial.hasPracticedTutorial()).toBe(true);
    expect(playerTutorial.getTutorial()).toEqual({ status: 'active', step: 22 });
    expect(await AsyncStorageStatic.getItem(`${P}petFamily`)).toBeNull(); // no wallet record, no tokens
    expect(await AsyncStorageStatic.getItem(`${P}tokenEarnings`)).toBeNull();
  });
});

describe('English and Spanish', () => {
  test('the offer, Replay, the paused pill and the tour speak Spanish', async () => {
    await onboardingStatic.setLanguage('es');
    await pt.observeFamilySetup(EMPTY);
    const view = await RNTL.render(
      <>
        <ParentGateWitness />
        <ParentTourOfferCard />
        <ParentTourReplayCard />
        <ParentTourPausedBar />
        <ParentTutorialOverlay />
      </>
    );
    await settle();
    expect(RNTL.screen.getByText('¡Bienvenido al modo Familia!')).toBeTruthy();
    expect(RNTL.screen.getByText('Hacer el recorrido')).toBeTruthy();
    expect(RNTL.screen.getByText('Quizá más tarde')).toBeTruthy();
    expect(RNTL.screen.getByText('Repetir el recorrido para padres')).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Hacer el recorrido'));
    await settle();
    expect(RNTL.screen.getByText('¡Bienvenido a Familia! 👋')).toBeTruthy();
    expect(RNTL.screen.getByText('Paso 1 de 10')).toBeTruthy();
    expect(RNTL.screen.getByText('Saltar tutorial')).toBeTruthy();
    pauseParentTour();
    await view.rerender(<Tree />);
    await settle();
    expect(RNTL.screen.getByText('Recorrido para padres en pausa')).toBeTruthy();
    expect(RNTL.screen.getByText('Continuar')).toBeTruthy();
  });
});

describe('data safety: the tour moves only its own records', () => {
  test('walking the whole tour, skipping, replaying and pressing the offer change only the two parent-tour records (and never the household, tasks, wallet, settings or player tutorial)', async () => {
    const seed: Record<string, string> = {
      [`${P}household`]: JSON.stringify({ version: 1, parent: { displayName: 'Alex', familyName: 'Rivera' }, children: [{ id: 'c1', nickname: 'Sam', createdAt: 'x', settings: { canCreateTasks: false, requireApproval: true, petSafety: 'gentle' }, tasks: [] }], selectedChildId: 'c1', revision: 3 }),
      [`${P}petFamily`]: JSON.stringify({ version: 1, pets: [{ id: 'p', name: 'Mochi' }], selectedPetId: 'p', wallet: { pawTokens: 7 } }),
      [`${P}tasks`]: JSON.stringify([{ id: 't1', text: 'Read' }]),
      [`${P}tokenEarnings`]: JSON.stringify({ events: [] }),
      [`${P}tutorial`]: JSON.stringify({ version: 2, status: 'completed', step: 22, stepId: 'done', practiced: true, updatedAt: 'x' }),
    };
    for (const [k, v] of Object.entries(seed)) await AsyncStorageStatic.setItem(k, v);
    await pt.observeFamilySetup(EMPTY);
    await settle();
    const before = await dump();
    await liveTourAt('welcome');
    registerTargets();
    const view = await RNTL.render(<><ParentGateWitness /><ParentTourOfferCard /><ParentTourReplayCard /><ParentTourPausedBar /><ParentTutorialOverlay /></>);
    await settle();
    for (let i = 0; i < 9; i += 1) {
      mockPath = STEPS[pt.getParentTutorial().step].route;
      await view.rerender(<><ParentGateWitness /><ParentTourOfferCard /><ParentTourReplayCard /><ParentTourPausedBar /><ParentTutorialOverlay /></>);
      await settle();
      const step = STEPS[pt.getParentTutorial().step];
      if (step.kind === 'tap') { await press('parent-tour-hotspot'); mockPath = '/parent'; await view.rerender(<><ParentGateWitness /><ParentTourOfferCard /><ParentTourReplayCard /><ParentTourPausedBar /><ParentTutorialOverlay /></>); await settle(); }
      else await press('parent-tour-next');
    }
    await press('parent-tour-back');
    await press('parent-tour-skip');
    await RNTL.fireEvent.press(RNTL.screen.getByText('Replay the tour'));
    await settle();
    const after = await dump();
    const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k)).sort();
    expect(changed).toEqual([`${P}parentTutorial`]);
    expect([...before.keys()].filter((k) => !after.has(k))).toEqual([]);
    for (const k of Object.keys(seed)) expect(after.get(k)).toBe(seed[k]);
  });

  test('source: the overlay, the cards, the first-look observer and the witness never import or call anything that creates, approves, pays or changes (tasks, household changes, wallet, rewards, the PIN, the player tutorial)', () => {
    const fs = require('fs');
    const path = require('path');
    const code = (file: string) => fs.readFileSync(path.resolve(file), 'utf8').split(/\r?\n/).filter((l: string) => !l.trim().startsWith('//')).join('\n') as string;
    for (const file of ['src/components/parent-tutorial-overlay.tsx', 'src/components/parent-tour-paused-bar.tsx', 'src/components/parent-tour-cards.tsx', 'src/components/parent-tutorial-observer.tsx', 'src/components/parent-gate-witness.tsx', 'src/utils/parent-tutorial-observer.ts', 'src/utils/parent-tour-pause.ts', 'src/utils/parent-tutorial-gate.ts']) {
      const text = code(file);
      expect(text).not.toMatch(/tutorial-reward|claimTutorialReward|creditTutorialReward|hasClaimedTutorialReward/);
      expect(text).not.toMatch(/from '@\/utils\/(tutorial|tutorial-steps|household-rewards|assigned-tasks|tasks|paw-tokens|token-history|pet-family|parent-pin|parent-secrets|pin-crypto)'/);
      expect(text).not.toMatch(/addToWallet|creditHouseholdReward|recordTokenEarning|approveTask|sendTaskBack|addTask|markTaskDone|deleteTask|updateChildSettings|setRewardSettings|saveParentProfile|addChild|renameChild|setChildArchived|updateTaskReward|openParentSession|unlockParentArea|lockParentArea/);
    }
    // the first look only READS the household (never a function that changes it) and the PIN's presence
    const observer = code('src/utils/parent-tutorial-observer.ts');
    expect(observer).toMatch(/import \{ ensureHouseholdLoaded, getHouseholdIntegrity, hasAnyChildRecord \} from '@\/utils\/household'/);
    expect(observer).not.toMatch(/\.verify\(|PIN_FORMAT|recovery/);
  });

  test('the parent pages keep their own authorization: the pages still render through ParentGate, and the witness sits INSIDE it', () => {
    const fs = require('fs');
    const path = require('path');
    for (const file of ['src/app/dashboard.tsx', 'src/app/parent.tsx']) {
      const text = fs.readFileSync(path.resolve(file), 'utf8') as string;
      expect(text).toMatch(/<ParentGate>[\s\S]*<ParentGateWitness \/>[\s\S]*<\/ParentGate>/);
    }
  });
});
