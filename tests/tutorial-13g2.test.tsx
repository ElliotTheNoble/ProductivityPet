import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { TutorialOverlay } from '@/components/tutorial-overlay';
import * as onboardingStatic from '@/utils/onboarding';
import * as profilesStatic from '@/utils/profiles';
import * as tutorialStatic from '@/utils/tutorial';
import * as targetsStatic from '@/utils/tutorial-targets';
import { TUTORIAL_STEPS } from '@/utils/tutorial-steps';
import { focusableWithin, nextFocusIndex, tutorialKeyAction } from '@/utils/tutorial-keyboard';

// Phase 13g-2: the interactive practice step ("tasks-practice"): a pretend task for adults, a pretend "I did it!" / parent-approval for children. The card is purely visual and
// reports only into the tutorial record; these tests drive the real overlay and check that nothing else in storage changes.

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
let mockPath = '/tasks';
let mockChild = false;
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath }));
jest.mock('@/hooks/use-pet-family', () => ({ usePetFamily: () => ({ pets: [{ id: 'p1', growthUnits: 20 * 27720, profile: { paidStageIndex: 0 } }], selectedPetId: 'p1' }) }));
jest.mock('@/utils/assigned-tasks', () => ({ useIsChildProfile: () => mockChild }));

const ReactNative = require('react-native') as typeof import('react-native');
const idx = (id: string) => TUTORIAL_STEPS.findIndex((s) => s.id === id);
const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const TUTORIAL_KEY = '@ProductivityPet:tutorial';
const flushSaves = () => RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 30)); });
const press = async (testID: string) => { await RNTL.fireEvent.press(RNTL.screen.getByTestId(testID)); await flushSaves(); };
const dump = async () => {
  const keys = [...(await AsyncStorageStatic.getAllKeys())].sort();
  return new Map((await AsyncStorageStatic.multiGet(keys)).map(([k, v]) => [k, v] as [string, string | null]));
};

async function start(language: 'en' | 'es' = 'en', record?: object) {
  await AsyncStorageStatic.clear();
  tutorialStatic.resetTutorialForTests();
  targetsStatic.resetTutorialTargets();
  await onboardingStatic.setLanguage(language);
  await profilesStatic.ensureProfilesReady();
  if (record) await AsyncStorageStatic.setItem(TUTORIAL_KEY, JSON.stringify({ version: 2, updatedAt: 'x', ...record }));
  await tutorialStatic.ensureTutorial();
  if (!record) {
    tutorialStatic.startTutorial();
    tutorialStatic.goToTutorialStep(idx('tasks-practice'));
  }
  await flushSaves();
}
async function show() {
  const view = await RNTL.render(<TutorialOverlay />);
  await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-practice-card')).toBeTruthy());
  return view;
}
const stored = async () => JSON.parse((await AsyncStorageStatic.getItem(TUTORIAL_KEY)) as string);

beforeEach(() => {
  mockRouter.push.mockClear();
  mockRouter.replace.mockClear();
  mockPath = '/tasks';
  mockChild = false;
  sizeTo(412, 915);
});
afterEach(() => {
  jest.restoreAllMocks();
  RNTL.cleanup();
});

