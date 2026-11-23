import { en, es } from '@/i18n';
import { TUTORIAL_LENGTH, TUTORIAL_STEPS } from '@/utils/tutorial-steps';
import {
  PARENT_TUTORIAL_LENGTH,
  PARENT_TUTORIAL_STEPS,
  clampParentStepIndex,
  parentStepIndexById,
  resolveParentStepIndex,
} from '@/utils/parent-tutorial-steps';
import { classifyFamilySetup, parentTutorialContextAllowed } from '@/utils/parent-tutorial';

// Phase 13h-1: the parent tutorial's step list, its wording and its pure rules. Nothing draws it yet.

const fs = require('fs');
const path = require('path');
const code = (file: string) => fs.readFileSync(path.resolve(file), 'utf8').split(/\r?\n/).filter((l: string) => !l.trim().startsWith('//')).join('\n') as string;

describe('the ten steps', () => {
  test('the agreed sequence, with permanent unique ids', () => {
    expect(PARENT_TUTORIAL_LENGTH).toBe(10);
    expect(PARENT_TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'welcome', 'space-switch', 'children', 'family-settings', 'manage-children', 'assign-task', 'approve-task', 'rewards', 'child-settings', 'pin-replay',
    ]);
    expect(new Set(PARENT_TUTORIAL_STEPS.map((s) => s.id)).size).toBe(10);
  });

  test('screens: the first four on the dashboard, the rest on Family Settings; only "family-settings" is a tap step and it only navigates', () => {
    expect(PARENT_TUTORIAL_STEPS.slice(0, 4).every((s) => s.route === '/dashboard')).toBe(true);
    expect(PARENT_TUTORIAL_STEPS.slice(4).every((s) => s.route === '/parent')).toBe(true);
    expect(PARENT_TUTORIAL_STEPS.filter((s) => s.kind === 'tap').map((s) => [s.id, s.tapTo])).toEqual([['family-settings', '/parent']]);
    // every step leads to the next one's screen
    for (let i = 0; i < PARENT_TUTORIAL_STEPS.length - 1; i += 1) {
      const step = PARENT_TUTORIAL_STEPS[i];
      expect([step.id, step.kind === 'tap' ? step.tapTo : step.route]).toEqual([step.id, PARENT_TUTORIAL_STEPS[i + 1].route]);
    }
  });

  test('the two pretend interactions are reserved for the assigning and approving steps (data only: nothing is drawn yet)', () => {
    expect(PARENT_TUTORIAL_STEPS.filter((s) => s.simulation).map((s) => [s.id, s.simulation])).toEqual([['assign-task', 'assign'], ['approve-task', 'approve']]);
  });

  test('the welcome step has no highlighted control; every other step names one', () => {
    expect(PARENT_TUTORIAL_STEPS[0].target).toBeNull();
    expect(PARENT_TUTORIAL_STEPS.slice(1).every((s) => s.target !== null)).toBe(true);
  });
});

describe('wording (English and Spanish)', () => {
  const keys = PARENT_TUTORIAL_STEPS.flatMap((s) => [s.title, s.text]);

  test('every title and text exists in both languages and the two differ', () => {
    expect(keys).toHaveLength(20);
    for (const key of keys) {
      expect(en[key].length).toBeGreaterThan(3);
      expect(es[key].length).toBeGreaterThan(3);
      expect(es[key]).not.toBe(en[key]);
    }
  });

  test('the wording never shows or asks for a PIN, says the tour changes nothing real, and never mentions the starter reward', () => {
    expect(en.ptWelcomeText).toMatch(/Nothing you do in the tour changes anything real/);
    expect(es.ptWelcomeText).toMatch(/Nada de lo que hagas en el recorrido cambia nada de verdad/);
    expect(en.ptPinText).toMatch(/never shows or asks for your PIN/);
    expect(es.ptPinText).toMatch(/nunca muestra ni pide tu PIN/);
    for (const key of keys) {
      expect(en[key]).not.toMatch(/\b\d{4,}\b/); // no digits that could look like a PIN or code
      expect(en[key]).not.toMatch(/starter|5 Paw Tokens|Tutorial Reward/i);
      expect(es[key]).not.toMatch(/\b\d{4,}\b/);
    }
  });

  test('the tap step names its control in words a parent can follow, and the parent keys start with "pt" (the player tutorial keeps "tut")', () => {
    expect(en.ptSettingsText).toMatch(/Tap the glowing button/);
    expect(keys.every((k) => k.startsWith('pt'))).toBe(true);
  });
});

describe('step ids and saved positions', () => {
  test('a saved id wins wherever that step sits; otherwise the position is kept inside the tour', () => {
    expect(resolveParentStepIndex({ step: 0, stepId: 'approve-task' })).toBe(6);
    expect(resolveParentStepIndex({ step: 3, stepId: 'no-such-step' })).toBe(3); // unknown id: the position, kept inside the tour
    expect(resolveParentStepIndex({ step: 99, stepId: 'no-such-step' })).toBe(9);
    expect(resolveParentStepIndex({ step: -4 })).toBe(0);
    expect(resolveParentStepIndex({ step: 'x', stepId: 7 })).toBe(0);
    expect(parentStepIndexById('rewards')).toBe(7);
    expect(parentStepIndexById('nope')).toBe(-1);
    expect(clampParentStepIndex(12)).toBe(9);
    expect(clampParentStepIndex(-1)).toBe(0);
    expect(clampParentStepIndex(Number.NaN)).toBe(0);
    // a different (future) tour: the id still finds its step
    const future = [{ id: 'a' }, { id: 'new' }, { id: 'approve-task' }];
    expect(resolveParentStepIndex({ step: 6, stepId: 'approve-task' }, future)).toBe(2);
  });
});

