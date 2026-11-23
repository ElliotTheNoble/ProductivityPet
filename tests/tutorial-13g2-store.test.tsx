import { flush, loadApp } from './helpers';

// Phase 13g-2 (store side): the practice flag in the per-profile tutorial record, the 23-step tour and old saved progress. The overlay and the practice card are in tutorial-13g2.test.tsx.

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
const steps = () => require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');
const idx = (id: string) => steps().TUTORIAL_STEPS.findIndex((s) => s.id === id);

async function boot(seed?: Record<string, unknown>, keep?: Map<string, string>) {
  const app = await loadApp(seed, keep);
  await app.profiles.ensureProfilesReady();
  const tutorial = require('@/utils/tutorial') as typeof import('@/utils/tutorial');
  return { app, tutorial };
}
const stored = async (app: { AsyncStorage: { getItem: (k: string) => Promise<string | null> } }, key = TUTORIAL_KEY) => {
  const raw = await app.AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
};
const record = (extra: object) => JSON.stringify({ version: 2, updatedAt: 'x', ...extra });

describe('the tour has 23 steps and the practice step sits right after "Your tasks"', () => {
  test('stable id, position, route and nothing else moved', () => {
    const { TUTORIAL_STEPS, TUTORIAL_LENGTH } = steps();
    expect(TUTORIAL_LENGTH).toBe(23);
    const ids = TUTORIAL_STEPS.map((s) => s.id);
    expect(ids.indexOf('tasks-practice')).toBe(ids.indexOf('tasks') + 1);
    expect(ids[ids.indexOf('tasks-practice') + 1]).toBe('rooms-tab');
    expect(ids.filter((id) => id !== 'tasks-practice')).toEqual([
      'welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats',
      'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review', 'alerts-bell', 'replay', 'done',
    ]); // the existing 22 ids, in their old relative order
    const step = TUTORIAL_STEPS[idx('tasks-practice')];
    expect(step).toMatchObject({ route: '/tasks', kind: 'info', practice: true, target: null, title: 'tutPracticeTitle', text: 'tutPracticeText', childText: 'tutPracticeChild' });
    expect(step.tapTo).toBeUndefined();
    expect(step.nextTo).toBeUndefined();
    expect(TUTORIAL_STEPS.filter((s) => s.practice).map((s) => s.id)).toEqual(['tasks-practice']);
  });

  test('the frozen legacy list is untouched and the practice step is not in it', () => {
    expect(steps().LEGACY_V1_STEP_IDS).toEqual(['welcome', 'care', 'tasks-tab', 'tasks', 'rooms-tab', 'rooms', 'play', 'games', 'shop', 'stats-tab', 'stats', 'done']);
  });

  test('every step still leads to the next one (the practice step stays on /tasks between "Your tasks" and the Rooms tab)', () => {
    const { TUTORIAL_STEPS } = steps();
    for (let i = 0; i < TUTORIAL_STEPS.length - 1; i += 1) {
      const step = TUTORIAL_STEPS[i];
      const arrival = step.kind === 'tap' ? step.tapTo : (step.nextTo ?? step.route);
      expect([step.id, arrival]).toEqual([step.id, TUTORIAL_STEPS[i + 1].route]);
    }
  });
});