describe('adult practice', () => {
  test('the step shows a pretend task card, says it is practice, and Next waits until it is done', async () => {
    await start();
    await show();
    expect(RNTL.screen.getByText('Practice time! ✏️')).toBeTruthy();
    expect(RNTL.screen.getByText(/Check off the practice task/)).toBeTruthy();
    expect(RNTL.screen.getByText('Practice: Tidy your desk')).toBeTruthy();
    expect(RNTL.screen.getByText('Just pretend')).toBeTruthy();
    expect(RNTL.screen.getByText(/Practice only\. Nothing real changes and nobody is contacted\./)).toBeTruthy();
    expect(RNTL.screen.getByText('Step 7 of 23')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-hotspot')).toBeNull(); // no real control is lit, nothing behind the dim layer can be pressed
    const next = RNTL.screen.getByTestId('tutorial-next');
    expect(next.props.accessibilityState).toMatchObject({ disabled: true });
    await RNTL.fireEvent.press(next);
    await flushSaves();
    expect(tutorialStatic.getTutorial().step).toBe(idx('tasks-practice')); // Next did nothing
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });

  test('checking the pretend task shows friendly feedback (announced politely), marks the practice done, saves it and enables Next', async () => {
    await start();
    await show();
    const check = RNTL.screen.getByTestId('tutorial-practice-check');
    expect(check.props.accessibilityRole).toBe('checkbox');
    expect(check.props.accessibilityState).toMatchObject({ checked: false });
    await press('tutorial-practice-check');
    expect(RNTL.screen.getByTestId('tutorial-practice-check').props.accessibilityState).toMatchObject({ checked: true });
    expect(RNTL.screen.getByText(/Nice job! You finished the practice task/)).toBeTruthy();
    expect(RNTL.screen.getByTestId('tutorial-practice-status').props.accessibilityLiveRegion).toBe('polite');
    expect(tutorialStatic.hasPracticedTutorial()).toBe(true);
    expect(await stored()).toMatchObject({ practiced: true, stepId: 'tasks-practice', status: 'active' });
    expect(RNTL.screen.queryByTestId('tutorial-practice-skip')).toBeNull(); // nothing left to skip
    expect(RNTL.screen.getByTestId('tutorial-next').props.accessibilityState?.disabled).toBeFalsy();
    await press('tutorial-next');
    expect(tutorialStatic.getTutorial().step).toBe(idx('rooms-tab'));
    expect(tutorialStatic.hasPracticedTutorial()).toBe(true);
  });

  test('the explanation says real tasks help the pet grow', async () => {
    await start();
    await show();
    expect(RNTL.screen.getByText(/every finished task helps your pet grow/)).toBeTruthy();
  });
});

describe('child practice', () => {
  test('"I did it!" -> "Waiting for my parent" -> the labelled pretend approval -> "Approved!"; no real parent is involved', async () => {
    mockChild = true;
    await start();
    await show();
    expect(RNTL.screen.getByText(/Press "I did it!"/)).toBeTruthy(); // the child wording
    expect(RNTL.screen.getByText('Just pretend')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('tutorial-practice-approve')).toBeNull();
    await press('tutorial-practice-did-it');
    expect(RNTL.screen.getByText(/Waiting for my parent/)).toBeTruthy();
    expect(RNTL.screen.getByText(/Nobody was asked this time/)).toBeTruthy();
    expect(RNTL.screen.getByText('Pretend your parent says yes')).toBeTruthy();
    expect(tutorialStatic.hasPracticedTutorial()).toBe(false); // waiting is not done
    expect(RNTL.screen.getByTestId('tutorial-next').props.accessibilityState).toMatchObject({ disabled: true });
    await press('tutorial-practice-approve');
    expect(RNTL.screen.getByText('Approved! 🎉')).toBeTruthy();
    expect(RNTL.screen.getByTestId('tutorial-practice-status').props.accessibilityLiveRegion).toBe('polite');
    expect(tutorialStatic.hasPracticedTutorial()).toBe(true);
    expect(await stored()).toMatchObject({ practiced: true });
    await press('tutorial-next');
    expect(tutorialStatic.getTutorial().step).toBe(idx('rooms-tab'));
  });

  test('Spanish child wording', async () => {
    mockChild = true;
    await start('es');
    await show();
    expect(RNTL.screen.getByText('¡Hora de practicar! ✏️')).toBeTruthy();
    await press('tutorial-practice-did-it');
    expect(RNTL.screen.getByText(/Esperando a mi padre o madre/)).toBeTruthy();
    expect(RNTL.screen.getByText('Haz como si tu padre o madre dijera que sí')).toBeTruthy();
    await press('tutorial-practice-approve');
    expect(RNTL.screen.getByText('¡Aprobado! 🎉')).toBeTruthy();
  });
});

describe('Spanish adult wording', () => {
  test('the card, the feedback and the skip button speak Spanish', async () => {
    await start('es');
    await show();
    expect(RNTL.screen.getByText('Práctica: Ordenar tu escritorio')).toBeTruthy();
    expect(RNTL.screen.getByText('Saltar práctica')).toBeTruthy();
    expect(RNTL.screen.getByText('Paso 7 de 23')).toBeTruthy();
    await press('tutorial-practice-check');
    expect(RNTL.screen.getByText(/Buen trabajo/)).toBeTruthy();
  });
});

describe('skipping', () => {
  test('"Skip practice" moves on WITHOUT marking the practice done; the tutorial continues', async () => {
    await start();
    await show();
    expect(RNTL.screen.getByText('Skip practice')).toBeTruthy();
    await press('tutorial-practice-skip');
    expect(tutorialStatic.getTutorial()).toEqual({ status: 'active', step: idx('rooms-tab') });
    expect(tutorialStatic.hasPracticedTutorial()).toBe(false);
    expect(await stored()).toMatchObject({ practiced: false, stepId: 'rooms-tab' });
    expect(mockRouter.replace).not.toHaveBeenCalled(); // the next step is on the same screen
  });

  test('"Skip tutorial" still ends the tutorial from the practice step, with no practice', async () => {
    await start();
    await show();
    await press('tutorial-skip');
    expect(tutorialStatic.getTutorial().status).toBe('skipped');
    expect(tutorialStatic.hasPracticedTutorial()).toBe(false);
    expect(await stored()).toMatchObject({ status: 'skipped', practiced: false });
  });

  test('Back always works (Next may be waiting): it returns to "Your tasks", and coming forward again shows a fresh card', async () => {
    await start();
    await show();
    await press('tutorial-practice-check');
    await press('tutorial-back');
    expect(tutorialStatic.getTutorial().step).toBe(idx('tasks'));
    expect(mockRouter.replace).not.toHaveBeenCalled(); // same screen
    tutorialStatic.nextTutorialStep();
    await RNTL.waitFor(() => expect(RNTL.screen.getByTestId('tutorial-practice-card')).toBeTruthy());
    expect(RNTL.screen.getByTestId('tutorial-practice-check').props.accessibilityState).toMatchObject({ checked: false }); // the card starts over...
    expect(RNTL.screen.getByText(/already tried the practice/)).toBeTruthy();
    expect(tutorialStatic.hasPracticedTutorial()).toBe(true); // ...but the earned flag stays, so Next is open
    expect(RNTL.screen.getByTestId('tutorial-next').props.accessibilityState?.disabled).toBeFalsy();
  });

  test('Escape-style question: "Skip the tutorial?" still appears over the practice step (the same actions as before)', async () => {
    await start();
    await show();
    expect(RNTL.screen.getByTestId('tutorial-skip')).toBeTruthy();
  });
});

describe('Replay', () => {
  test('a practice completed earlier is not erased by Replay; the card is fresh and Next is open; skipping on a replay does not change the flag', async () => {
    await start('en', { status: 'completed', step: idx('done'), stepId: 'done', practiced: true });
    tutorialStatic.startTutorial(); // Replay
    tutorialStatic.goToTutorialStep(idx('tasks-practice'));
    await flushSaves();
    await show();
    expect(tutorialStatic.hasPracticedTutorial()).toBe(true);
    expect(RNTL.screen.getByTestId('tutorial-practice-check').props.accessibilityState).toMatchObject({ checked: false });
    expect(RNTL.screen.getByText(/already tried the practice/)).toBeTruthy();
    expect(RNTL.screen.getByTestId('tutorial-next').props.accessibilityState?.disabled).toBeFalsy();
    expect(RNTL.screen.queryByTestId('tutorial-practice-skip')).toBeNull();
    await press('tutorial-practice-check');
    await press('tutorial-skip');
    expect(await stored()).toMatchObject({ status: 'skipped', practiced: true });
  });

  test('a player who never completed it stays not eligible after skipping on a replay', async () => {
    await start('en', { status: 'skipped', step: idx('tasks-practice'), stepId: 'tasks-practice' });
    tutorialStatic.startTutorial();
    tutorialStatic.goToTutorialStep(idx('tasks-practice'));
    await flushSaves();
    await show();
    await press('tutorial-practice-skip');
    expect(tutorialStatic.hasPracticedTutorial()).toBe(false);
    expect(await stored()).toMatchObject({ practiced: false });
  });

  test('a restart in the middle of the practice (saved at the practice step) resumes there, unfinished', async () => {
    await start('en', { status: 'active', step: 9, stepId: 'tasks-practice' });
    await show();
    expect(tutorialStatic.hasPracticedTutorial()).toBe(false);
    expect(RNTL.screen.getByTestId('tutorial-next').props.accessibilityState).toMatchObject({ disabled: true });
  });
});

describe('safety: nothing real changes', () => {
  test('pressing everything on the practice step (adult and child) changes only the tutorial record', async () => {
    for (const child of [false, true]) {
      mockChild = child;
      await start();
      await show();
      const before = await dump();
      if (child) {
        await press('tutorial-practice-did-it');
        await press('tutorial-practice-approve');
      } else {
        await press('tutorial-practice-check');
      }
      await press('tutorial-next');
      await press('tutorial-back');
      const after = await dump();
      const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k)).sort();
      expect(changed).toEqual([TUTORIAL_KEY]);
      expect([...before.keys()].filter((k) => !after.has(k))).toEqual([]);
      RNTL.cleanup();
    }
  });

  test('it never navigates to a task screen, opens a task, or calls the router (the next step is on the same screen)', async () => {
    await start();
    await show();
    await press('tutorial-practice-check');
    await press('tutorial-next');
    expect(mockRouter.push).not.toHaveBeenCalled();
    expect(mockRouter.replace).not.toHaveBeenCalled();
  });
});