describe('who is a genuinely new setup (pure rule)', () => {
  test('only a household with no parent profile, no child record and no Parent PIN', () => {
    expect(classifyFamilySetup({ hasParentProfile: false, hasChildRecord: false, hasPin: false })).toBe('new-setup');
    for (const snapshot of [
      { hasParentProfile: true, hasChildRecord: false, hasPin: false },
      { hasParentProfile: false, hasChildRecord: true, hasPin: false },
      { hasParentProfile: false, hasChildRecord: false, hasPin: true },
      { hasParentProfile: true, hasChildRecord: true, hasPin: true },
    ]) expect(classifyFamilySetup(snapshot)).toBe('existing');
  });
});

describe('where it may be shown (pure rule)', () => {
  const ok = { familyModeEnabled: true, activeProfileId: 'main', accessState: 'unlocked', hasPin: true };
  test('only in family mode, in the parent profile, with an OPEN parent area and a PIN', () => {
    expect(parentTutorialContextAllowed(ok)).toBe(true);
    expect(parentTutorialContextAllowed({ ...ok, familyModeEnabled: false })).toBe(false);
    expect(parentTutorialContextAllowed({ ...ok, activeProfileId: 'child-1' })).toBe(false);
    for (const accessState of ['locked', 'checking', 'cooldown', 'unprotected', '']) expect(parentTutorialContextAllowed({ ...ok, accessState })).toBe(false);
    expect(parentTutorialContextAllowed({ ...ok, hasPin: false })).toBe(false);
  });
});

describe('separation from the player tutorial and its reward', () => {
  test('the player tutorial is untouched: 23 steps, the same ids and order', () => {
    expect(TUTORIAL_LENGTH).toBe(23);
    expect(TUTORIAL_STEPS.map((s) => s.id)).toEqual([
      'welcome', 'care', 'home-progress', 'home-features', 'tasks-tab', 'tasks', 'tasks-practice', 'rooms-tab', 'rooms', 'play', 'games', 'shop-tab', 'shop', 'stats-tab', 'stats',
      'stats-lifetime', 'stats-categories', 'stats-reflect', 'stats-mood', 'stats-review', 'alerts-bell', 'replay', 'done',
    ]);
  });

  test('the parent tutorial files import nothing about the reward engine, the player tutorial, tasks, the household, the wallet or the Parent PIN', () => {
    for (const file of ['src/utils/parent-tutorial.ts', 'src/utils/parent-tutorial-steps.ts']) {
      const text = code(file);
      expect(text).not.toMatch(/tutorial-reward|claimTutorialReward|creditTutorialReward|hasClaimedTutorialReward/);
      expect(text).not.toMatch(/from '@\/utils\/(tutorial|tutorial-steps|household|household-rewards|assigned-tasks|tasks|paw-tokens|token-history|pet-family|parent-pin|parent-secrets|parent-gate|pin-crypto|family-session)'/);
      expect(text).not.toMatch(/addToWallet|creditHouseholdReward|recordTokenEarning|approveTask|addTask|markTaskDone|sendTaskBack|recoveryCode|secure-store|SecureStore/);
    }
  });

  test('the player tutorial files do not know the parent tutorial, and only the agreed UI files use it (13h-2/13h-3: the overlay, the practice cards, the cards, the first-look observer, the gate witness, the shell and the root layout)', () => {
    for (const file of ['src/utils/tutorial.ts', 'src/utils/tutorial-steps.ts', 'src/components/tutorial-overlay.tsx', 'src/components/tutorial-reward-card.tsx', 'src/utils/tutorial-reward.ts']) {
      expect(code(file)).not.toMatch(/parent-tutorial|ParentTutorial/);
    }
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const name of fs.readdirSync(dir) as string[]) {
        const full = path.join(dir, name);
        if (fs.statSync(full).isDirectory()) walk(full);
        else if (/.(ts|tsx)$/.test(name)) files.push(full);
      }
    };
    for (const dir of ['src/components', 'src/app', 'src/hooks']) walk(path.resolve(dir));
    const users = files.filter((f) => /parent-tutorial|ParentTutorial/.test(fs.readFileSync(f, 'utf8'))).map((f) => path.relative(process.cwd(), f).split(path.sep).join('/')).sort();
    expect(users).toEqual([
      'src/app/_layout.tsx',
      'src/components/parent-gate-witness.tsx',
      'src/components/parent-shell.tsx',
      'src/components/parent-tour-cards.tsx',
      'src/components/parent-tour-paused-bar.tsx',
      'src/components/parent-tutorial-observer.tsx',
      'src/components/parent-tutorial-overlay.tsx',
      'src/components/parent-tutorial-practice.tsx',
    ]);
  });
});
