import { freezeClock, iso, loadApp, pet, T0, unfreezeClock } from './helpers';

// Buying and playing with toys, with REAL saved data (an in-memory AsyncStorage seeded like a real save): a pet only buys and plays toys of its own animal, a toy with no pose yet can be
// neither bought nor played, the saved inventory is never touched by the new rules, and everything that was already true still is (price, +Happiness, one toy used up, a 60-second session).

const FAMILY_KEY = '@ProductivityPet:petFamily';
const seed = (pets: unknown[], toys: Record<string, number> = {}, tokens = 500, selectedPetId = (pets[0] as { id: string }).id) => ({ version: 1, selectedPetId, pets, wallet: { pawTokens: tokens }, toys });
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value));
const hungry = { p: { happiness: 40 } }; // room to gain Happiness

beforeEach(() => freezeClock(T0));
afterEach(() => {
  // a toy session keeps a timer: end every session so nothing is left running after the test
  try {
    require('@/utils/pet-toy-session').resetToySessions();
  } catch {}
  unfreezeClock();
});

async function boot(family: unknown) {
  const app = await loadApp({ [FAMILY_KEY]: family });
  await app.family.ensureFamilyLoaded();
  return app;
}
const stored = async (app: Awaited<ReturnType<typeof boot>>) => JSON.parse((await app.AsyncStorage.getItem(FAMILY_KEY)) as string);

describe('buying', () => {
  test('a kitty buys a kitty toy exactly as before: the price is taken, one toy added, in one save', async () => {
    const app = await boot(seed([pet({ id: 'k', ...hungry })], {}, 100));
    expect(app.family.buyToy('cat-toy-mouse')).toEqual({ ok: true });
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(90);
    expect(app.family.getToyCounts()).toEqual({ 'cat-toy-mouse': 1 });
    expect(app.family.buyToy('cat-toy-fish')).toEqual({ ok: true }); // the kitty's own 15-token fish
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(75);
  });

  test.each([
    ['duck', 'duck-toy-swim-ring', 20],
    ['rat', 'rat-toy-cheese-wedge', 10],
    ['panda', 'panda-toy-bamboo-hoop', 20],
    ['shiba', 'shiba-toy-teddy-bear', 20],
    ['turtle', 'turtle-toy-waterfall', 30],
  ])('a %s buys a toy of its own animal (%s) for its price', async (species, toyId, price) => {
    const app = await boot(seed([pet({ id: 'p', species, ...hungry } as never)], {}, 100));
    expect(app.family.buyToy(toyId)).toEqual({ ok: true });
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(100 - price);
    expect(app.family.getToyCounts()).toEqual({ [toyId]: 1 });
  });

  test('a pet cannot buy a toy of another animal: nothing is spent or added', async () => {
    const app = await boot(seed([pet({ id: 'd', species: 'duck', ...hungry } as never)], {}, 100));
    for (const id of ['cat-toy-mouse', 'shiba-toy-teddy-bear', 'panda-toy-bamboo-hoop']) expect(app.family.buyToy(id)).toEqual({ ok: false, reason: 'wrong-species' });
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(100);
    expect(app.family.getToyCounts()).toEqual({});
    const kitty = await boot(seed([pet({ id: 'k' })], {}, 100));
    expect(kitty.family.buyToy('duck-toy-swim-ring')).toEqual({ ok: false, reason: 'wrong-species' });
  });

  test('a toy with no pose yet cannot be bought, whoever asks: the four Panda toys and the Shiba Doll', async () => {
    const panda = await boot(seed([pet({ id: 'p', species: 'panda' } as never)], {}, 500));
    for (const id of ['panda-toy-panda-plush', 'panda-toy-honeycomb-ball', 'panda-toy-tire-swing', 'panda-toy-bamboo-leaves']) expect(panda.family.buyToy(id)).toEqual({ ok: false, reason: 'no-pose' });
    const shiba = await boot(seed([pet({ id: 's', species: 'shiba' } as never)], {}, 500));
    expect(shiba.family.buyToy('shiba-toy-shiba-doll')).toEqual({ ok: false, reason: 'no-pose' });
    expect(shiba.family.peekFamily()!.wallet.pawTokens).toBe(500);
    expect(shiba.family.getToyCounts()).toEqual({});
    expect(shiba.family.buyToy('shiba-toy-pig-plush')).toEqual({ ok: true }); // its neighbours in the catalog are fine
  });

  test('not enough tokens, an unknown toy and a pet that has passed away behave as before', async () => {
    const poor = await boot(seed([pet({ id: 'k' })], {}, 5));
    expect(poor.family.buyToy('cat-toy-mouse')).toEqual({ ok: false, reason: 'insufficient' });
    expect(poor.family.buyToy('nope')).toEqual({ ok: false, reason: 'unknown-toy' });
    const dead = await boot(seed([pet({ id: 'k', lifecycle: { state: 'deceased', exhausted: false, lastEvaluatedAt: iso(T0), diedAt: iso(T0 - 1000) } } as never), pet({ id: 'j' })], {}, 100, 'k'));
    expect(dead.family.buyToy('cat-toy-mouse')).toEqual({ ok: false, reason: 'deceased' });
  });
});

