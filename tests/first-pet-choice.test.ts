import { T0, fixture, flush, freezeClock, loadApp, unfreezeClock, type App } from './helpers';

// Choosing the first pet: only a genuinely new profile is offered it, only while its starter pet is still the same untouched egg, it is ONE write that changes
// nothing but the animal, the name and the "choice pending" note, and closing the app at any moment can never add a pet or lose progress.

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
const FAMILY_KEY = `${P}petFamily`;
const EPOCH_KEY = `${P}tutorialEpoch`;
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const SPECIES = ['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck'] as const;

beforeEach(() => freezeClock(T0));
afterEach(() => unfreezeClock());

const savedFamily = async (app: App, key = FAMILY_KEY) => {
  await flush();
  const raw = (await app.dump()).get(key);
  return raw ? JSON.parse(raw) : null;
};
const mixed = () => ({ [FAMILY_KEY]: (fixture('family-v1-mixed') as Record<string, unknown>)[FAMILY_KEY] });

describe('who is offered the choice', () => {
  test('a brand-new install: one starter egg, no tokens, and the choice is open (saved as a note on the family record)', async () => {
    const app = await loadApp();
    const s = await app.family.ensureFamilyLoaded();
    expect(s.pets).toHaveLength(1);
    expect(s.pets[0].growthUnits).toBe(0);
    expect(s.pets[0].name).toBeNull();
    expect('species' in s.pets[0]).toBe(false); // the usual Kitty start
    expect(s.wallet.pawTokens).toBe(0);
    expect(s.starterChoicePending).toBe(true);
    expect(app.family.isStarterChoiceOpen(s)).toBe(true);
    expect((await savedFamily(app)).starterChoicePending).toBe(true);
  });

  test('an existing profile with a saved family is never offered it, and choosing does nothing', async () => {
    const app = await loadApp(mixed());
    const s = await app.family.ensureFamilyLoaded();
    expect(s.starterChoicePending).toBeUndefined();
    expect(app.family.isStarterChoiceOpen(s)).toBe(false);
    const before = JSON.stringify(app.family.peekFamily());
    expect(await app.family.chooseStarterPet('duck', 'Quack')).toEqual({ ok: false, reason: 'not-available' });
    expect(JSON.stringify(app.family.peekFamily())).toBe(before);
  });

  test('an older install (single-pet save, or only tasks) is brought over exactly as before and is never offered it', async () => {
    const withProfile = await loadApp({ [`${P}petProfile`]: { hunger: 70, cleanliness: 70, happiness: 70, energy: 70, pawTokens: 120, adoptionDate: '2025-01-01T00:00:00.000Z', lastUpdatedAt: '2026-03-10T14:00:00.000Z', paidStageIndex: 1 } });
    const migrated = await withProfile.family.ensureFamilyLoaded();
    expect(migrated.starterChoicePending).toBeUndefined();
    expect(migrated.wallet.pawTokens).toBe(120);
    expect(withProfile.family.isStarterChoiceOpen(migrated)).toBe(false);

    const withTasks = await loadApp({ [`${P}tasks`]: [] });
    expect((await withTasks.family.ensureFamilyLoaded()).starterChoicePending).toBeUndefined();
  });

  test('an unreadable family record, or storage that cannot be read, is "not new": nobody is asked by mistake', async () => {
    const corrupt = await loadApp({ [FAMILY_KEY]: '{not json' });
    expect((await corrupt.family.ensureFamilyLoaded()).starterChoicePending).toBeUndefined();

    const app = await loadApp();
    const realGet = app.AsyncStorage.getItem;
    app.AsyncStorage.getItem = jest.fn(async (key: string) => {
      if (key === FAMILY_KEY) throw new Error('cannot read');
      return realGet(key);
    });
    expect((await app.family.ensureFamilyLoaded()).starterChoicePending).toBeUndefined();
    app.AsyncStorage.getItem = realGet;
  });

  test('the note is not offered once the starter has hatched, a second pet exists, or it is not a healthy home pet', async () => {
    const app = await loadApp();
    const s = await app.family.ensureFamilyLoaded();
    const open = (patch: (pet: any) => any, extra: object = {}) => app.family.isStarterChoiceOpen({ ...s, ...extra, pets: [patch(s.pets[0])] } as any);
    expect(open((p) => p)).toBe(true);
    expect(open((p) => ({ ...p, growthUnits: 20 * 27720 }))).toBe(false); // grew past the egg
    expect(open((p) => ({ ...p, profile: { ...p.profile, hatchedAt: '2026-03-10T10:00:00.000Z' } }))).toBe(false);
    expect(open((p) => ({ ...p, profile: { ...p.profile, paidStageIndex: 1 } }))).toBe(false);
    expect(open((p) => ({ ...p, lifecycle: { ...p.lifecycle, state: 'sick' } }))).toBe(false);
    expect(open((p) => ({ ...p, retired: { since: '2026-03-01T00:00:00.000Z' } }))).toBe(false);
    expect(app.family.isStarterChoiceOpen({ ...s, pets: [s.pets[0], { ...s.pets[0], id: 'pet-2' }] } as any)).toBe(false);
    expect(app.family.isStarterChoiceOpen({ ...s, starterChoicePending: undefined } as any)).toBe(false);
    expect(app.family.isStarterChoiceOpen(null)).toBe(false);
  });
});

