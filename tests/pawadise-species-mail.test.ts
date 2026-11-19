import { DAY, T0, freezeClock, iso, loadApp, pet, setClock, unfreezeClock } from './helpers';

// Postcards for the five newer animals use the same delivery system as the kitty's. What these tests pin, with REAL saved data (an in-memory AsyncStorage seeded like a real save):
//  - a pet that was ALREADY retired in Pawadise when the postcards arrived gets a schedule on the next check, and then its postcards: one at a time, never duplicated;
//  - nothing about the pet changes: retirement date, growth, needs, history, the wallet, the other pets;
//  - existing mail (a schedule or an unopened postcard) is never overwritten or repeated;
//  - every postcard is the pet's own species' design and stays with that pet forever, also after it comes home.

const FAMILY_KEY = '@ProductivityPet:petFamily';
const MAIL_KEY = '@ProductivityPet:pawadiseMail';
const rng = () => 0.5; // a delivery 3.5 days after the previous one; always the middle of the designs still unused
const RETIRED_SINCE = iso(T0 - 10 * DAY);

const homePet = () => pet({ id: 'pet-home', name: 'Home' });
const retiredPet = (id: string, species: string | undefined, extra: Record<string, unknown> = {}) =>
  pet({ id, name: id, ...(species ? { species } : {}), retired: { since: RETIRED_SINCE }, ...extra } as never);
const familySeed = (pets: unknown[]) => ({ version: 1, selectedPetId: 'pet-home', pets, wallet: { pawTokens: 25 } });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));

beforeEach(() => freezeClock(T0));
afterEach(() => unfreezeClock());

async function boot(pets: unknown[], mail?: unknown) {
  const app = await loadApp({ [FAMILY_KEY]: familySeed(pets), ...(mail ? { [MAIL_KEY]: mail } : {}) });
  await app.family.ensureFamilyLoaded();
  return app;
}
type Booted = Awaited<ReturnType<typeof boot>>;
const savedMail = async (app: Booted) => JSON.parse((await app.AsyncStorage.getItem(MAIL_KEY)) as string);
const designKeys = (species: string) => {
  const { POSTCARD_DESIGNS_BY_SPECIES } = require('@/utils/pawadise-art') as typeof import('@/utils/pawadise-art');
  return POSTCARD_DESIGNS_BY_SPECIES[species].map((d) => d.key);
};

describe('a pet that was already retired when postcards arrived (all five newer animals)', () => {
  test.each(['shiba', 'turtle', 'panda', 'rat', 'duck'])('%s: the first check only schedules; the pet, its retirement date, the wallet and the other pets do not change', async (species) => {
    const app = await boot([homePet(), retiredPet('pet-away', species)]);
    const before = clone(app.family.peekFamily());

    expect(await app.mail.runPawadiseDeliveries(new Date(T0), rng)).toBe(0); // nothing is due yet: a schedule is created
    const mail = await savedMail(app);
    expect(Object.keys(mail.schedule)).toEqual(['pet-away']);
    expect(Date.parse(mail.schedule['pet-away'].nextAt)).toBe(T0 + Math.round(3.5 * DAY)); // measured from NOW, not from when it retired
    expect(mail.pending).toEqual([]);

    expect(clone(app.family.peekFamily())).toEqual(before); // the whole family: untouched
    const stored = JSON.parse((await app.AsyncStorage.getItem(FAMILY_KEY)) as string);
    expect(stored.pets.find((p: { id: string }) => p.id === 'pet-away').retired).toEqual({ since: RETIRED_SINCE });
    expect(stored.wallet.pawTokens).toBe(25);
  });

  test('then its first postcard arrives once, as that pet\'s own species design; further checks never repeat or stack it', async () => {
    const app = await boot([homePet(), retiredPet('pet-away', 'shiba')]);
    await app.mail.runPawadiseDeliveries(new Date(T0), rng);
    const before = clone(app.family.peekFamily());

    setClock(T0 + 4 * DAY);
    expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 4 * DAY), rng)).toBe(1);
    const pending = app.mail.getPendingMail();
    expect(pending).toHaveLength(1);
    expect(pending[0].petId).toBe('pet-away');
    expect(designKeys('shiba')).toContain(pending[0].designKey);
    expect(pending[0].designKey).toMatch(/^shiba-postcard-\d+$/);

    // a second check right away, and another a week later: still the one unopened postcard (a pet has one waiting at a time)
    expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 4 * DAY), rng)).toBe(0);
    expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 11 * DAY), rng)).toBe(0);
    expect(app.mail.getPendingMail()).toEqual(pending);
    expect(clone(app.family.peekFamily())).toEqual(before); // delivery never touches the pet record
  });

  test('every postcard of the species comes once before any repeats, and each stays in the pet\'s own collection (15 of 15)', async () => {
    for (const species of ['shiba', 'rat']) {
      const app = await boot([homePet(), retiredPet('pet-away', species)]);
      await app.mail.runPawadiseDeliveries(new Date(T0), rng);
      const seen: string[] = [];
      for (let i = 1; i <= 15; i += 1) {
        const at = T0 + 4 * DAY * i;
        setClock(at);
        expect(await app.mail.runPawadiseDeliveries(new Date(at), rng)).toBe(1);
        const [item] = app.mail.getPendingMail();
        seen.push(item.designKey);
        expect(await app.mail.openPendingMail(item.id)).toMatchObject({ petId: 'pet-away', image: item.designKey });
        expect(app.mail.getPendingMail()).toEqual([]);
      }
      expect(new Set(seen).size).toBe(15);
      expect([...seen].sort()).toEqual([...designKeys(species)].sort());
      const collection = app.postcards.peekPostcards()!;
      expect(collection).toHaveLength(15);
      expect(collection.every((c) => c.petId === 'pet-away' && c.image && c.image.startsWith(`${species}-postcard-`))).toBe(true);
      expect(new Set(collection.map((c) => c.id)).size).toBe(15); // no duplicate record

      // the cycle then starts over (a 16th arrives, any of the 15), without touching the 15 already kept
      setClock(T0 + 4 * DAY * 16);
      expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 4 * DAY * 16), rng)).toBe(1);
      expect(designKeys(species)).toContain(app.mail.getPendingMail()[0].designKey);
      expect(app.postcards.peekPostcards()).toHaveLength(15);
    }
  });

  test('postcards stay with the pet forever: after it comes home they are all still there, still its own, and no new ones are scheduled', async () => {
    const app = await boot([homePet(), retiredPet('pet-away', 'duck')]);
    await app.mail.runPawadiseDeliveries(new Date(T0), rng);
    for (let i = 1; i <= 3; i += 1) {
      setClock(T0 + 4 * DAY * i);
      await app.mail.runPawadiseDeliveries(new Date(T0 + 4 * DAY * i), rng);
      await app.mail.openPendingMail(app.mail.getPendingMail()[0].id);
    }
    const kept = clone(app.postcards.peekPostcards());
    expect(kept).toHaveLength(3);

    expect(await app.family.returnPetHome('pet-away')).toEqual({ ok: true });
    setClock(T0 + 20 * DAY);
    expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 20 * DAY), rng)).toBe(0);
    expect((await savedMail(app)).schedule).toEqual({}); // a pet at home sends nothing (as before)
    expect(clone(app.postcards.peekPostcards())).toEqual(kept); // the scrapbook is permanent
    const stored = JSON.parse((await app.AsyncStorage.getItem('@ProductivityPet:pawadisePostcards')) as string);
    expect(stored).toEqual(kept);
  });
});

