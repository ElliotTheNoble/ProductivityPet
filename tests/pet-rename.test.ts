import { T0, fixture, flush, freezeClock, loadApp, unfreezeClock } from './helpers';

// Naming a pet at adoption and renaming it later: only the name changes, any pet can be renamed, a failed save puts the name back, and saved
// data from before names existed loads exactly as it did.

const FAMILY_KEY = '@ProductivityPet:petFamily';
const BISCUIT = 'pet-1700000000000'; // healthy adult
const MOCHI = 'pet-1700000000001'; // sick
const LUNA = 'pet-1700000000002'; // critical
const SHADOW = 'pet-1700000000003'; // deceased
const SUNNY = 'pet-1700000000004'; // retired in Pawadise

type SeedFamily = { pets: { id: string; [k: string]: unknown }[]; wallet: { pawTokens: number }; [k: string]: unknown };

function mixedSeed(keep?: string[]): Record<string, unknown> {
  const family = fixture('family-v1-mixed')[FAMILY_KEY] as SeedFamily;
  if (keep) family.pets = family.pets.filter((p) => keep.includes(p.id));
  return { [FAMILY_KEY]: family };
}

const byId = (s: { pets: { id: string }[] }, id: string) => s.pets.find((p) => p.id === id)! as any;

beforeEach(() => freezeClock(T0));
afterEach(() => unfreezeClock());

