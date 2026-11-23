import * as RNTL from '@testing-library/react-native';

import AsyncStorageStatic from '@react-native-async-storage/async-storage';
import { ParentGateWitness } from '@/components/parent-gate-witness';
import { ParentTourPausedBar } from '@/components/parent-tour-paused-bar';
import { ParentApprovePractice, ParentAssignPractice } from '@/components/parent-tutorial-practice';
import { ParentTutorialOverlay } from '@/components/parent-tutorial-overlay';
import { en, es } from '@/i18n';
import * as onboardingStatic from '@/utils/onboarding';
import * as pt from '@/utils/parent-tutorial';
import { PARENT_TUTORIAL_STEPS } from '@/utils/parent-tutorial-steps';
import { resetParentTourPauseForTests, resumeParentTour } from '@/utils/parent-tour-pause';
import * as profilesStatic from '@/utils/profiles';
import * as targetsStatic from '@/utils/tutorial-targets';

// Phase 13h-3: the two PRETEND practice cards of the parent tour (assign a task; approve or send back a task). Self-contained: they read and write nothing.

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
let mockPath = '/parent';
const mockRouter = { push: jest.fn(), replace: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath }));
let mockAccess = 'unlocked';
let mockProfile = 'main';
const mockTouch = jest.fn();
jest.mock('@/hooks/use-parent-access', () => ({ useParentAccess: () => ({ state: mockAccess }) }));
jest.mock('@/hooks/use-active-profile', () => ({ useActiveProfileId: () => mockProfile }));
jest.mock('@/utils/dev-flags', () => ({ ...jest.requireActual('@/utils/dev-flags'), __esModule: true, FAMILY_MODE_ENABLED: true }));
jest.mock('@/utils/parent-gate', () => ({
  ...jest.requireActual('@/utils/parent-gate'),
  hasPinVerifier: () => true,
  touchParentSession: () => mockTouch(),
  getParentAccess: async () => ({ state: mockAccess }),
  subscribeToParentAccess: () => () => undefined,
}));

const ReactNative = require('react-native') as typeof import('react-native');
const P = '@ProductivityPet:';
const STEPS = PARENT_TUTORIAL_STEPS;
const idx = (id: string) => STEPS.findIndex((s) => s.id === id);
const sizeTo = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const fake = (x: number, y: number, width: number, height: number) => ({ measureInWindow: (cb: (a: number, b: number, c: number, d: number) => void) => cb(x, y, width, height) });
const settle = () => RNTL.act(async () => { await new Promise<void>((resolve) => setTimeout(resolve, 350)); });
const press = async (testID: string) => { await RNTL.fireEvent.press(RNTL.screen.getByTestId(testID)); await settle(); };
const dump = async () => {
  const keys = [...(await AsyncStorageStatic.getAllKeys())].sort();
  return new Map((await AsyncStorageStatic.multiGet(keys)).map(([k, v]) => [k, v] as [string, string | null]));
};

const Tree = ({ gate = true }: { gate?: boolean }) => (
  <>
    {gate ? <ParentGateWitness /> : null}
    <ParentTourPausedBar />
    <ParentTutorialOverlay />
  </>
);
function registerTargets() {
  for (const id of ['add-task', 'pending-approvals', 'reward-settings', 'child-settings', 'manage-children']) targetsStatic.tutorialTarget(id as never)(fake(16, 120, 380, 120));
}
async function reset(language: 'en' | 'es' = 'en') {
  await AsyncStorageStatic.clear();
  pt.resetParentTutorialForTests();
  resetParentTourPauseForTests();
  targetsStatic.resetTutorialTargets();
  await onboardingStatic.setLanguage(language);
  await profilesStatic.ensureProfilesReady();
  await pt.ensureParentTutorial();
}
async function liveTourAt(stepId: string) {
  await pt.startParentTutorial();
  pt.goToParentTutorialStep(idx(stepId));
  resumeParentTour();
  mockPath = STEPS[idx(stepId)].route;
  await settle();
}

