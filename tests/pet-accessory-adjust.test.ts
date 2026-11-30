import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';
import {
  EMPTY_STORE, STORAGE_KEY, ZERO_DELTA, accessoryKey, adjustedPlacement, applyDelta, categoryKey, categoryOf, exportAccessory, exportAll, loadStore, parseStore, saveStore, setDelta, setTuning,
} from '@/utils/pet-accessory-adjust';
import { resolveAccessoryPlacement } from '@/utils/pet-accessory-resolve';

// The development accessory editor's maths: its adjustments sit on top of the placement the app itself computes.

const bow = PET_ACCESSORY_ART['bow-1'];
const bow2 = PET_ACCESSORY_ART['bow-2'];
const hat = Object.keys(PET_ACCESSORY_ART).find((id) => PET_ACCESSORY_ART[id].slot === 'headHat')!;
const aspect = (a: typeof bow) => a.cropWidth / a.cropHeight;
const base = resolveAccessoryPlacement('shiba', 'Hatchling', 'bow-1')!.placement;
const n = (s: string | undefined) => parseFloat(s ?? '0');

describe('applyDelta', () => {
  test('no adjustment returns the very same placement', () => {
    expect(applyDelta(base, aspect(bow), undefined)).toBe(base);
    expect(applyDelta(base, aspect(bow), ZERO_DELTA)).toBe(base);
  });
  test('moving right by 1% of the pet width shifts the centre by 1% (marginLeft counts twice in the centring); down is marginTop', () => {
    const moved = applyDelta(base, aspect(bow), { ...ZERO_DELTA, dx: 1, dy: 2 });
    expect(n(moved.marginLeft) - n(base.marginLeft)).toBeCloseTo(2, 6);
    expect(n(moved.marginTop) - n(base.marginTop)).toBeCloseTo(2, 6);
    expect(moved.width).toBe(base.width);
  });
  test("size grows around the accessory's own centre", () => {
    const grown = applyDelta(base, aspect(bow), { ...ZERO_DELTA, size: 150 });
    expect(n(grown.width)).toBeCloseTo(n(base.width) * 1.5, 3);
    const centre = (p: typeof base) => n(p.marginTop) + n(p.width) / aspect(bow) / 2;
    expect(centre(grown)).toBeCloseTo(centre(base), 3);
  });
  test('rotation adds (clockwise positive); stretch x and y are independent multipliers', () => {
    const p = applyDelta({ ...base, rotate: '2deg', scaleX: 1.1 }, aspect(bow), { ...ZERO_DELTA, rot: 10, sx: 120, sy: 50 });
    expect(p.rotate).toBe('12deg');
    expect(p.scaleX).toBeCloseTo(1.32, 6);
    expect(p.scaleY).toBeCloseTo(0.5, 6);
  });
});

describe('category and individual adjustments', () => {
  const species = 'shiba';
  const stage = 'Hatchling';
  const baseOf = (id: string) => resolveAccessoryPlacement(species, stage, id)!;
  test('a category adjustment moves every accessory of that category and nothing else', () => {
    const store = setDelta(EMPTY_STORE, 'categories', categoryKey(species, stage, 'Bows'), { ...ZERO_DELTA, dy: 3 });
    for (const id of ['bow-1', 'bow-2']) {
      expect(n(adjustedPlacement(store, species, stage, id, PET_ACCESSORY_ART[id], baseOf(id).placement).marginTop) - n(baseOf(id).placement.marginTop)).toBeCloseTo(3, 6);
    }
    expect(adjustedPlacement(store, species, stage, hat, PET_ACCESSORY_ART[hat], baseOf(hat).placement)).toEqual(baseOf(hat).placement);
    // another pet and another stage are untouched
    const turtle = resolveAccessoryPlacement('turtle', 'Hatchling', 'bow-1')!;
    expect(adjustedPlacement(store, 'turtle', 'Hatchling', 'bow-1', bow, turtle.placement)).toEqual(turtle.placement);
    const adult = resolveAccessoryPlacement(species, 'Adult', 'bow-1')!;
    expect(adjustedPlacement(store, species, 'Adult', 'bow-1', bow, adult.placement)).toEqual(adult.placement);
  });
  test('an individual adjustment stacks on the category one and touches only its own accessory', () => {
    let store = setDelta(EMPTY_STORE, 'categories', categoryKey(species, stage, 'Bows'), { ...ZERO_DELTA, dx: 1 });
    store = setDelta(store, 'accessories', accessoryKey(species, stage, 'bow-1'), { ...ZERO_DELTA, dx: 2 });
    const a = adjustedPlacement(store, species, stage, 'bow-1', bow, baseOf('bow-1').placement);
    const b = adjustedPlacement(store, species, stage, 'bow-2', bow2, baseOf('bow-2').placement);
    expect(n(a.marginLeft) - n(baseOf('bow-1').placement.marginLeft)).toBeCloseTo(6, 6); // (1 + 2) visible, doubled
    expect(n(b.marginLeft) - n(baseOf('bow-2').placement.marginLeft)).toBeCloseTo(2, 6);
  });
  test('the kitty is the reference and is never adjusted', () => {
    const store = setDelta(EMPTY_STORE, 'categories', categoryKey('cat', 'Adult', 'Bows'), { ...ZERO_DELTA, dx: 5 });
    const kitty = resolveAccessoryPlacement('cat', 'Adult', 'bow-1')!.placement;
    expect(adjustedPlacement(store, 'cat', 'Adult', 'bow-1', bow, kitty)).toBe(kitty);
  });
  test('resetting (a zero adjustment) removes the entry', () => {
    const key = accessoryKey(species, stage, 'bow-1');
    const set = setDelta(EMPTY_STORE, 'accessories', key, { ...ZERO_DELTA, rot: 4 });
    expect(Object.keys(set.accessories)).toEqual([key]);
    expect(setDelta(set, 'accessories', key, ZERO_DELTA).accessories).toEqual({});
  });
  test('categories are hats and bows by slot', () => {
    expect(categoryOf(bow)).toBe('Bows');
    expect(categoryOf(PET_ACCESSORY_ART[hat])).toBe('Hats');
  });
});