describe('old saved progress (12-, 15-, 17- and 22-step records) still lands on the same step, and nothing restarts', () => {
  const cases: [string, object, string][] = [
    ['12-step (version 1, a position only): "tasks"', { version: 1, status: 'active', step: 3 }, 'tasks'],
    ['12-step: "rooms-tab" is not mistaken for the practice step', { version: 1, status: 'active', step: 4 }, 'rooms-tab'],
    ['12-step: "done"', { version: 1, status: 'active', step: 11 }, 'done'],
    ['15-step (version 2 with ids): "tasks"', { status: 'active', step: 5, stepId: 'tasks' }, 'tasks'],
    ['15-step: "rooms-tab" by id although its old position was 6', { status: 'active', step: 6, stepId: 'rooms-tab' }, 'rooms-tab'],
    ['17-step: "stats"', { status: 'active', step: 12, stepId: 'stats' }, 'stats'],
    ['22-step: "rooms-tab" (position 6 then, 7 now)', { status: 'active', step: 6, stepId: 'rooms-tab' }, 'rooms-tab'],
    ['22-step: "done" (position 21 then, 22 now)', { status: 'active', step: 21, stepId: 'done' }, 'done'],
  ];
  test.each(cases)('%s', async (_name, saved, id) => {
    const { tutorial } = await boot({ [TUTORIAL_KEY]: JSON.parse(record(saved)) });
    expect(await tutorial.ensureTutorial()).toEqual({ status: 'active', step: idx(id) });
    expect(tutorial.hasPracticedTutorial()).toBe(false); // an old record never claims a practice
  });

  test('a finished or skipped 22-step tutorial stays finished or skipped (never restarts), and still has no practice', async () => {
    for (const [status, stepId] of [['completed', 'done'], ['skipped', 'play']] as const) {
      const { tutorial, app } = await boot({ [TUTORIAL_KEY]: JSON.parse(record({ status, step: 21, stepId })) });
      const before = await app.AsyncStorage.getItem(TUTORIAL_KEY);
      expect((await tutorial.ensureTutorial()).status).toBe(status);
      await tutorial.reconsiderTutorialOffer();
      await flush();
      expect(tutorial.getTutorial().status).toBe(status);
      expect(tutorial.hasPracticedTutorial()).toBe(false);
      expect(await app.AsyncStorage.getItem(TUTORIAL_KEY)).toBe(before); // reading did not rewrite it
    }
  });
});