describe('choosing the first pet', () => {
  test.each(SPECIES)('%s: the same egg keeps its id, birthday, history, tokens and care; only the animal, the name and the note change', async (species) => {
    const app = await loadApp();
    const before = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    expect(await app.family.chooseStarterPet(species, '  Mochi  ')).toEqual({ ok: true });
    const after = app.family.peekFamily()!;
    expect(after.pets).toHaveLength(1);
    expect(after.starterChoicePending).toBeUndefined();
    const pet = after.pets[0] as any;
    expect(pet.name).toBe('Mochi');
    if (species === 'cat') expect('species' in pet).toBe(false); // a kitty is still saved without a species field
    else expect(pet.species).toBe(species);
    // naming it on purpose records the time (the name's version, see nameSetAt); nothing else about the record changes
    expect(pet.nameSetAt).toBe(new Date(T0).toISOString());
    expect(before.pets[0].nameSetAt).toBeUndefined();
    const { name: _n, species: _s, nameSetAt: _t, ...unchanged } = pet;
    const { name: _bn, species: _bs, nameSetAt: _bt, ...was } = before.pets[0];
    expect(unchanged).toEqual(was); // id, profile (care, tokens, adoption date), growth, lifecycle, events, peak, createdAt, equipped
    expect(after.selectedPetId).toBe(before.selectedPetId);
    expect(after.wallet).toEqual(before.wallet);
    expect(app.family.isStarterChoiceOpen(after)).toBe(false);
    expect(app.family.getPetLabel(pet, after.pets)).toBe('Mochi');
  });

  test('without a name the pet is shown with its generated label ("Duck 1")', async () => {
    const app = await loadApp();
    await app.family.ensureFamilyLoaded();
    expect(await app.family.chooseStarterPet('duck')).toEqual({ ok: true });
    const s = app.family.peekFamily()!;
    expect(s.pets[0].name).toBeNull();
    expect(app.family.getPetLabel(s.pets[0], s.pets)).toMatch(/^Duck 1$/);
  });

  test('a name the rules refuse changes nothing and keeps the choice open', async () => {
    const app = await loadApp();
    await app.family.ensureFamilyLoaded();
    const before = app.family.peekFamily();
    expect(await app.family.chooseStarterPet('panda', 'shit')).toEqual({ ok: false, reason: 'invalid-name', problem: 'word' });
    expect(await app.family.chooseStarterPet('panda', 'x'.repeat(30))).toEqual({ ok: false, reason: 'invalid-name', problem: 'too-long' });
    expect(app.family.peekFamily()).toBe(before);
    expect(app.family.isStarterChoiceOpen(before)).toBe(true);
    expect(await app.family.chooseStarterPet('panda', 'Pip')).toEqual({ ok: true });
  });

  test('the choice is made once: asking again does nothing, and two taps at once make one choice', async () => {
    const app = await loadApp();
    await app.family.ensureFamilyLoaded();
    const both = await Promise.all([app.family.chooseStarterPet('shiba', 'Kiko'), app.family.chooseStarterPet('turtle', 'Tula')]);
    expect(both.filter((r) => r.ok)).toHaveLength(1);
    const species = app.family.peekFamily()!.pets[0].species;
    expect(await app.family.chooseStarterPet('duck', 'Late')).toEqual({ ok: false, reason: 'not-available' });
    expect(app.family.peekFamily()!.pets[0].species).toBe(species);
    expect(app.family.peekFamily()!.pets).toHaveLength(1);
  });

  test('a failed save changes nothing: the starter keeps its animal and name, and the choice is offered again', async () => {
    const app = await loadApp();
    await app.family.ensureFamilyLoaded();
    await flush();
    jest.spyOn(app.AsyncStorage, 'setItem').mockRejectedValue(new Error('disk full'));
    const pending = app.family.chooseStarterPet('duck', 'Quack');
    app.family.addToWallet(3); // something else changes while it is saving
    expect(await pending).toEqual({ ok: false, reason: 'storage' });
    const s = app.family.peekFamily()!;
    expect(s.pets).toHaveLength(1);
    expect(s.pets[0].name).toBeNull();
    expect('species' in s.pets[0]).toBe(false);
    expect(s.starterChoicePending).toBe(true);
    expect(s.wallet.pawTokens).toBe(3); // the unrelated change stays
    (app.AsyncStorage.setItem as jest.Mock).mockRestore();
    expect(await app.family.chooseStarterPet('duck', 'Quack')).toEqual({ ok: true });
  });
});

