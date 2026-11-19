import { namesEs } from '@/i18n/names.es';
import { CAT_TOYS } from '@/utils/toys/cat-toys';
import { TOY_POSES, TOY_SPRITES } from '@/utils/toys/toy-art.generated';
import { getOfferedToys, getToy, getToyArtFor, getToySpeciesFor, isToyAvailable, TOY_SPECIES } from '@/utils/toys/toy-catalog';
import { SPECIES_TOY_DATA } from '@/utils/toys/species-toy-data';
import { getToyPose, toySlot } from '@/utils/toys/toy-pose';
import { TOY_PRICING } from '@/utils/toys/toy-config';

// The toy catalogs: the kitty's exactly as they were, the five newer animals' own (names, tiers, order, "no pose yet" marks), which toys are offered, and which pose belongs to which toy.

const KITTY_TOYS: [string, string, string, number][] = [
  ['cat-toy-mouse', 'Plush Mouse', 'r1c1', 10], ['cat-toy-fish', 'Blue Fish Plush', 'r1c2', 15], ['cat-toy-yarn', 'Pink Yarn Ball', 'r1c3', 20], ['cat-toy-feather-wand', 'Feather Wand', 'r1c4', 20],
  ['cat-toy-crinkle-ball', 'Crinkle Ball', 'r1c5', 10], ['cat-toy-chick', 'Chick Plush', 'r1c6', 20], ['cat-toy-paw-tunnel', 'Paw Tunnel', 'r2c1', 30], ['cat-toy-catnip-candy', 'Catnip Candy', 'r2c2', 10],
  ['cat-toy-ball-tower', 'Ball Tower', 'r2c3', 30], ['cat-toy-spring-paw', 'Spring Paw Toy', 'r2c4', 20], ['cat-toy-jingle-ball', 'Jingle Bell Ball', 'r2c5', 10], ['cat-toy-mint-pom', 'Mint Pom-Pom', 'r2c6', 10],
  ['cat-toy-heart-pillow', 'Heart Pillow', 'r3c1', 20], ['cat-toy-pastel-pom', 'Pastel Pom-Pom', 'r3c2', 10], ['cat-toy-goldfish', 'Goldfish Plush', 'r3c3', 20], ['cat-toy-cat-bed', 'Cat Bed', 'r3c4', 30],
  ['cat-toy-star-stand', 'Dangling Star Stand', 'r3c5', 30], ['cat-toy-cube-house', 'Cat Cube House', 'r3c6', 30], ['cat-toy-shrimp', 'Shrimp Plush', 'r4c1', 10], ['cat-toy-fishbone', 'Fishbone Plush', 'r4c2', 10],
  ['cat-toy-butterfly', 'Butterfly Toy', 'r4c3', 20], ['cat-toy-daisy', 'Daisy Toy', 'r4c4', 10], ['cat-toy-rainbow', 'Rainbow Toy', 'r4c5', 20], ['cat-toy-strawberry-milk', 'Strawberry Milk Toy', 'r4c6', 20],
];
const SPECIES = ['cat', 'duck', 'rat', 'panda', 'shiba', 'turtle'] as const;
const TOY_COUNT = { cat: 24, duck: 24, rat: 25, panda: 24, shiba: 30, turtle: 24 };
const OFFERED = { cat: 24, duck: 24, rat: 25, panda: 20, shiba: 29, turtle: 24 };

describe('the kitty\'s toys are exactly as they were', () => {
  test('24 toys with the same ids, names, sheet slots, prices and Happiness, in the same order', () => {
    expect(CAT_TOYS.map((t) => [t.id, t.name, t.artSlot, t.price])).toEqual(KITTY_TOYS);
    expect(CAT_TOYS.every((t) => t.species === 'cat' && t.happiness === t.price && !t.noPose)).toBe(true);
    expect(TOY_SPECIES[0].id).toBe('cat');
    expect(TOY_SPECIES[0].label).toBe('Cat Toys');
    expect(TOY_SPECIES[0].toys).toBe(CAT_TOYS);
  });
});