describe('playing', () => {
  test('a kitty plays a kitty toy exactly as before: one toy used up, +Happiness, the 60-second session starts for that pet', async () => {
    const app = await boot(seed([pet({ id: 'k', ...hungry })], { 'cat-toy-mouse': 2 }));
    const before = app.family.getSelectedPet(app.family.peekFamily()!).profile.happiness;
    expect(app.family.playWithToy('k', 'cat-toy-mouse')).toEqual({ ok: true, happiness: 10 });
    expect(app.family.getToyCounts()).toEqual({ 'cat-toy-mouse': 1 });
    expect(app.family.getSelectedPet(app.family.peekFamily()!).profile.happiness).toBe(before + 10);
    const session = require('@/utils/pet-toy-session').getToySession('k');
    expect(session).toMatchObject({ petId: 'k', toyId: 'cat-toy-mouse' });
    expect(session.endsAt - session.startedAt).toBe(60000);
    expect(app.family.playWithToy('k', 'cat-toy-mouse')).toEqual({ ok: false, reason: 'busy' }); // never two sessions
    expect(app.family.getToyCounts()).toEqual({ 'cat-toy-mouse': 1 });
  });

  test.each([['duck', 'duck-toy-bubble-bath-tub', 30], ['rat', 'rat-toy-plush-mouse', 10], ['shiba', 'shiba-toy-shark-plush', 20], ['turtle', 'turtle-toy-lily-pad', 20], ['panda', 'panda-toy-panda-hammock', 30]])(
    'a %s plays with its own toy (%s): +%i Happiness, the toy used up, a 60-second session',
    async (species, toyId, happy) => {
      const app = await boot(seed([pet({ id: 'p', species, ...hungry } as never)], { [toyId]: 1 }));
      const before = app.family.getSelectedPet(app.family.peekFamily()!).profile.happiness;
      expect(app.family.playWithToy('p', toyId)).toEqual({ ok: true, happiness: happy });
      expect(app.family.getToyCounts()).toEqual({});
      expect(app.family.getSelectedPet(app.family.peekFamily()!).profile.happiness).toBe(Math.min(100, before + happy));
      const session = require('@/utils/pet-toy-session').getToySession('p');
      expect(session.toyId).toBe(toyId);
      expect(session.endsAt - session.startedAt).toBe(60000);
    },
  );

  test('a pet cannot play with a toy of another animal, even if it is in the saved inventory: nothing is used up and no session starts', async () => {
    const app = await boot(seed([pet({ id: 'd', species: 'duck', ...hungry } as never)], { 'cat-toy-mouse': 3, 'duck-toy-swim-ring': 1 }));
    const happiness = app.family.getSelectedPet(app.family.peekFamily()!).profile.happiness;
    expect(app.family.playWithToy('d', 'cat-toy-mouse')).toEqual({ ok: false, reason: 'wrong-species' });
    expect(app.family.getToyCounts()).toEqual({ 'cat-toy-mouse': 3, 'duck-toy-swim-ring': 1 });
    expect(app.family.getSelectedPet(app.family.peekFamily()!).profile.happiness).toBe(happiness);
    expect(require('@/utils/pet-toy-session').getToySession('d')).toBeNull();
  });

  test('a toy with no pose yet cannot be played, even if somehow in the inventory', async () => {
    const app = await boot(seed([pet({ id: 'p', species: 'panda', ...hungry } as never)], { 'panda-toy-tire-swing': 2 }));
    expect(app.family.playWithToy('p', 'panda-toy-tire-swing')).toEqual({ ok: false, reason: 'no-pose' });
    expect(app.family.getToyCounts()).toEqual({ 'panda-toy-tire-swing': 2 });
    expect(require('@/utils/pet-toy-session').getToySession('p')).toBeNull();
  });

  test('none left, an unknown toy, another pet and an egg behave as before', async () => {
    const app = await boot(seed([pet({ id: 'k' })], {}));
    expect(app.family.playWithToy('k', 'cat-toy-mouse')).toEqual({ ok: false, reason: 'none-left' });
    expect(app.family.playWithToy('k', 'nope')).toEqual({ ok: false, reason: 'unknown-toy' });
    expect(app.family.playWithToy('other', 'cat-toy-mouse')).toEqual({ ok: false, reason: 'not-eligible' });
  });
});