describe('renaming a pet', () => {
  test('a living pet gets the name; everything else on the record, the other pets and the wallet are exactly as they were', async () => {
    const app = await loadApp(mixedSeed());
    const before = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    expect(await app.family.renamePet(BISCUIT, 'Mochi')).toEqual({ ok: true, name: 'Mochi' });
    const after = app.family.peekFamily()!;
    expect(byId(after, BISCUIT).name).toBe('Mochi');
    expect({ ...byId(after, BISCUIT), name: before.pets[0].name, nameSetAt: undefined }).toEqual(before.pets.find((p: any) => p.id === BISCUIT));
    for (const id of [MOCHI, LUNA, SHADOW, SUNNY]) expect(byId(after, id)).toEqual(before.pets.find((p: any) => p.id === id));
    expect(after.wallet).toEqual(before.wallet);
    expect(after.selectedPetId).toBe(before.selectedPetId);
    expect(after.supplies).toEqual(before.supplies);
    expect(after.toys).toEqual(before.toys);
  });

  test('retired, deceased, sick and critical pets can all be renamed, and keep their state, history and accessories', async () => {
    const app = await loadApp(mixedSeed());
    const before = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    for (const [id, name] of [[SUNNY, 'Sunny Day'], [SHADOW, 'Shadow-2'], [MOCHI, 'Moji'], [LUNA, 'Lu']] as const) {
      expect(await app.family.renamePet(id, name)).toEqual({ ok: true, name });
    }
    const after = app.family.peekFamily()!;
    for (const [id, name] of [[SUNNY, 'Sunny Day'], [SHADOW, 'Shadow-2'], [MOCHI, 'Moji'], [LUNA, 'Lu']] as const) {
      const was = before.pets.find((p: any) => p.id === id);
      expect(byId(after, id).name).toBe(name);
      expect({ ...byId(after, id), name: was.name, nameSetAt: was.nameSetAt }).toEqual(was); // same lifecycle, retired mark, events, equipped, growth, needs
    }
    expect(byId(after, SUNNY).retired).toEqual(before.pets.find((p: any) => p.id === SUNNY).retired);
    expect(byId(after, SHADOW).lifecycle.state).toBe('deceased');
  });

  test('the new name is what getPetLabel returns, for a living, a retired and a deceased pet', async () => {
    const app = await loadApp(mixedSeed());
    await app.family.ensureFamilyLoaded();
    for (const id of [BISCUIT, SUNNY, SHADOW]) {
      await app.family.renamePet(id, `Pet ${id.slice(-1)}`);
      const s = app.family.peekFamily()!;
      expect(app.family.getPetLabel(byId(s, id), s.pets)).toBe(`Pet ${id.slice(-1)}`);
    }
  });

  test('the name is cleaned up before it is saved (spaces) and shows in the saved record', async () => {
    const app = await loadApp(mixedSeed(['pet-1700000000000']));
    await app.family.ensureFamilyLoaded();
    expect(await app.family.renamePet(BISCUIT, '   Señor    Pato  ')).toEqual({ ok: true, name: 'Señor Pato' });
    await flush();
    const saved = JSON.parse((await app.dump()).get(FAMILY_KEY)!);
    expect(saved.pets[0].name).toBe('Señor Pato');
  });

  test('a blank name removes the name, so the generated label comes back; renaming to the same name changes nothing', async () => {
    const app = await loadApp(mixedSeed(['pet-1700000000000']));
    await app.family.ensureFamilyLoaded();
    await app.family.renamePet(BISCUIT, 'Mochi');
    expect(await app.family.renamePet(BISCUIT, '   ')).toEqual({ ok: true, name: null });
    const s = app.family.peekFamily()!;
    expect(byId(s, BISCUIT).name).toBeNull();
    expect(app.family.getPetLabel(byId(s, BISCUIT), s.pets)).toMatch(/\d$/); // "Kitty 1"
    await flush();
    const before = app.family.peekFamily();
    expect(await app.family.renamePet(BISCUIT, '')).toEqual({ ok: true, name: null });
    expect(app.family.peekFamily()).toBe(before); // nothing was rebuilt or rewritten
  });

  test('duplicate names are allowed, between pets and with another pet\'s generated label', async () => {
    const app = await loadApp(mixedSeed());
    await app.family.ensureFamilyLoaded();
    expect(await app.family.renamePet(BISCUIT, 'Mochi')).toMatchObject({ ok: true });
    expect(await app.family.renamePet(MOCHI, 'Mochi')).toMatchObject({ ok: true });
    expect(await app.family.renamePet(LUNA, 'mochi')).toMatchObject({ ok: true });
    const s = app.family.peekFamily()!;
    expect([BISCUIT, MOCHI, LUNA].map((id) => byId(s, id).name)).toEqual(['Mochi', 'Mochi', 'mochi']);
  });

  test('a name the rules refuse changes nothing and says why; a pet that is not there is "not-found"', async () => {
    const app = await loadApp(mixedSeed(['pet-1700000000000']));
    await app.family.ensureFamilyLoaded();
    await app.family.renamePet(BISCUIT, 'Mochi');
    const before = app.family.peekFamily();
    expect(await app.family.renamePet(BISCUIT, 'a'.repeat(17))).toEqual({ ok: false, reason: 'invalid', problem: 'too-long' });
    expect(await app.family.renamePet(BISCUIT, 'Mochi 🐱')).toEqual({ ok: false, reason: 'invalid', problem: 'characters' });
    expect(await app.family.renamePet(BISCUIT, '1234567')).toEqual({ ok: false, reason: 'invalid', problem: 'long-number' });
    expect(await app.family.renamePet(BISCUIT, 'shit')).toEqual({ ok: false, reason: 'invalid', problem: 'word' });
    expect(await app.family.renamePet(BISCUIT, '--')).toEqual({ ok: false, reason: 'invalid', problem: 'no-letter-or-digit' });
    expect(app.family.peekFamily()).toBe(before);
    expect(byId(app.family.peekFamily()!, BISCUIT).name).toBe('Mochi');
    expect(await app.family.renamePet('pet-nobody', 'Mochi')).toEqual({ ok: false, reason: 'not-found' });
  });

  test('two renames of the same pet at once: one is done, the other is "busy" and the first name stands', async () => {
    const app = await loadApp(mixedSeed(['pet-1700000000000']));
    await app.family.ensureFamilyLoaded();
    const results = await Promise.all([app.family.renamePet(BISCUIT, 'First'), app.family.renamePet(BISCUIT, 'Second')]);
    expect(results.map((r) => r.ok)).toEqual([true, false]);
    expect(results[1]).toEqual({ ok: false, reason: 'busy' });
    expect(byId(app.family.peekFamily()!, BISCUIT).name).toBe('First');
  });

  test('a failed save puts the old name back and keeps anything else that changed meanwhile', async () => {
    const app = await loadApp(mixedSeed(['pet-1700000000000']));
    await app.family.ensureFamilyLoaded();
    await app.family.renamePet(BISCUIT, 'Mochi');
    await flush();
    jest.spyOn(app.AsyncStorage, 'setItem').mockRejectedValue(new Error('disk full'));
    const pending = app.family.renamePet(BISCUIT, 'Daisy');
    app.family.addToWallet(7); // something else changes while the save is on its way
    expect(await pending).toEqual({ ok: false, reason: 'storage' });
    const s = app.family.peekFamily()!;
    expect(byId(s, BISCUIT).name).toBe('Mochi');
    expect(s.wallet.pawTokens).toBe(640 + 7);
  });

  test('the name survives closing and reopening the app, and a later rename replaces it', async () => {
    const first = await loadApp(mixedSeed());
    await first.family.ensureFamilyLoaded();
    await first.family.renamePet(SUNNY, 'Sunny');
    await first.family.renamePet(BISCUIT, 'Mochi');
    await flush();
    const second = await loadApp(undefined, await first.dump());
    const s = await second.family.ensureFamilyLoaded();
    expect(byId(s, SUNNY).name).toBe('Sunny');
    expect(byId(s, BISCUIT).name).toBe('Mochi');
    expect(byId(s, SUNNY).retired).toBeTruthy();
    await second.family.renamePet(BISCUIT, 'Mochi Jr');
    await flush();
    const third = await loadApp(undefined, await second.dump());
    expect(byId(await third.family.ensureFamilyLoaded(), BISCUIT).name).toBe('Mochi Jr');
  });

  test('an alert profile built for the selected pet carries the new name at once', async () => {
    const app = await loadApp(mixedSeed(['pet-1700000000000']));
    await app.family.ensureFamilyLoaded();
    const seen: (string | null | undefined)[] = [];
    app.family.subscribeToSelectedPetProfile((p: { petName?: string | null }) => seen.push(p.petName));
    await app.family.renamePet(BISCUIT, 'Mochi');
    expect(seen[seen.length - 1]).toBe('Mochi');
  });
});