describe('saving and exporting', () => {
  const store = setTuning(
    setDelta(setDelta(EMPTY_STORE, 'categories', categoryKey('shiba', 'Hatchling', 'Bows'), { ...ZERO_DELTA, dx: -2, dy: 1 }), 'accessories', accessoryKey('shiba', 'Hatchling', 'bow-2'), { ...ZERO_DELTA, rot: 7, sx: 110, sy: 90, size: 105 }),
    'shiba:Hatchling',
    { nx: 0.01 }
  );
  test('a saved store reads back identically; broken or hostile data is dropped', () => {
    const mem: Record<string, string> = {};
    (globalThis as { localStorage?: unknown }).localStorage = { getItem: (k: string) => mem[k] ?? null, setItem: (k: string, v: string) => { mem[k] = v; } };
    expect(saveStore(store)).toBe(true);
    expect(loadStore()).toEqual(store);
    expect(parseStore('not json')).toEqual(EMPTY_STORE);
    expect(parseStore(JSON.stringify({ categories: { a: { dx: 'x' }, b: { ...ZERO_DELTA, dx: 1 } }, accessories: 5 })).categories).toEqual({ b: { ...ZERO_DELTA, dx: 1 } });
    mem[STORAGE_KEY] = 'null';
    expect(loadStore()).toEqual(EMPTY_STORE);
    delete (globalThis as { localStorage?: unknown }).localStorage;
    expect(loadStore()).toEqual(EMPTY_STORE); // no storage at all: still works
  });
  test('one accessory exports its exact species, stage, id, category, position, size, rotation and both stretches', () => {
    const e = exportAccessory(store, 'shiba', 'Hatchling', 'bow-2', bow2)!;
    expect(e).toMatchObject({ species: 'shiba', stage: 'Hatchling', id: 'bow-2', category: 'Bows', accessoryAdjustment: { rot: 7, sx: 110, sy: 90, size: 105 } });
    expect(Object.keys(e.final).sort()).toEqual(['marginLeft', 'marginTop', 'rotate', 'scaleX', 'scaleY', 'width']);
    expect(e.final.rotate).toBeCloseTo(7, 6);
    expect(e.final.scaleX).toBeCloseTo(1.1, 6);
    expect(e.final.scaleY).toBeCloseTo(0.9, 6);
    expect(e.final.width).toBeCloseTo(e.base.width * 1.05, 3);
  });
  test('copy-all lists the category adjustment, the anchor nudge and every touched accessory (only for that pet and stage)', () => {
    const all = exportAll(store, PET_ACCESSORY_ART) as { categories: unknown[]; anchorTunings: unknown[]; accessories: { species: string; stage: string; category: string }[] };
    expect(all.categories).toEqual([{ species: 'shiba', stage: 'Hatchling', category: 'Bows', adjustment: { ...ZERO_DELTA, dx: -2, dy: 1 } }]);
    expect(all.anchorTunings).toEqual([{ species: 'shiba', stage: 'Hatchling', nudges: { nx: 0.01 } }]);
    expect(all.accessories.length).toBeGreaterThan(20);
    expect(all.accessories.every((a) => a.species === 'shiba' && a.stage === 'Hatchling' && a.category === 'Bows')).toBe(true);
  });
  test("an empty store exports nothing and the app's own placements are unchanged", () => {
    expect((exportAll(EMPTY_STORE, PET_ACCESSORY_ART) as { accessories: unknown[] }).accessories).toEqual([]);
    const own = resolveAccessoryPlacement('duck', 'Baby', 'bow-1')!;
    expect(adjustedPlacement(EMPTY_STORE, 'duck', 'Baby', 'bow-1', bow, own.placement)).toBe(own.placement);
  });
});