describe('the practiced flag: saved with the profile\'s tutorial record, restored on reload', () => {
  test('starts false; completing the practice sets it, saves it, and a reload restores it', async () => {
    const { tutorial, app } = await boot({ [TUTORIAL_KEY]: JSON.parse(record({ status: 'active', step: 6, stepId: 'tasks-practice' })) });
    await tutorial.ensureTutorial();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
    tutorial.completeTutorialPractice();
    await flush();
    expect(tutorial.hasPracticedTutorial()).toBe(true);
    expect(await stored(app)).toMatchObject({ version: 2, status: 'active', stepId: 'tasks-practice', practiced: true });
    const reloaded = await boot(undefined, await app.dump());
    expect(await reloaded.tutorial.ensureTutorial()).toEqual({ status: 'active', step: idx('tasks-practice') });
    expect(reloaded.tutorial.hasPracticedTutorial()).toBe(true);
  });

  test('completing the practice changes only this profile\'s tutorial record (no pets, tasks, tokens, shop, journal or onboarding record)', async () => {
    const player = {
      [`${P}petFamily`]: { version: 1, pets: [{ id: 'pet-1', name: 'Mochi' }], selectedPetId: 'pet-1' },
      [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }],
      [`${P}tokenEarnings`]: { total: 42 },
      [`${P}ownedShopItems`]: ['pink-bow'],
      [`${P}journal`]: [{ id: 'j1', text: 'Private note' }],
      [TUTORIAL_KEY]: JSON.parse(record({ status: 'active', step: 6, stepId: 'tasks-practice' })),
    };
    const { tutorial, app } = await boot(player);
    await tutorial.ensureTutorial();
    await flush();
    const before = await app.dump();
    tutorial.completeTutorialPractice();
    tutorial.nextTutorialStep();
    tutorial.previousTutorialStep();
    await flush();
    const after = await app.dump();
    expect([...after.keys()].filter((k) => after.get(k) !== before.get(k)).sort()).toEqual([TUTORIAL_KEY]);
    expect([...before.keys()].filter((k) => !after.has(k))).toEqual([]);
  });

  test('skipping the practice (moving on without completing it) never sets the flag, and skipping or finishing the tutorial does not either', async () => {
    const { tutorial, app } = await boot({ [TUTORIAL_KEY]: JSON.parse(record({ status: 'active', step: 6, stepId: 'tasks-practice' })) });
    await tutorial.ensureTutorial();
    tutorial.nextTutorialStep(); // "Skip practice" is exactly this
    await flush();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
    tutorial.skipTutorial();
    await flush();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
    expect(await stored(app)).toMatchObject({ status: 'skipped', practiced: false });
    tutorial.startTutorial();
    tutorial.goToTutorialStep(steps().TUTORIAL_LENGTH - 1);
    tutorial.finishTutorial();
    await flush();
    expect(await stored(app)).toMatchObject({ status: 'completed', practiced: false });
  });

  test('it only counts while the tutorial is being taken: a skipped, finished or never-offered tutorial cannot be marked practiced', async () => {
    const { tutorial } = await boot();
    await tutorial.ensureTutorial();
    tutorial.completeTutorialPractice(); // no tutorial record / not active
    expect(tutorial.hasPracticedTutorial()).toBe(false);
    tutorial.startTutorial();
    tutorial.skipTutorial();
    tutorial.completeTutorialPractice();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
  });

  test('Replay (and every other action) never erases a flag that was earned; completing again is harmless', async () => {
    const { tutorial, app } = await boot({ [TUTORIAL_KEY]: JSON.parse(record({ status: 'completed', step: 22, stepId: 'done', practiced: true })) });
    await tutorial.ensureTutorial();
    expect(tutorial.hasPracticedTutorial()).toBe(true);
    tutorial.startTutorial(); // Replay
    await flush();
    expect(tutorial.getTutorial()).toEqual({ status: 'active', step: 0 });
    expect(tutorial.hasPracticedTutorial()).toBe(true);
    expect(await stored(app)).toMatchObject({ status: 'active', stepId: 'welcome', practiced: true });
    tutorial.goToTutorialStep(idx('tasks-practice'));
    tutorial.nextTutorialStep();
    tutorial.previousTutorialStep();
    tutorial.skipTutorial();
    tutorial.startTutorial();
    tutorial.completeTutorialPractice();
    tutorial.completeTutorialPractice();
    await flush();
    expect(await stored(app)).toMatchObject({ practiced: true });
    const reloaded = await boot(undefined, await app.dump());
    await reloaded.tutorial.ensureTutorial();
    expect(reloaded.tutorial.hasPracticedTutorial()).toBe(true);
  });

  test('a damaged or unexpected value means "not practiced" (it cannot make anyone eligible)', async () => {
    for (const bad of ['true', 1, 'yes', null, {}, [], 0]) {
      const { tutorial } = await boot({ [TUTORIAL_KEY]: JSON.parse(record({ status: 'active', step: 6, stepId: 'tasks-practice', practiced: bad })) });
      await tutorial.ensureTutorial();
      expect([bad, tutorial.hasPracticedTutorial()]).toEqual([bad, false]);
    }
    const { tutorial } = await boot({ [TUTORIAL_KEY]: 'not json at all' as never });
    await tutorial.ensureTutorial();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
  });

  test('the snapshot React reads carries the flag, and it is the same object until something changes', async () => {
    const { tutorial } = await boot({ [TUTORIAL_KEY]: JSON.parse(record({ status: 'active', step: 6, stepId: 'tasks-practice' })) });
    await tutorial.ensureTutorial();
    const seen: boolean[] = [];
    const stop = tutorial.subscribeToTutorial(() => seen.push(tutorial.hasPracticedTutorial()));
    tutorial.completeTutorialPractice();
    expect(seen).toEqual([true]);
    stop();
  });
});