describe('keyboard', () => {
  test('the Right arrow waits while the practice is open; Left still goes back; Escape asks as before (pure rules)', () => {
    const ctx = { kind: 'info' as const, hasBack: true, asking: false };
    expect(tutorialKeyAction({ key: 'ArrowRight' }, ctx)).toBe('next');
    expect(tutorialKeyAction({ key: 'ArrowRight' }, { ...ctx, nextBlocked: true })).toBeNull();
    expect(tutorialKeyAction({ key: 'ArrowLeft' }, { ...ctx, nextBlocked: true })).toBe('back');
    expect(tutorialKeyAction({ key: 'Escape' }, { ...ctx, nextBlocked: true })).toBe('ask-skip');
    expect(tutorialKeyAction({ key: 'Escape' }, { ...ctx, nextBlocked: true, asking: true })).toBe('close-ask');
  });

  test('Tab stays inside the message: the practice buttons are focusable, a disabled Next is skipped, and focus wraps', () => {
    const el = (extra: object = {}) => ({ disabled: false, getAttribute: () => null, ...extra });
    const nodes = [el(), el(), el({ disabled: true }), el()];
    const root = { querySelectorAll: () => nodes };
    const items = focusableWithin(root);
    expect(items).toHaveLength(3); // the disabled Next is not a stop
    expect(nextFocusIndex(items.length, items.length - 1, false)).toBe(0); // wraps forward
    expect(nextFocusIndex(items.length, 0, true)).toBe(items.length - 1); // wraps backward
  });

  describe('in the overlay (web, fake document)', () => {
    type Handler = (event: unknown) => void;
    let listeners: { type: string; handler: Handler }[] = [];
    const keyPress = async (key: string) => {
      const event = { key, target: { tagName: 'DIV' }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: jest.fn(), stopPropagation: jest.fn() };
      await RNTL.act(async () => {
        listeners.filter((l) => l.type === 'keydown').forEach((l) => l.handler(event));
      });
    };
    beforeEach(() => {
      listeners = [];
      (globalThis as { document?: unknown }).document = {
        activeElement: null,
        addEventListener: (type: string, handler: Handler) => listeners.push({ type, handler }),
        removeEventListener: (type: string, handler: Handler) => {
          listeners = listeners.filter((l) => !(l.type === type && l.handler === handler));
        },
      };
      jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    });
    afterEach(() => {
      delete (globalThis as { document?: unknown }).document;
    });

    test('ArrowRight does not skip an unfinished practice; after the practice it moves on; ArrowLeft goes back; Escape opens the skip question', async () => {
      await start();
      await show();
      await keyPress('ArrowRight');
      expect(tutorialStatic.getTutorial().step).toBe(idx('tasks-practice'));
      await keyPress('Escape');
      expect(RNTL.screen.getByTestId('tutorial-ask-title')).toBeTruthy();
      await keyPress('Escape');
      expect(RNTL.screen.queryByTestId('tutorial-ask-title')).toBeNull();
      await keyPress('ArrowLeft'); // Back is never blocked
      expect(tutorialStatic.getTutorial().step).toBe(idx('tasks'));
      await RNTL.act(async () => tutorialStatic.goToTutorialStep(idx('tasks-practice')));
      await press('tutorial-practice-check');
      await keyPress('ArrowRight');
      expect(tutorialStatic.getTutorial().step).toBe(idx('rooms-tab'));
    });
  });
});

describe('every window size shows the whole practice', () => {
  for (const [name, width, height] of [['phone portrait 390x844', 390, 844], ['phone landscape 915x412', 915, 412], ['short landscape 667x375', 667, 375], ['desktop 1280x720', 1280, 720]] as const) {
    test(`${name}: the card, both ways out (Skip practice, Skip tutorial) and the buttons are all there`, async () => {
      sizeTo(width, height);
      for (const child of [false, true]) {
        mockChild = child;
        await start();
        await show();
        expect(RNTL.screen.getByTestId(child ? 'tutorial-practice-did-it' : 'tutorial-practice-check')).toBeTruthy();
        for (const id of ['tutorial-practice-skip', 'tutorial-skip', 'tutorial-back', 'tutorial-next']) expect(RNTL.screen.getByTestId(id)).toBeTruthy();
        RNTL.cleanup();
      }
    });
  }
});