describe('closing the app', () => {
  test('before choosing: reopening shows the same single starter egg and the choice is still open (no duplicate pet, nothing lost)', async () => {
    const first = await loadApp();
    const a = JSON.parse(JSON.stringify(await first.family.ensureFamilyLoaded()));
    await flush();
    const second = await loadApp(undefined, await first.dump());
    const b = await second.family.ensureFamilyLoaded();
    expect(b.pets).toHaveLength(1);
    expect(b.pets[0].id).toBe(a.pets[0].id);
    expect(b.pets[0].createdAt).toBe(a.pets[0].createdAt);
    expect(second.family.isStarterChoiceOpen(b)).toBe(true);
    expect(JSON.parse((await second.dump()).get(FAMILY_KEY)!).pets).toHaveLength(1);
  });

  test('after choosing: the animal and name are there next time and the choice is never offered again; reopening several times changes nothing', async () => {
    const first = await loadApp();
    await first.family.ensureFamilyLoaded();
    await first.family.chooseStarterPet('rat', 'Remy');
    await flush();
    let storage = await first.dump();
    for (let i = 0; i < 3; i += 1) {
      const next = await loadApp(undefined, storage);
      const s = await next.family.ensureFamilyLoaded();
      expect(s.pets).toHaveLength(1);
      expect(s.pets[0]).toMatchObject({ name: 'Remy', species: 'rat' });
      expect(s.starterChoicePending).toBeUndefined();
      expect(next.family.isStarterChoiceOpen(s)).toBe(false);
      await flush();
      storage = await next.dump();
    }
  });

  test('the note survives other saves until the choice is made (a rename of the starter, a wallet change), and the egg that already hatched is never offered it later', async () => {
    const app = await loadApp();
    const s0 = await app.family.ensureFamilyLoaded();
    await app.family.renamePet(s0.pets[0].id, 'Temp');
    app.family.addToWallet(2);
    await flush();
    expect((await savedFamily(app)).starterChoicePending).toBe(true);
    const hatched = { ...(await savedFamily(app)), pets: [{ ...(await savedFamily(app)).pets[0], growthUnits: 20 * 27720 }] };
    const reopened = await loadApp({ [FAMILY_KEY]: hatched });
    const s = await reopened.family.ensureFamilyLoaded();
    expect(s.starterChoicePending).toBe(true); // a stale note is kept as it was, but never acted on
    expect(reopened.family.isStarterChoiceOpen(s)).toBe(false);
  });
});