describe('the five newer animals\' catalogs', () => {
  test('each animal has its own block with the right number of toys; ids are unique across all 151 toys and carry the animal', () => {
    expect(TOY_SPECIES.map((s) => s.id)).toEqual([...SPECIES]);
    const ids = new Set<string>();
    for (const s of TOY_SPECIES) {
      expect([s.id, s.toys.length]).toEqual([s.id, TOY_COUNT[s.id as keyof typeof TOY_COUNT]]);
      for (const toy of s.toys) {
        ids.add(toy.id);
        expect(toy.species).toBe(s.id);
        if (s.id !== 'cat') expect(toy.id).toMatch(new RegExp(`^${s.id}-toy-[a-z-]+$`));
        expect(getToy(toy.id)).toBe(toy);
      }
    }
    expect(ids.size).toBe(151);
  });

  test('prices are the kitty\'s tiers (10 / 20 / 30), Happiness equals the price, and the pricing table knows every toy', () => {
    for (const s of TOY_SPECIES) {
      for (const toy of s.toys) {
        expect([toy.id, [10, 15, 20, 30].includes(toy.price)]).toEqual([toy.id, true]); // (15 is the kitty's fish, kept)
        expect([toy.id, toy.happiness]).toEqual([toy.id, toy.price]);
        expect(TOY_PRICING[toy.id]).toEqual({ price: toy.price, happiness: toy.happiness });
        if (s.id !== 'cat') expect([10, 20, 30]).toContain(toy.price);
      }
    }
  });

  test('the approved names, in sheet order, for a few places in each catalog', () => {
    const name = (species: string, slot: number) => getToySpeciesFor(species)!.toys[slot - 1].name;
    expect([name('duck', 1), name('duck', 15), name('duck', 24)]).toEqual(['Duck Swim Ring', 'Bubble Bath Tub', 'Straw Nest']);
    expect([name('rat', 1), name('rat', 14), name('rat', 25)]).toEqual(['Cheese Wedge', 'Plush Mouse', 'Strawberry House']);
    expect([name('panda', 1), name('panda', 12), name('panda', 21)]).toEqual(['Bamboo Bundle', 'Panda Hammock', 'Soccer Ball']);
    expect([name('shiba', 1), name('shiba', 7), name('shiba', 30)]).toEqual(['Teddy Bear', 'Shark Plush', 'Blue Spiky Bone']);
    expect([name('turtle', 1), name('turtle', 18), name('turtle', 24)]).toEqual(['Lettuce Leaf', 'Waterfall', 'Turtle Tube']);
    for (const species of ['duck', 'rat', 'panda', 'shiba', 'turtle'] as const) expect(SPECIES_TOY_DATA[species].map((r) => r.slug).length).toBe(TOY_COUNT[species]);
  });

  test('every name and block label has a Spanish name', () => {
    for (const s of TOY_SPECIES) {
      expect([s.label, namesEs[s.label]]).toEqual([s.label, expect.any(String)]);
      for (const toy of s.toys) expect([toy.name, typeof namesEs[toy.name]]).toEqual([toy.name, 'string']);
    }
    expect(namesEs['Duck Toys']).toBe('Juguetes para patos');
  });
});

describe('toys with no pose yet keep their place but are not offered', () => {
  test('exactly the four Panda toys and the Shiba Doll are marked, at their original slots', () => {
    const marked = TOY_SPECIES.flatMap((s) => s.toys.map((t, i) => (t.noPose ? [s.id, i + 1, t.name] : null)).filter(Boolean));
    expect(marked).toEqual([['panda', 2, 'Panda Plush'], ['panda', 22, 'Honeycomb Ball'], ['panda', 23, 'Tire Swing'], ['panda', 24, 'Bamboo Leaves'], ['shiba', 29, 'Shiba Doll']]);
    // the catalog keeps every toy: nothing is removed or renumbered
    expect(getToySpeciesFor('panda')!.toys).toHaveLength(24);
    expect(getToySpeciesFor('shiba')!.toys[28].artSlot).toBe('29');
  });

  test('getOfferedToys lists the animal\'s own toys that have a pose: 24 / 24 / 25 / 20 / 29 / 24, in catalog order', () => {
    for (const species of SPECIES) {
      const offered = getOfferedToys(species);
      expect([species, offered.length]).toEqual([species, OFFERED[species]]);
      expect(offered.every((t) => t.species === species && isToyAvailable(t))).toBe(true);
      expect(offered.map((t) => t.id)).toEqual(getToySpeciesFor(species)!.toys.filter((t) => !t.noPose).map((t) => t.id));
    }
    expect(getOfferedToys('dragon')).toEqual([]);
  });
});

