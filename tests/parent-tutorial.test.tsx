import { flush, loadApp } from './helpers';

// Phase 13h-1: the parent tutorial's progress record, its eligibility marker, profile isolation and the offer / Replay rules. Storage only: nothing draws it yet.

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
const PROGRESS = `${P}parentTutorial`;
const ORIGIN = `${P}parentTutorialOrigin`;
const childProgress = (id: string) => `${P}p:${id}:parentTutorial`;
const childOrigin = (id: string) => `${P}p:${id}:parentTutorialOrigin`;
const EMPTY = { hasParentProfile: false, hasChildRecord: false, hasPin: false };
const EXISTING = { hasParentProfile: true, hasChildRecord: true, hasPin: true };
const steps = () => require('@/utils/parent-tutorial-steps') as typeof import('@/utils/parent-tutorial-steps');
const idx = (id: string) => steps().PARENT_TUTORIAL_STEPS.findIndex((s) => s.id === id);

async function boot(seed?: Record<string, unknown>, keep?: Map<string, string>) {
  const app = await loadApp(seed, keep);
  await app.profiles.ensureProfilesReady();
  const pt = require('@/utils/parent-tutorial') as typeof import('@/utils/parent-tutorial');
  return { app, pt };
}
const stored = async (app: { AsyncStorage: { getItem: (k: string) => Promise<string | null> } }, key: string) => {
  const raw = await app.AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) : null;
};
const rec = (extra: object) => ({ version: 1, updatedAt: 'x', ...extra });