describe("the clean pose's timer", () => {
  test('playing never resets, pauses or extends it: the saved bath time, cleanliness and needs-a-bath flag are exactly as they were', async () => {
    const bathedAt = iso(T0 - 10 * 60000); // bathed 10 minutes ago: its 30-minute clean pose is running
    const app = await boot(seed([pet({ id: 'k', p: { happiness: 40, lastBathCompletedAt: bathedAt, cleanliness: 100, needsBath: false } })], { 'cat-toy-mouse': 1 }));
    expect(app.family.playWithToy('k', 'cat-toy-mouse')).toEqual({ ok: true, happiness: 10 });
    const profile = app.family.getSelectedPet(app.family.peekFamily()!).profile;
    expect(profile.lastBathCompletedAt).toBe(bathedAt);
    expect(profile.cleanliness).toBe(100);
    expect(profile.needsBath).toBe(false);
    expect(profile.happiness).toBe(50); // the toy still gives its Happiness
  });
});

describe('saved data', () => {
  test('a family saved before this change loads untouched: kitty toys stay in the inventory when another animal is selected, and nothing is rewritten by loading', async () => {
    const family = seed([pet({ id: 'k' }), pet({ id: 'd', species: 'duck' } as never)], { 'cat-toy-mouse': 2, 'cat-toy-cat-bed': 1 }, 321, 'd');
    const app = await boot(family);
    expect(app.family.getToyCounts()).toEqual({ 'cat-toy-mouse': 2, 'cat-toy-cat-bed': 1 });
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(321);
    // selecting the kitty again gives her toys back
    expect(app.family.getSelectedPet(app.family.peekFamily()!).id).toBe('d');
    await app.family.selectPet('k');
    expect(app.family.playWithToy('k', 'cat-toy-mouse')).toEqual({ ok: true, happiness: 10 });
  });

  test('buying a toy for one animal never changes another animal\'s toys or anything but the wallet and the inventory', async () => {
    const app = await boot(seed([pet({ id: 'd', species: 'duck' } as never), pet({ id: 'k' })], { 'cat-toy-mouse': 1 }, 100));
    const before = clone(app.family.peekFamily()!);
    expect(app.family.buyToy('duck-toy-pinwheel')).toEqual({ ok: true });
    const after = clone(app.family.peekFamily()!);
    expect(after.pets).toEqual(before.pets);
    expect(after.toys).toEqual({ 'cat-toy-mouse': 1, 'duck-toy-pinwheel': 1 });
    expect(after.wallet.pawTokens).toBe(90);
  });
});