describe('each toy and its pose', () => {
  test('a toy has a pose picture exactly when it is offered; 146 poses in all', () => {
    let poses = 0;
    for (const s of TOY_SPECIES) {
      for (const toy of s.toys) {
        const pose = getToyPose(toy.id, s.id);
        expect([toy.id, !!pose]).toEqual([toy.id, !toy.noPose]);
        if (pose) {
          poses += 1;
          expect(pose.toy).toBe(toy);
          expect(pose).toMatchObject(TOY_POSES[s.id as keyof typeof TOY_POSES][toySlot(toy)]);
        } else {
          expect(TOY_POSES[s.id as keyof typeof TOY_POSES][toySlot(toy)]).toBeUndefined();
        }
      }
    }
    expect(poses).toBe(146);
    expect(Object.keys(TOY_POSES.panda).map(Number)).toEqual(Array.from({ length: 24 }, (_, i) => i + 1).filter((n) => ![2, 22, 23, 24].includes(n)));
    expect(Object.keys(TOY_POSES.shiba).map(Number)).not.toContain(29);
  });

  test('a pose is only for a pet of the toy\'s own animal, and unknown toys have none', () => {
    expect(getToyPose('duck-toy-swim-ring', 'duck')).not.toBeNull();
    expect(getToyPose('duck-toy-swim-ring', 'cat')).toBeNull();
    expect(getToyPose('cat-toy-mouse', 'duck')).toBeNull();
    expect(getToyPose('panda-toy-panda-plush', 'panda')).toBeNull();
    expect(getToyPose('shiba-toy-shiba-doll', 'shiba')).toBeNull();
    expect(getToyPose('nope', 'cat')).toBeNull();
  });

  test('the kitty\'s "r<row>c<col>" slots map row by row (6 columns), the others\' numbers are their slot', () => {
    expect(toySlot(getToy('cat-toy-mouse')!)).toBe(1);
    expect(toySlot(getToy('cat-toy-cat-bed')!)).toBe(16);
    expect(toySlot(getToy('cat-toy-strawberry-milk')!)).toBe(24);
    expect(toySlot(getToy('shiba-toy-blue-spiky-bone')!)).toBe(30);
  });

  test('every toy draws a Shop card picture, and each new animal has one toy sprite per toy slot (also for the toys with no pose yet, so they can be added later)', () => {
    for (const s of TOY_SPECIES) for (const toy of s.toys) expect([toy.id, getToyArtFor(toy)]).toEqual([toy.id, expect.objectContaining({ cropWidth: expect.any(Number) })]);
    for (const species of ['duck', 'rat', 'panda', 'shiba', 'turtle'] as const) {
      expect([species, Object.keys(TOY_SPRITES[species]).map(Number)]).toEqual([species, Array.from({ length: TOY_COUNT[species] }, (_, i) => i + 1)]);
      for (const toy of getToySpeciesFor(species)!.toys) {
        const art = getToyArtFor(toy)!;
        const sprite = TOY_SPRITES[species][Number(toy.artSlot)];
        expect(art).toMatchObject({ source: sprite.source, sheetWidth: sprite.width, sheetHeight: sprite.height, cropX: 0, cropY: 0, cropWidth: sprite.width, cropHeight: sprite.height });
      }
    }
  });
});