describe('existing mail is never overwritten or repeated', () => {
  test('a saved schedule and an unopened postcard of an already-retired pet stay exactly as they are', async () => {
    const mail = {
      version: 1,
      schedule: { 'pet-away': { nextAt: iso(T0 + 30 * DAY) } },
      pending: [{ id: 'pawadise-pet-away-1', petId: 'pet-away', designKey: 'turtle-postcard-4', title: 'Greetings from Pawadise!', message: '', arrivedAt: iso(T0 - DAY) }],
    };
    const app = await boot([homePet(), retiredPet('pet-away', 'turtle')], mail);
    const family = clone(app.family.peekFamily());
    const raw = await app.AsyncStorage.getItem(MAIL_KEY);

    expect(await app.mail.runPawadiseDeliveries(new Date(T0), rng)).toBe(0);
    expect(await app.AsyncStorage.getItem(MAIL_KEY)).toBe(raw); // nothing changed, so nothing was even saved
    expect(app.mail.getPendingMail()).toHaveLength(1);
    expect(clone(app.family.peekFamily())).toEqual(family);
  });

  test('two retired pets of different animals: each gets only its own species\' postcards, kept with the right pet', async () => {
    const app = await boot([homePet(), retiredPet('pet-rat', 'rat'), retiredPet('pet-shiba', 'shiba')]);
    await app.mail.runPawadiseDeliveries(new Date(T0), rng);
    setClock(T0 + 4 * DAY);
    expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 4 * DAY), rng)).toBe(2);
    const byPet = Object.fromEntries(app.mail.getPendingMail().map((m) => [m.petId, m.designKey]));
    expect(byPet['pet-rat']).toMatch(/^rat-postcard-\d+$/);
    expect(byPet['pet-shiba']).toMatch(/^shiba-postcard-\d+$/);
    for (const item of [...app.mail.getPendingMail()]) await app.mail.openPendingMail(item.id);
    const collection = app.postcards.peekPostcards()!;
    expect(collection.find((c) => c.petId === 'pet-rat')!.image).toBe(byPet['pet-rat']);
    expect(collection.find((c) => c.petId === 'pet-shiba')!.image).toBe(byPet['pet-shiba']);
  });

  test('the kitty is unchanged: a retired kitty still gets the kitty\'s own ten designs', async () => {
    const app = await boot([homePet(), retiredPet('pet-away', undefined)]);
    await app.mail.runPawadiseDeliveries(new Date(T0), rng);
    setClock(T0 + 4 * DAY);
    expect(await app.mail.runPawadiseDeliveries(new Date(T0 + 4 * DAY), rng)).toBe(1);
    expect(app.mail.getPendingMail()[0].designKey).toMatch(/^cat-postcard-\d+$/);
    expect(designKeys('cat')).toHaveLength(10);
  });
});