describe('each profile keeps its own flag', () => {
  test('a child\'s practice does not mark the main player (or another child), and survives switching back and forth', async () => {
    const { tutorial, app } = await boot();
    expect(await app.profiles.registerChildProfile('sarah')).toMatchObject({ ok: true });
    expect(await app.profiles.registerChildProfile('billy')).toMatchObject({ ok: true });
    await tutorial.ensureTutorial();
    tutorial.startTutorial(); // main player, taking the tutorial
    tutorial.completeTutorialPractice();
    await flush();
    expect(await stored(app)).toMatchObject({ practiced: true });

    expect(await app.profiles.switchProfile('sarah')).toMatchObject({ ok: true });
    await tutorial.ensureTutorial();
    expect(tutorial.hasPracticedTutorial()).toBe(false); // the main player's practice is not Sarah's
    tutorial.startTutorial();
    tutorial.goToTutorialStep(idx('tasks-practice'));
    tutorial.nextTutorialStep(); // Sarah skips the practice
    await flush();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
    expect(await stored(app, childKey('sarah'))).toMatchObject({ practiced: false });

    expect(await app.profiles.switchProfile('billy')).toMatchObject({ ok: true });
    await tutorial.ensureTutorial();
    tutorial.startTutorial();
    tutorial.completeTutorialPractice();
    await flush();
    expect(await stored(app, childKey('billy'))).toMatchObject({ practiced: true });

    expect(await app.profiles.switchProfile('sarah')).toMatchObject({ ok: true });
    await tutorial.ensureTutorial();
    expect(tutorial.hasPracticedTutorial()).toBe(false);
    expect(await app.profiles.switchProfile('main')).toMatchObject({ ok: true });
    await tutorial.ensureTutorial();
    expect(tutorial.hasPracticedTutorial()).toBe(true);
    expect(await stored(app, childKey('sarah'))).toMatchObject({ practiced: false }); // untouched by the others
  });
});

describe('the practice never pays or unlocks anything (only the Done step button in the overlay calls the engine)', () => {
  const fs = require('fs');
  const path = require('path');
  const code = (file: string) => fs.readFileSync(path.resolve(file), 'utf8').split(/\r?\n/).filter((l: string) => !l.trim().startsWith('//')).join('\n');

  test('no tutorial file calls or imports the reward engine, tasks, the household, approvals, the wallet or growth', () => {
    for (const file of ['src/components/tutorial-practice.tsx', 'src/components/tutorial-overlay.tsx', 'src/utils/tutorial.ts', 'src/utils/tutorial-steps.ts']) {
      const text = code(file);
      // (13g-3: the overlay's Done-step button is the one caller of claimTutorialReward; the practice card, the store and the step list never touch the engine)
      if (!file.endsWith('tutorial-overlay.tsx')) expect(text).not.toMatch(/creditTutorialReward|claimTutorialReward|hasClaimedTutorialReward|tutorial-reward/);
      else expect(text).not.toMatch(/creditTutorialReward/);
      // (the overlay already READS the pet from pet-family to know whether it is an Egg: that import is old and read-only; the calls checked below are what must never appear)
      if (!file.endsWith('tutorial-overlay.tsx')) expect(text).not.toMatch(/from '@\/utils\/(tasks|household|assigned-tasks-store|paw-tokens|token-history|pet-family|household-rewards|family-profiles)'/);
      expect(text).not.toMatch(/addToWallet|creditHouseholdReward|creditHouseholdGrowth|recordTokenEarning|completeTask|approveTask|addTask/);
    }
  });

  test('the practice card imports only React, React Native and the wording', () => {
    const imports = code('src/components/tutorial-practice.tsx').split('\n').filter((l: string) => l.startsWith('import '));
    expect(imports).toEqual(["import { useState } from 'react';", "import { Pressable, StyleSheet, Text, View } from 'react-native';", "import { useT } from '@/i18n';"]);
  });

  test('nothing but the tutorial itself uses the practice flag (nothing is connected to the reward)', () => {
    const { execSync } = require('child_process');
    const out = execSync('git grep -l "hasPracticedTutorial\\|completeTutorialPractice" -- src', { encoding: 'utf8' }).split('\n').filter(Boolean).sort();
    expect(out).toEqual(['src/components/tutorial-overlay.tsx', 'src/utils/tutorial.ts']);
  });
});