describe('naming at adoption', () => {
  test('an egg adopted with a name keeps it; the species is saved only when it is not the kitty; blank means no name', async () => {
    const app = await loadApp(mixedSeed([BISCUIT]));
    await app.family.ensureFamilyLoaded();
    const named = await app.family.adoptNewEgg('duck', '  Quack  Norris ');
    expect(named.ok).toBe(true);
    const unnamed = await app.family.adoptNewEgg('cat', '');
    expect(unnamed.ok).toBe(true);
    const s = app.family.peekFamily()!;
    const duck = s.pets[1] as any;
    const kitty = s.pets[2] as any;
    expect(duck.name).toBe('Quack Norris');
    expect(duck.species).toBe('duck');
    expect(kitty.name).toBeNull();
    expect('species' in kitty).toBe(false); // a kitty is still saved without a species field
    expect(app.family.getPetLabel(kitty, s.pets)).toMatch(/\d$/);
    expect(app.family.getPetLabel(duck, s.pets)).toBe('Quack Norris');
  });

  test('adopting without a name argument works exactly as before', async () => {
    const app = await loadApp(mixedSeed([BISCUIT]));
    await app.family.ensureFamilyLoaded();
    expect((await app.family.adoptNewEgg()).ok).toBe(true);
    expect((await app.family.adoptNewEgg('panda')).ok).toBe(true);
    const s = app.family.peekFamily()!;
    expect(s.pets.map((p) => p.name)).toEqual([byId(s, BISCUIT).name, null, null]);
  });

  test('a refused name adds no pet, changes nothing and does not use up the adoption', async () => {
    const app = await loadApp(mixedSeed([BISCUIT]));
    await app.family.ensureFamilyLoaded();
    const before = app.family.peekFamily();
    expect(await app.family.adoptNewEgg('duck', 'fuck')).toEqual({ ok: false, reason: 'invalid-name', problem: 'word' });
    expect(await app.family.adoptNewEgg('duck', 'x'.repeat(40))).toEqual({ ok: false, reason: 'invalid-name', problem: 'too-long' });
    expect(app.family.peekFamily()).toBe(before);
    expect(app.family.peekFamily()!.pets).toHaveLength(1);
    expect((await app.family.adoptNewEgg('duck', 'Quack')).ok).toBe(true);
  });

  test('adopting a named egg changes nothing about the existing pets and a failed save removes the new pet (name included)', async () => {
    const app = await loadApp(mixedSeed([BISCUIT]));
    const before = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    await flush();
    jest.spyOn(app.AsyncStorage, 'setItem').mockRejectedValue(new Error('disk full'));
    expect(await app.family.adoptNewEgg('duck', 'Quack')).toEqual({ ok: false, reason: 'storage' });
    expect(app.family.peekFamily()!.pets).toHaveLength(1);
    expect(JSON.parse(JSON.stringify(app.family.peekFamily()!.pets[0]))).toEqual(before.pets[0]);
  });
});

describe('saved data from before names', () => {
  test('a save with no names (all null) loads unchanged and every pet keeps its generated label', async () => {
    const seed = mixedSeed();
    for (const p of (seed[FAMILY_KEY] as SeedFamily).pets) delete p.name; // saved before names existed: no name field at all
    const app = await loadApp(seed);
    const s = await app.family.ensureFamilyLoaded();
    for (const pet of s.pets) expect(pet.name ?? null).toBeNull();
    const labels = s.pets.map((p) => app.family.getPetLabel(p, s.pets));
    expect(labels.every((l) => /\d$/.test(l))).toBe(true);
  });

  test('a save where pets already have names keeps them, retired and deceased pets included', async () => {
    const seed = mixedSeed();
    const saved = (seed[FAMILY_KEY] as SeedFamily).pets.map((p) => [p.id, p.name]);
    expect(saved.some(([, name]) => name)).toBe(true);
    const app = await loadApp(seed);
    const s = await app.family.ensureFamilyLoaded();
    for (const [id, name] of saved) expect(byId(s, id as string).name).toBe(name);
    expect(byId(s, BISCUIT).name).toBe('Biscuit');
    expect(app.family.getPetLabel(byId(s, BISCUIT), s.pets)).toBe('Biscuit');
  });

  test('renaming does not add any new top-level field to the saved family', async () => {
    const app = await loadApp(mixedSeed());
    await app.family.ensureFamilyLoaded();
    await flush();
    const keysBefore = Object.keys(JSON.parse((await app.dump()).get(FAMILY_KEY)!)).sort();
    await app.family.renamePet(BISCUIT, 'Mochi');
    await flush();
    const savedAfter = JSON.parse((await app.dump()).get(FAMILY_KEY)!);
    expect(Object.keys(savedAfter).sort()).toEqual(keysBefore);
    const petKeys = Object.keys(savedAfter.pets[0]).sort();
    const original = (fixture('family-v1-mixed')[FAMILY_KEY] as SeedFamily).pets[0];
    expect(petKeys).toEqual(expect.arrayContaining(Object.keys(original).filter((k) => k !== 'name')));
  });
});