describe('child profiles and switching', () => {
  const kid = async (epoch: string | null) => {
    const app = await loadApp(epoch ? { [EPOCH_KEY]: epoch } : undefined);
    await app.profiles.ensureProfilesReady();
    return app;
  };
  const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });

  test('a child profile created after the feature started is offered the choice in its OWN record; the main profile is not touched', async () => {
    const app = await kid('2000-01-01T00:00:00.000Z');
    await app.profiles.registerChildProfile('kid1');
    await enter(app, 'kid1');
    const s = await app.family.ensureFamilyLoaded();
    expect(s.starterChoicePending).toBe(true);
    expect(s.pets).toHaveLength(1);
    expect(app.family.isStarterChoiceOpen(s)).toBe(true);
    expect((await savedFamily(app, scoped('kid1', 'petFamily'))).starterChoicePending).toBe(true);
    expect(await savedFamily(app)).toBeNull(); // nothing was written to the main profile's record
  });

  test('a child profile older than the feature (an existing child) is never offered it, and a device with no start note offers nobody', async () => {
    const old = await kid('2999-01-01T00:00:00.000Z');
    await old.profiles.registerChildProfile('kid1');
    await enter(old, 'kid1');
    expect((await old.family.ensureFamilyLoaded()).starterChoicePending).toBeUndefined();

    const none = await kid(null);
    await none.profiles.registerChildProfile('kid1');
    await enter(none, 'kid1');
    expect((await none.family.ensureFamilyLoaded()).starterChoicePending).toBeUndefined();
  });

  test('the choice belongs to each profile: choosing in one child leaves the other child (and the main profile) still open or unchanged, and it survives switching back and forth and a restart', async () => {
    const app = await kid('2000-01-01T00:00:00.000Z');
    await app.profiles.registerChildProfile('kid1');
    await app.profiles.registerChildProfile('kid2');
    await enter(app, 'kid1');
    await app.family.ensureFamilyLoaded();
    expect(await app.family.chooseStarterPet('panda', 'Bamboo')).toEqual({ ok: true });
    await flush();

    await enter(app, 'kid2');
    const two = await app.family.ensureFamilyLoaded();
    expect(two.starterChoicePending).toBe(true); // the other child has not chosen yet
    expect(two.pets[0].name).toBeNull();
    expect(app.family.isStarterChoiceOpen(two)).toBe(true);

    await enter(app, 'kid1');
    const one = await app.family.ensureFamilyLoaded();
    expect(one.pets[0]).toMatchObject({ name: 'Bamboo', species: 'panda' });
    expect(app.family.isStarterChoiceOpen(one)).toBe(false);

    const reopened = await loadApp(undefined, await app.dump());
    await reopened.profiles.ensureProfilesReady();
    await reopened.profiles.switchProfile('kid1');
    const again = await reopened.family.ensureFamilyLoaded();
    expect(again.pets[0]).toMatchObject({ name: 'Bamboo', species: 'panda' });
    expect(again.starterChoicePending).toBeUndefined();
  });

  test('a choice cannot be applied to a different profile than the one that was open when it started', async () => {
    const app = await kid('2000-01-01T00:00:00.000Z');
    await app.profiles.registerChildProfile('kid1');
    await app.profiles.registerChildProfile('kid2');
    await enter(app, 'kid1');
    await app.family.ensureFamilyLoaded();
    const pending = app.family.chooseStarterPet('duck', 'Quack');
    await app.profiles.switchProfile('kid2');
    await pending;
    await flush();
    const kid2 = await savedFamily(app, scoped('kid2', 'petFamily'));
    expect(kid2 === null || (kid2.pets[0].species === undefined && kid2.pets[0].name == null)).toBe(true);
  });
});