describe('not started, and the first look at a family', () => {
  test('nothing is stored, nothing is offered and nothing starts by itself', async () => {
    const { app, pt } = await boot();
    expect(await pt.ensureParentTutorial()).toEqual({ status: 'none', step: 0 });
    expect(pt.getParentTutorialOrigin()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false); // never looked at: no offer (the safe answer)
    await flush();
    expect(await app.AsyncStorage.getItem(PROGRESS)).toBeNull();
    expect(await app.AsyncStorage.getItem(ORIGIN)).toBeNull();
  });

  test('a household that is empty when first looked at is a genuinely new setup: the offer is available, and the marker is saved with only its two fields', async () => {
    const { app, pt } = await boot();
    expect(await pt.observeFamilySetup(EMPTY)).toBe('new-setup');
    expect(pt.isParentTutorialOfferAvailable()).toBe(true);
    expect(pt.getParentTutorial()).toEqual({ status: 'none', step: 0 });
    await flush();
    const marker = await stored(app, ORIGIN);
    expect(Object.keys(marker).sort()).toEqual(['observedAt', 'origin', 'version']);
    expect(marker).toMatchObject({ version: 1, origin: 'new-setup' });
    expect(await app.AsyncStorage.getItem(PROGRESS)).toBeNull(); // looking never starts the tour
  });

  test('a family that already exists is marked "existing" and is never offered anything, however it is looked at later', async () => {
    for (const snapshot of [
      { hasParentProfile: true, hasChildRecord: false, hasPin: false },
      { hasParentProfile: false, hasChildRecord: true, hasPin: false },
      { hasParentProfile: false, hasChildRecord: false, hasPin: true },
      EXISTING,
    ]) {
      const { app, pt } = await boot();
      expect(await pt.observeFamilySetup(snapshot)).toBe('existing');
      expect(pt.isParentTutorialOfferAvailable()).toBe(false);
      expect(await pt.observeFamilySetup(EMPTY)).toBe('existing'); // decided once: a later look never turns an old family into a new one
      await flush();
      expect((await stored(app, ORIGIN)).origin).toBe('existing');
      expect(await app.AsyncStorage.getItem(PROGRESS)).toBeNull();
    }
  });

  test('the decision does not depend on when a child was created: a new setup stays new after children are added, and an old one never turns new', async () => {
    const { app, pt } = await boot();
    await pt.observeFamilySetup(EMPTY);
    expect(await pt.observeFamilySetup(EXISTING)).toBe('new-setup'); // the family grew since, but it was a new setup when first looked at
    expect(pt.isParentTutorialOfferAvailable()).toBe(true);
    await flush();
    const reloaded = await boot(undefined, await app.dump());
    await reloaded.pt.ensureParentTutorial();
    expect(reloaded.pt.getParentTutorialOrigin()).toBe('new-setup');
    expect(reloaded.pt.isParentTutorialOfferAvailable()).toBe(true);
  });

  test('FAILS CLOSED: a marker that cannot be saved is not used (no origin, no offer), and the next first look sees what the family has become (existing): the safe side', async () => {
    const { app, pt } = await boot();
    jest.spyOn(app.AsyncStorage, 'setItem').mockImplementation((async () => { throw new Error('disk full'); }) as never);
    expect(await pt.observeFamilySetup(EMPTY)).toBeNull();
    expect(pt.getParentTutorialOrigin()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    jest.restoreAllMocks();
    const next = await boot();
    expect(await next.pt.observeFamilySetup(EXISTING)).toBe('existing');
    expect(next.pt.isParentTutorialOfferAvailable()).toBe(false);
  });
});

describe('dismissing the offer', () => {
  test('stops the OFFER (saved, survives a restart) without starting anything, and Replay still works', async () => {
    const { app, pt } = await boot();
    await pt.observeFamilySetup(EMPTY);
    expect(await pt.dismissParentTutorialOffer()).toBe(true);
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    expect(pt.getParentTutorial()).toEqual({ status: 'none', step: 0 }); // not started, not skipped
    await flush();
    expect(await stored(app, PROGRESS)).toMatchObject({ version: 1, status: 'none', step: 0 });
    expect(typeof (await stored(app, PROGRESS)).offerDismissedAt).toBe('string');
    const reloaded = await boot(undefined, await app.dump());
    await reloaded.pt.ensureParentTutorial();
    expect(reloaded.pt.isParentTutorialOfferAvailable()).toBe(false); // still dismissed after a restart
    expect(reloaded.pt.getParentTutorialOrigin()).toBe('new-setup'); // the marker is untouched by the dismissal
    // manual Replay is never disabled by the dismissal
    expect(await reloaded.pt.startParentTutorial()).toBe(true);
    expect(reloaded.pt.getParentTutorial()).toEqual({ status: 'active', step: 0 });
  });

  test('dismissing twice is harmless, and it only means something before the tour has started', async () => {
    const { app, pt } = await boot();
    await pt.observeFamilySetup(EMPTY);
    await pt.dismissParentTutorialOffer();
    await flush();
    const first = (await stored(app, PROGRESS)).offerDismissedAt;
    await pt.dismissParentTutorialOffer();
    await flush();
    expect((await stored(app, PROGRESS)).offerDismissedAt).toBe(first);
    await pt.startParentTutorial();
    expect(await pt.dismissParentTutorialOffer()).toBe(false); // a tour in progress: nothing to dismiss
  });

  test('accepting the offer starts the tour; the offer is then gone for good, even after finishing or skipping', async () => {
    for (const end of ['finish', 'skip'] as const) {
      const { pt } = await boot();
      await pt.observeFamilySetup(EMPTY);
      expect(pt.isParentTutorialOfferAvailable()).toBe(true);
      expect(await pt.startParentTutorial()).toBe(true);
      expect(pt.isParentTutorialOfferAvailable()).toBe(false);
      if (end === 'finish') pt.finishParentTutorial();
      else pt.skipParentTutorial();
      expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    }
  });
});

describe('progress: active, completed, skipped, resume, Replay', () => {
  test('the four states are distinct, saved with the step id, and restored after a restart', async () => {
    const { app, pt } = await boot();
    await pt.ensureParentTutorial();
    expect(pt.getParentTutorial().status).toBe('none');
    await pt.startParentTutorial();
    expect(pt.getParentTutorial()).toEqual({ status: 'active', step: 0 });
    pt.goToParentTutorialStep(idx('approve-task'));
    await flush();
    expect(await stored(app, PROGRESS)).toMatchObject({ version: 1, status: 'active', step: 6, stepId: 'approve-task' });
    const resumed = await boot(undefined, await app.dump());
    expect(await resumed.pt.ensureParentTutorial()).toEqual({ status: 'active', step: 6 }); // resumes where it was
    resumed.pt.skipParentTutorial();
    expect(resumed.pt.getParentTutorial()).toEqual({ status: 'skipped', step: 6 });
    await flush();
    const again = await boot(undefined, await resumed.app.dump());
    expect(await again.pt.ensureParentTutorial()).toEqual({ status: 'skipped', step: 6 }); // a skipped tour stays skipped: it never restarts by itself
    await again.pt.startParentTutorial();
    again.pt.goToParentTutorialStep(9);
    again.pt.finishParentTutorial();
    expect(again.pt.getParentTutorial()).toEqual({ status: 'completed', step: 9 });
    await flush();
    const done = await boot(undefined, await again.app.dump());
    expect(await done.pt.ensureParentTutorial()).toEqual({ status: 'completed', step: 9 });
  });

  test('Next, Back and the last step: steps stay inside the tour and Next on the last one completes it', async () => {
    const { pt } = await boot();
    await pt.startParentTutorial();
    pt.previousParentTutorialStep();
    expect(pt.getParentTutorial().step).toBe(0);
    for (let i = 0; i < 9; i += 1) pt.nextParentTutorialStep();
    expect(pt.getParentTutorial()).toEqual({ status: 'active', step: 9 });
    pt.goToParentTutorialStep(99);
    expect(pt.getParentTutorial().step).toBe(9);
    pt.nextParentTutorialStep();
    expect(pt.getParentTutorial()).toEqual({ status: 'completed', step: 9 });
  });

  test('every action except start does nothing unless the tour is active (a finished or skipped tour is not moved by stray calls)', async () => {
    const { pt } = await boot();
    await pt.ensureParentTutorial();
    pt.nextParentTutorialStep(); pt.previousParentTutorialStep(); pt.goToParentTutorialStep(5); pt.skipParentTutorial(); pt.finishParentTutorial();
    expect(pt.getParentTutorial()).toEqual({ status: 'none', step: 0 });
    await pt.startParentTutorial();
    pt.finishParentTutorial();
    pt.nextParentTutorialStep(); pt.goToParentTutorialStep(4); pt.skipParentTutorial();
    expect(pt.getParentTutorial()).toEqual({ status: 'completed', step: 9 });
  });

  test('Replay from every state starts again at step one, for any family (also an existing one)', async () => {
    for (const status of ['none', 'completed', 'skipped'] as const) {
      const { pt } = await boot({ [PROGRESS]: status === 'none' ? rec({ status, step: 0 }) : rec({ status, step: 9, stepId: 'pin-replay' }) });
      await pt.observeFamilySetup(EXISTING);
      await pt.ensureParentTutorial();
      expect(await pt.startParentTutorial()).toBe(true);
      expect(pt.getParentTutorial()).toEqual({ status: 'active', step: 0 });
    }
  });

  test('an existing family with a finished or skipped record is never restarted or offered anything by looking at it', async () => {
    for (const status of ['completed', 'skipped'] as const) {
      const { app, pt } = await boot({ [PROGRESS]: rec({ status, step: 9, stepId: 'pin-replay' }) });
      await pt.ensureParentTutorial();
      await pt.observeFamilySetup(EXISTING);
      expect(pt.getParentTutorial().status).toBe(status);
      expect(pt.isParentTutorialOfferAvailable()).toBe(false);
      await flush();
      expect((await stored(app, PROGRESS)).status).toBe(status);
    }
  });

  test('the snapshot React reads carries the state, and it is replaced (not mutated) on every change', async () => {
    const { pt } = await boot();
    await pt.ensureParentTutorial();
    const seen: string[] = [];
    const stop = pt.subscribeToParentTutorial(() => seen.push(pt.getParentTutorial().status));
    await pt.observeFamilySetup(EMPTY);
    await pt.startParentTutorial();
    pt.skipParentTutorial();
    stop();
    expect(seen).toEqual(['none', 'active', 'skipped']);
  });
});

describe('damaged or unexpected records', () => {
  test.each([
    ['not an object', 'text'],
    ['wrong version', { version: 2, status: 'active', step: 3 }],
    ['unknown status', rec({ status: 'paused', step: 3 })],
    ['no status', rec({ step: 3 })],
    ['array', []],
  ])('progress: %s reads as "not started"', async (_name, value) => {
    const { pt } = await boot({ [PROGRESS]: value as never });
    expect(await pt.ensureParentTutorial()).toEqual({ status: 'none', step: 0 });
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
  });

  test('a step beyond the tour or an unknown step id stays inside the tour; a known id wins over a stale position', async () => {
    expect((await (await boot({ [PROGRESS]: rec({ status: 'active', step: 99, stepId: 'gone' }) })).pt.ensureParentTutorial()).step).toBe(9);
    expect((await (await boot({ [PROGRESS]: rec({ status: 'active', step: 0, stepId: 'rewards' }) })).pt.ensureParentTutorial()).step).toBe(7);
    expect((await (await boot({ [PROGRESS]: rec({ status: 'active', step: 'x' }) })).pt.ensureParentTutorial()).step).toBe(0);
  });

  test.each([['text'], [{ version: 1, origin: 'maybe' }], [{ version: 2, origin: 'new-setup' }], [[]], [{ version: 1 }]])('origin marker %j is ignored: no offer', async (value) => {
    const { pt } = await boot({ [ORIGIN]: value as never });
    await pt.ensureParentTutorial();
    expect(pt.getParentTutorialOrigin()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
  });

  test('a record that cannot be read at all means nothing is known: no offer, no crash', async () => {
    const { app, pt } = await boot();
    jest.spyOn(app.AsyncStorage, 'getItem').mockImplementation((async () => { throw new Error('unreadable'); }) as never);
    expect(await pt.ensureParentTutorial()).toEqual({ status: 'none', step: 0 });
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
  });
});

describe('profile isolation', () => {
  test('only the parent profile (Main) has these records: a child profile reads and writes nothing, and its actions do nothing', async () => {
    const { app, pt } = await boot();
    expect(await app.profiles.registerChildProfile('sarah')).toMatchObject({ ok: true });
    await pt.observeFamilySetup(EMPTY);
    await pt.startParentTutorial();
    pt.goToParentTutorialStep(3);
    await flush();
    expect(await app.profiles.switchProfile('sarah')).toMatchObject({ ok: true });
    expect(await pt.ensureParentTutorial()).toEqual({ status: 'none', step: 0 }); // Main's progress is not Sarah's
    expect(pt.getParentTutorialOrigin()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    expect(await pt.startParentTutorial()).toBe(false);
    expect(await pt.dismissParentTutorialOffer()).toBe(false);
    expect(await pt.observeFamilySetup(EMPTY)).toBeNull();
    pt.nextParentTutorialStep(); pt.skipParentTutorial(); pt.finishParentTutorial(); pt.goToParentTutorialStep(5);
    await flush();
    for (const key of [childProgress('sarah'), childOrigin('sarah')]) expect(await app.AsyncStorage.getItem(key)).toBeNull();
    expect(await app.profiles.switchProfile('main')).toMatchObject({ ok: true });
    expect(await pt.ensureParentTutorial()).toEqual({ status: 'active', step: 3 }); // Main's own progress is exactly as it was
    expect(pt.getParentTutorialOrigin()).toBe('new-setup');
  });

  test('switching profiles forgets what was read; switching back reads it again', async () => {
    const { app, pt } = await boot();
    expect(await app.profiles.registerChildProfile('sarah')).toMatchObject({ ok: true });
    await pt.observeFamilySetup(EMPTY);
    await pt.startParentTutorial();
    await flush();
    expect(pt.getParentTutorial().status).toBe('active');
    expect(await app.profiles.switchProfile('sarah')).toMatchObject({ ok: true });
    expect(pt.getParentTutorial()).toEqual({ status: 'none', step: 0 }); // reset on the switch
    expect(await app.profiles.switchProfile('main')).toMatchObject({ ok: true });
    await pt.ensureParentTutorial();
    expect(pt.getParentTutorial().status).toBe('active');
  });
});

describe('separation: nothing else is read, written or paid', () => {
  test('every parent-tutorial action changes only the two parent-tutorial records (not the player tutorial, pets, wallet, tokens, household, tasks or any PIN data)', async () => {
    const player = {
      [`${P}petFamily`]: { version: 1, pets: [{ id: 'pet-1', name: 'Mochi' }], selectedPetId: 'pet-1' },
      [`${P}tasks`]: [{ id: 't1', text: 'Read', completed: true }],
      [`${P}tokenEarnings`]: { total: 42 },
      [`${P}household`]: { version: 1, parent: null, children: [], selectedChildId: null },
      [`${P}tutorial`]: { version: 2, status: 'completed', step: 22, stepId: 'done', practiced: true, updatedAt: 'x' },
    };
    const { app, pt } = await boot(player);
    await pt.ensureParentTutorial();
    await flush();
    const before = await app.dump();
    await pt.observeFamilySetup(EMPTY);
    await pt.dismissParentTutorialOffer();
    await pt.startParentTutorial();
    pt.nextParentTutorialStep(); pt.nextParentTutorialStep(); pt.previousParentTutorialStep();
    pt.skipParentTutorial();
    await pt.startParentTutorial();
    pt.finishParentTutorial();
    await flush();
    const after = await app.dump();
    const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k)).sort();
    expect(changed).toEqual([PROGRESS, ORIGIN]);
    expect([...before.keys()].filter((k) => !after.has(k))).toEqual([]);
    for (const key of [`${P}petFamily`, `${P}tasks`, `${P}tokenEarnings`, `${P}household`, `${P}tutorial`]) expect(after.get(key)).toBe(before.get(key));
  });

  test('the saved records hold only the documented fields: no PIN, recovery code, name or other secret', async () => {
    const { app, pt } = await boot();
    await pt.observeFamilySetup(EMPTY);
    await pt.dismissParentTutorialOffer();
    await pt.startParentTutorial();
    pt.goToParentTutorialStep(4);
    await flush();
    const progress = await stored(app, PROGRESS);
    expect(Object.keys(progress).sort()).toEqual(['offerDismissedAt', 'status', 'step', 'stepId', 'updatedAt', 'version']);
    const origin = await stored(app, ORIGIN);
    expect(Object.keys(origin).sort()).toEqual(['observedAt', 'origin', 'version']);
    const text = JSON.stringify(progress) + JSON.stringify(origin);
    expect(text).not.toMatch(/pin|recovery|secret|password|code|token|wallet/i);
  });

  test('the player tutorial and its reward eligibility are unaffected by the parent tutorial (its record, practiced flag and claim stay as they were)', async () => {
    const { app, pt } = await boot({
      [`${P}tutorial`]: { version: 2, status: 'active', step: 22, stepId: 'done', practiced: true, updatedAt: 'x' },
    });
    const tut = require('@/utils/tutorial') as typeof import('@/utils/tutorial');
    await tut.ensureTutorial();
    const eligibleBefore = require('@/utils/tutorial-steps').tutorialRewardEligible({ status: tut.getTutorial().status, step: tut.getTutorial().step, practiced: tut.hasPracticedTutorial(), claimed: false });
    await pt.observeFamilySetup(EMPTY);
    await pt.startParentTutorial();
    pt.skipParentTutorial();
    await pt.startParentTutorial();
    pt.finishParentTutorial();
    await flush();
    expect(tut.getTutorial()).toEqual({ status: 'active', step: 22 });
    expect(tut.hasPracticedTutorial()).toBe(true);
    expect(eligibleBefore).toBe(true);
    expect(require('@/utils/tutorial-steps').tutorialRewardEligible({ status: tut.getTutorial().status, step: tut.getTutorial().step, practiced: tut.hasPracticedTutorial(), claimed: false })).toBe(true);
    expect(await app.AsyncStorage.getItem(`${P}petFamily`)).toBeNull(); // no wallet record was even created
    expect(await app.AsyncStorage.getItem(`${P}tokenEarnings`)).toBeNull(); // and no history
  });
});