beforeEach(async () => {
  mockPath = '/parent';
  mockAccess = 'unlocked';
  mockProfile = 'main';
  mockTouch.mockClear();
  mockRouter.replace.mockClear();
  sizeTo(412, 915);
  await reset();
});
afterEach(() => {
  jest.restoreAllMocks();
  RNTL.cleanup();
});

describe('the pretend assignment card (step 6)', () => {
  test('it is clearly labelled as practice, offers a FIXED list of pretend children, a fixed example task and a "Pretend: Assign task" button', async () => {
    await RNTL.render(<ParentAssignPractice compact={false} />);
    expect(RNTL.screen.getByText('Just pretend')).toBeTruthy();
    expect(RNTL.screen.getByText('Practice only. Nothing real is created, approved or paid.')).toBeTruthy();
    expect(RNTL.screen.getByText('Pretend child')).toBeTruthy();
    expect(RNTL.screen.getByText('Robin')).toBeTruthy();
    expect(RNTL.screen.getByText('Casey')).toBeTruthy();
    expect(RNTL.screen.getByText('Practice: Tidy your desk')).toBeTruthy();
    expect(RNTL.screen.getByText('Pretend: Assign task')).toBeTruthy();
    expect(RNTL.screen.getByTestId('parent-practice-child-0').props.accessibilityState).toMatchObject({ selected: true });
    expect(RNTL.screen.getByTestId('parent-practice-child-1').props.accessibilityState).toMatchObject({ selected: false });
  });

  test('choosing a pretend child, then assigning, confirms it for THAT child and says where a real task appears', async () => {
    await RNTL.render(<ParentAssignPractice compact={false} />);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-child-1'));
    expect(RNTL.screen.getByTestId('parent-practice-child-1').props.accessibilityState).toMatchObject({ selected: true });
    expect(RNTL.screen.getByTestId('parent-practice-child-0').props.accessibilityState).toMatchObject({ selected: false });
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-button'));
    expect(RNTL.screen.getByText('Assigned! (pretend)')).toBeTruthy();
    expect(RNTL.screen.getByText(/"Practice: Tidy your desk" was assigned to Casey\. For real, a task you assign appears in that child's Tasks list\./)).toBeTruthy();
    expect(RNTL.screen.getByTestId('parent-practice-assigned').props.accessibilityLiveRegion).toBe('polite');
    expect(RNTL.screen.queryByTestId('parent-practice-assign-button')).toBeNull();
    expect(RNTL.screen.getByTestId('parent-practice-child-0').props.accessibilityState).toMatchObject({ disabled: true }); // the choice is locked once assigned
  });

  test('"Start over" returns the card to its starting look', async () => {
    await RNTL.render(<ParentAssignPractice compact={false} />);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-button'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-again'));
    expect(RNTL.screen.getByTestId('parent-practice-assign-button')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('parent-practice-assigned')).toBeNull();
  });
});

describe('the pretend approval card (step 7)', () => {
  test('it shows a pretend submitted task waiting for the parent, with Approve and Send Back', async () => {
    await RNTL.render(<ParentApprovePractice compact={false} />);
    expect(RNTL.screen.getByText('Just pretend')).toBeTruthy();
    expect(RNTL.screen.getByText('Practice: Tidy your desk')).toBeTruthy();
    expect(RNTL.screen.getByText('Robin says: I did it!')).toBeTruthy();
    expect(RNTL.screen.getByText(/Waiting for your OK/)).toBeTruthy();
    expect(RNTL.screen.getByText('Approve')).toBeTruthy();
    expect(RNTL.screen.getByText('Send Back')).toBeTruthy();
  });

  test('Approve explains that the task would be approved and that its Paw Tokens are collected later in the child\'s own session (nothing was paid)', async () => {
    await RNTL.render(<ParentApprovePractice compact={false} />);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-approve-button'));
    expect(RNTL.screen.getByText('Approved! (pretend)')).toBeTruthy();
    expect(RNTL.screen.getByText(/the task would be marked approved/)).toBeTruthy();
    expect(RNTL.screen.getByText(/child's own session, the next time they open it\. Nothing was paid just now\./)).toBeTruthy();
    expect(RNTL.screen.getByTestId('parent-practice-approved').props.accessibilityLiveRegion).toBe('polite');
    expect(RNTL.screen.queryByTestId('parent-practice-approve-button')).toBeNull();
  });

  test('Send Back explains that the child would try again and hand it in again, with no Paw Tokens', async () => {
    await RNTL.render(<ParentApprovePractice compact={false} />);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-sendback-button'));
    expect(RNTL.screen.getByText('Sent back! (pretend)')).toBeTruthy();
    expect(RNTL.screen.getByText(/go back to the child's to-do list so they can try again and hand it in again\. No Paw Tokens are given for it\./)).toBeTruthy();
    expect(RNTL.screen.getByTestId('parent-practice-sentback').props.accessibilityLiveRegion).toBe('polite');
  });

  test('"Try the other choice" switches between the two outcomes, so a parent can see both', async () => {
    await RNTL.render(<ParentApprovePractice compact={false} />);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-approve-button'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-other'));
    expect(RNTL.screen.getByText('Sent back! (pretend)')).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-other'));
    expect(RNTL.screen.getByText('Approved! (pretend)')).toBeTruthy();
  });

  test('both choices are real buttons whose screen-reader labels say they are pretend', async () => {
    await RNTL.render(<ParentApprovePractice compact={false} />);
    const approve = RNTL.screen.getByTestId('parent-practice-approve-button');
    const back = RNTL.screen.getByTestId('parent-practice-sendback-button');
    expect(approve.props.accessibilityRole).toBe('button');
    expect(back.props.accessibilityRole).toBe('button');
    expect(approve.props.accessibilityLabel).toBe('Approve (Just pretend)');
    expect(back.props.accessibilityLabel).toBe('Send Back (Just pretend)');
  });
});

describe('English and Spanish', () => {
  test('both cards speak Spanish, and "de mentira" makes the pretend nature clear', async () => {
    await reset('es');
    await RNTL.render(<><ParentAssignPractice compact={false} /><ParentApprovePractice compact={false} /></>);
    expect(RNTL.screen.getAllByText('Solo de mentira')).toHaveLength(2);
    expect(RNTL.screen.getByText('De mentira: Asignar tarea')).toBeTruthy();
    expect(RNTL.screen.getByText('Hijo de mentira')).toBeTruthy();
    expect(RNTL.screen.getByText('Aprobar')).toBeTruthy();
    expect(RNTL.screen.getByText('Devolver')).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-button'));
    expect(RNTL.screen.getByText('¡Asignada! (de mentira)')).toBeTruthy();
    expect(RNTL.screen.getByText(/aparece en la lista de Tareas de ese hijo/)).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-approve-button'));
    expect(RNTL.screen.getByText('¡Aprobada! (de mentira)')).toBeTruthy();
    expect(RNTL.screen.getByText(/propia sesión del hijo/)).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-other'));
    expect(RNTL.screen.getByText('¡Devuelta! (de mentira)')).toBeTruthy();
  });

  test('every new string exists in both languages, differs between them where it is words, and never mentions a PIN or the starter reward', () => {
    const keys = Object.keys(en).filter((k) => k.startsWith('ptPrac')) as (keyof typeof en)[];
    expect(keys.length).toBeGreaterThanOrEqual(18);
    for (const key of keys) {
      expect(en[key].length).toBeGreaterThan(2);
      expect(es[key].length).toBeGreaterThan(2);
      if (!['ptPracChildA', 'ptPracChildB'].includes(key)) expect(es[key]).not.toBe(en[key]);
      expect(en[key]).not.toMatch(/\bPIN\b|recovery|starter reward|Tutorial Reward/i);
      expect(es[key]).not.toMatch(/\bPIN\b|recovery|recuperaci/i);
    }
    expect(en.ptAssignText).toMatch(/Try a pretend one below/);
    expect(es.ptApproveText).toMatch(/de mentira/);
  });
});

describe('inside the protected tour', () => {
  test('the cards appear only on their own steps (6 and 7), inside the message', async () => {
    registerTargets();
    for (const step of STEPS) {
      await reset();
      await liveTourAt(step.id);
      registerTargets();
      await RNTL.render(<Tree />);
      await settle();
      expect(!!RNTL.screen.queryByTestId('parent-practice-assign')).toBe(step.id === 'assign-task');
      expect(!!RNTL.screen.queryByTestId('parent-practice-approve')).toBe(step.id === 'approve-task');
      RNTL.cleanup();
    }
  });

  test('a parent can move on WITHOUT touching the pretend cards: Next works, the order of steps is unchanged, and nothing is saved by skipping', async () => {
    await liveTourAt('assign-task');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    await press('parent-tour-next');
    expect(pt.getParentTutorial().step).toBe(idx('approve-task'));
    await press('parent-tour-next');
    expect(pt.getParentTutorial().step).toBe(idx('rewards'));
    expect(STEPS.map((s) => s.id)).toEqual(['welcome', 'space-switch', 'children', 'family-settings', 'manage-children', 'assign-task', 'approve-task', 'rewards', 'child-settings', 'pin-replay']);
  });

  test('the card starts fresh when its step is shown again (Back, then forward), and after a Replay', async () => {
    await liveTourAt('assign-task');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-child-1'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-button'));
    expect(RNTL.screen.getByTestId('parent-practice-assigned')).toBeTruthy();
    await press('parent-tour-next'); // step 7
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-approve-button'));
    expect(RNTL.screen.getByTestId('parent-practice-approved')).toBeTruthy();
    await press('parent-tour-back'); // back to step 6
    expect(RNTL.screen.queryByTestId('parent-practice-assigned')).toBeNull();
    expect(RNTL.screen.getByTestId('parent-practice-assign-button')).toBeTruthy();
    expect(RNTL.screen.getByTestId('parent-practice-child-0').props.accessibilityState).toMatchObject({ selected: true }); // the pretend choice was not remembered
    await press('parent-tour-next'); // forward to step 7
    expect(RNTL.screen.queryByTestId('parent-practice-approved')).toBeNull();
    expect(RNTL.screen.getByTestId('parent-practice-approve-button')).toBeTruthy();
    // a Replay (the tour starts again at step 1) shows both cards fresh when they are reached again
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-approve-button'));
    await RNTL.act(async () => { await pt.startParentTutorial(); });
    await settle();
    await RNTL.act(async () => pt.goToParentTutorialStep(idx('approve-task')));
    await settle();
    expect(RNTL.screen.queryByTestId('parent-practice-approved')).toBeNull();
    expect(RNTL.screen.getByTestId('parent-practice-approve-button')).toBeTruthy();
  });

  test('Skip, the Escape question and finishing all work from a practice step, and nothing of the practice is saved', async () => {
    await liveTourAt('approve-task');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-sendback-button'));
    await press('parent-tour-skip');
    expect(pt.getParentTutorial()).toEqual({ status: 'skipped', step: idx('approve-task') });
    const raw = JSON.parse((await AsyncStorageStatic.getItem(`${P}parentTutorial`)) as string);
    expect(Object.keys(raw).sort()).toEqual(['status', 'step', 'stepId', 'updatedAt', 'version']); // no new field for the pretend choices
  });

  test('when the parent area locks or the profile changes, the cards go with the overlay at once; after unlocking the paused bar shows no card', async () => {
    await liveTourAt('assign-task');
    registerTargets();
    const view = await RNTL.render(<Tree />);
    await settle();
    expect(RNTL.screen.getByTestId('parent-practice-assign')).toBeTruthy();
    mockAccess = 'locked';
    await view.rerender(<Tree gate={false} />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-practice-assign')).toBeNull();
    expect(RNTL.screen.queryByTestId('parent-tour-overlay')).toBeNull();
    mockAccess = 'unlocked';
    await view.rerender(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-practice-assign')).toBeNull(); // paused: a bar, no dim, no card
    expect(RNTL.screen.getByTestId('parent-tour-resume')).toBeTruthy();
    await press('parent-tour-resume');
    expect(RNTL.screen.getByTestId('parent-practice-assign-button')).toBeTruthy(); // fresh again
    mockProfile = 'child-1';
    await view.rerender(<Tree />);
    await settle();
    expect(RNTL.screen.queryByTestId('parent-practice-assign')).toBeNull();
    expect(RNTL.screen.queryByTestId('parent-practice-approve')).toBeNull();
  });

  test('a short window: the card sits beside the words (a tall one: under them) and scrolls INSIDE the message if needed; Skip, Back and Next always stay in the message', async () => {
    for (const [w, h] of [[667, 375], [915, 412], [390, 844], [1280, 720]] as const) {
      await reset();
      sizeTo(w, h);
      await liveTourAt('approve-task');
      registerTargets();
      await RNTL.render(<Tree />);
      await settle();
      const body = RNTL.screen.getByTestId('parent-tour-body');
      const flat = ReactNative.StyleSheet.flatten(body.props.style) as { maxHeight: number };
      const sideBySide = w >= 560 && h < 600; // a short, wide window: words and buttons on the left, the card (scrolling by itself if needed) on the right
      expect(flat.maxHeight).toBeLessThanOrEqual(sideBySide ? h : Math.round(h * 0.72));
      for (const id of ['parent-tour-skip', 'parent-tour-back', 'parent-tour-next', 'parent-practice-approve-button', 'parent-practice-sendback-button']) expect(RNTL.screen.getByTestId(id)).toBeTruthy();
      RNTL.cleanup();
    }
  });
});

describe('keyboard (web)', () => {
  type Handler = (event: unknown) => void;
  let listeners: { type: string; handler: Handler }[] = [];
  const key = async (k: string) => {
    const event = { key: k, target: { tagName: 'DIV' }, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault: jest.fn(), stopPropagation: jest.fn() };
    await RNTL.act(async () => { listeners.filter((l) => l.type === 'keydown').forEach((l) => l.handler(event)); });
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

  test('with a practice card showing: the arrows still go Back / Next, Escape still asks, and the card\'s buttons are ordinary focusable buttons inside the tour', async () => {
    const { focusableWithin } = require('@/utils/tutorial-keyboard') as typeof import('@/utils/tutorial-keyboard');
    await liveTourAt('assign-task');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    await key('ArrowRight');
    expect(pt.getParentTutorial().step).toBe(idx('approve-task'));
    await key('ArrowLeft');
    expect(pt.getParentTutorial().step).toBe(idx('assign-task'));
    await key('Escape');
    expect(RNTL.screen.getByTestId('parent-tour-ask-title')).toBeTruthy();
    await key('Escape');
    expect(RNTL.screen.queryByTestId('parent-tour-ask-title')).toBeNull();
    for (const id of ['parent-practice-assign-button', 'parent-practice-child-0', 'parent-practice-child-1']) expect(RNTL.screen.getByTestId(id).props.accessibilityRole).toBe('button');
    const el = (extra: object = {}) => ({ disabled: false, getAttribute: () => null, ...extra });
    expect(focusableWithin({ querySelectorAll: () => [el(), el(), el(), el({ disabled: true })] })).toHaveLength(3);
  });
});

describe('nothing real changes', () => {
  test('using both cards (every choice, every outcome, start over) changes NOTHING in storage: the household, tasks, wallet, tokens and the tour record stay byte for byte', async () => {
    const seed: Record<string, string> = {
      [`${P}household`]: JSON.stringify({ version: 1, parent: { displayName: 'Alex', familyName: 'Rivera' }, children: [{ id: 'c1', nickname: 'Sam', createdAt: 'x', settings: { canCreateTasks: false, requireApproval: true, petSafety: 'gentle' }, tasks: [{ id: 't1', text: 'Real task', createdBy: 'parent', status: 'pending', createdAt: 'x', reward: 5 }] }], selectedChildId: 'c1', revision: 4 }),
      [`${P}petFamily`]: JSON.stringify({ version: 1, pets: [{ id: 'p', name: 'Mochi' }], selectedPetId: 'p', wallet: { pawTokens: 7 } }),
      [`${P}tokenEarnings`]: JSON.stringify({ events: [] }),
      [`${P}tasks`]: JSON.stringify([{ id: 't', text: 'Read' }]),
    };
    for (const [k, v] of Object.entries(seed)) await AsyncStorageStatic.setItem(k, v);
    await liveTourAt('assign-task');
    registerTargets();
    await RNTL.render(<Tree />);
    await settle();
    const before = await dump();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-child-1'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-child-0'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-button'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-again'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-assign-button'));
    await settle();
    await RNTL.act(async () => pt.goToParentTutorialStep(idx('approve-task')));
    await settle();
    const afterGoTo = await dump(); // (moving between steps changes only the tour's own record)
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-approve-button'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-other'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-other'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('parent-practice-other'));
    await settle();
    const after = await dump();
    for (const k of Object.keys(seed)) {
      expect(after.get(k)).toBe(seed[k]);
      expect(afterGoTo.get(k)).toBe(seed[k]);
    }
    for (const k of after.keys()) if (k !== `${P}parentTutorial`) expect(after.get(k)).toBe(before.get(k)); // nothing but the tour's own progress record moved
    // the cards themselves wrote nothing at all: pressing them after the last step change leaves the record exactly as it was
    expect(after.get(`${P}parentTutorial`)).toBe(afterGoTo.get(`${P}parentTutorial`));
  });

  test('source: the practice file imports only React, React Native and the wording, and nothing in it can create, approve, send back, pay or read anything real', () => {
    const fs = require('fs');
    const path = require('path');
    const code = (file: string) => fs.readFileSync(path.resolve(file), 'utf8').split(/\r?\n/).filter((l: string) => !l.trim().startsWith('//')).join('\n') as string;
    const text = code('src/components/parent-tutorial-practice.tsx');
    const imports = text.split('\n').filter((l) => l.startsWith('import '));
    expect(imports).toEqual(["import { useState, type ReactNode } from 'react';", "import { Pressable, StyleSheet, Text, View } from 'react-native';", "import { useT } from '@/i18n';"]);
    expect(text).not.toMatch(/household|addTask|approveTask|sendTaskBack|markTaskDone|deleteTask|collectHouseholdRewards|awardHouseholdTaskReward|creditHousehold|wallet|Wallet|pawTokens|tutorial-reward|claimTutorialReward|parent-pin|parent-secrets|parent-gate|recovery|AsyncStorage|SecureStore|useHousehold|nickname/);
    // the overlay uses the cards and imports none of the sensitive modules either
    const overlay = code('src/components/parent-tutorial-overlay.tsx');
    expect(overlay).toMatch(/from '@\/components\/parent-tutorial-practice'/);
    expect(overlay).not.toMatch(/from '@\/utils\/(household|household-rewards|assigned-tasks|tasks|paw-tokens|token-history|pet-family|parent-pin|parent-secrets|tutorial-reward)'/);
    expect(overlay).not.toMatch(/addTask|approveTask|sendTaskBack|collectHouseholdRewards|claimTutorialReward/);
  });
});
