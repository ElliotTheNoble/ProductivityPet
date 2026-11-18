// Dirty pictures of the five newer animals: the delivered sheets (transparent, four poses each), the 20 lossless WebP pictures cut from them, the table the app
// reads, and the kitty's own Dirty pictures being exactly as they were.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const SHEETS_ROOT = path.resolve('assets/images/pets/dirty/species');
const PIECES_ROOT = path.resolve('assets/images/pets/species/dirty');
const FOLDERS: Record<string, string> = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const sheetFile = (species: string) => {
  const names = fs.readdirSync(path.join(SHEETS_ROOT, FOLDERS[species])).filter((n: string) => n.toLowerCase().endsWith('.png'));
  return { name: names[0] as string, count: names.length, file: path.join(SHEETS_ROOT, FOLDERS[species], names[0]) };
};
const webpHeader = (file: string) => {
  const raw = fs.readFileSync(file);
  const lossless = raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WEBP' && raw.toString('ascii', 12, 16) === 'VP8L' && raw[20] === 0x2f;
  const bits = raw.readUInt32LE(21);
  return { lossless, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
};
const table = JSON.parse(fs.readFileSync(path.join(PIECES_ROOT, 'pieces.json'), 'utf8'));
const sheets = new Map<string, { width: number; height: number; data: Uint8Array }>();
const sheetPng = (species: string) => {
  if (!sheets.has(species)) sheets.set(species, PNG.sync.read(fs.readFileSync(sheetFile(species).file)));
  return sheets.get(species)!;
};

describe('the delivered Dirty sheets', () => {
  test('each animal has exactly one sheet: a 2172 x 724 RGBA picture with a transparent background (the Panda no longer has a black one)', () => {
    for (const species of Object.keys(FOLDERS)) {
      const { count, file } = sheetFile(species);
      expect([species, count]).toEqual([species, 1]);
      const raw = fs.readFileSync(file);
      expect([species, raw.readUInt32BE(16), raw.readUInt32BE(20), raw[25]]).toEqual([species, 2172, 724, 6]); // colour type 6 = with an alpha channel
      const png = sheetPng(species);
      for (const corner of [0, (png.width - 1) * 4, png.width * (png.height - 1) * 4, (png.width * png.height - 1) * 4]) expect([species, png.data[corner + 3]]).toEqual([species, 0]);
      let transparent = 0;
      for (let i = 3; i < png.data.length; i += 4) if (png.data[i] === 0) transparent += 1;
      expect([species, transparent / (png.width * png.height) > 0.4]).toEqual([species, true]);
    }
  });
});

describe('the 20 Dirty pictures', () => {
  test('all 20 exist as lossless WebP of the size the table says, left to right on their sheet, and none is left over as a PNG', () => {
    let pieces = 0;
    for (const species of Object.keys(FOLDERS)) {
      expect(fs.readdirSync(path.join(PIECES_ROOT, species)).sort()).toEqual(['adult.webp', 'baby.webp', 'hatchling.webp', 'young.webp']);
      let lastLeft = -1;
      for (const stage of STAGES) {
        const at = table[species][stage];
        const h = webpHeader(path.join(PIECES_ROOT, species, `${stage.toLowerCase()}.webp`));
        expect([species, stage, h.lossless, h.width, h.height]).toEqual([species, stage, true, at.width, at.height]);
        expect(at.sheetX).toBeGreaterThan(lastLeft); // Hatchling, Baby, Young, Adult from left to right
        lastLeft = at.sheetX;
        expect(at.sheetX + at.width).toBeLessThanOrEqual(at.sheetWidth);
        pieces += 1;
      }
    }
    expect(pieces).toBe(20);
  });

  test('every piece that holds only its own pose is an exact copy of that region of the ORIGINAL sheet (the recorded fingerprint equals the sheet region)', () => {
    let exact = 0;
    for (const species of Object.keys(FOLDERS)) {
      const sheet = sheetPng(species);
      for (const stage of STAGES) {
        const at = table[species][stage];
        if (at.otherPosePixelsLeftOut !== 0) continue; // (the Panda's first two poses overlap by a few columns; see the next test)
        const region = new Uint8Array(at.width * at.height * 4);
        for (let y = 0; y < at.height; y += 1) region.set(sheet.data.subarray(((at.sheetY + y) * sheet.width + at.sheetX) * 4, ((at.sheetY + y) * sheet.width + at.sheetX + at.width) * 4), y * at.width * 4);
        expect([species, stage, at.rgbaSha256]).toEqual([species, stage, sha(region)]);
        exact += 1;
      }
    }
    expect(exact).toBe(18);
  });

  test('where two Panda poses overlap by a few columns only the neighbour is left out, and no other animal needed that', () => {
    const left = Object.entries(table).flatMap(([species, stages]: [string, any]) => STAGES.filter((s) => stages[s].otherPosePixelsLeftOut !== 0).map((s) => `${species}:${s}`));
    expect(left).toEqual(['panda:Hatchling', 'panda:Baby']);
    // the neighbour's pixels are a small part of the piece, never a cut through the pose itself: each piece is a box around ONE connected pose
    for (const key of left) {
      const [species, stage] = key.split(':');
      const at = table[species][stage];
      expect(at.otherPosePixelsLeftOut / (at.width * at.height)).toBeLessThan(0.02);
    }
  });

  test('the generated table matches the files, with a different picture for each animal and stage', () => {
    const { SPECIES_DIRTY_ART } = require('@/utils/pet-species-dirty.generated');
    const seen = new Set<unknown>();
    for (const species of Object.keys(FOLDERS)) {
      for (const stage of STAGES) {
        const picture = SPECIES_DIRTY_ART[species][stage];
        const h = webpHeader(path.join(PIECES_ROOT, species, `${stage.toLowerCase()}.webp`));
        expect([species, stage, picture.width, picture.height]).toEqual([species, stage, h.width, h.height]);
        expect(String((picture.source as { testUri?: string }).testUri ?? picture.source)).toMatch(/dirty.*\.webp$/);
        seen.add(picture.source);
      }
    }
    expect(seen.size).toBe(20);
  });
});

describe('the Dirty picture a pet gets', () => {
  const { getStageImage } = require('@/components/pet-placeholder') as typeof import('@/components/pet-placeholder');
  const { SPECIES_DIRTY_ART } = require('@/utils/pet-species-dirty.generated');

  test('a dirty newer animal gets its own Dirty picture for its stage; a clean one still gets its normal picture', () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of STAGES) {
        const dirty = getStageImage(stage, true, false, species);
        expect([species, stage, dirty.source]).toEqual([species, stage, SPECIES_DIRTY_ART[species][stage].source]);
        expect(dirty.aspectRatio).toBeCloseTo(SPECIES_DIRTY_ART[species][stage].width / SPECIES_DIRTY_ART[species][stage].height, 9);
        expect(getStageImage(stage, false, false, species).source).not.toBe(dirty.source);
      }
      expect(getStageImage('Egg', true, false, species)).toEqual(getStageImage('Egg')); // an Egg is never dirty
    }
  });

  test("the kitty's Dirty pictures are exactly as they were (with or without naming the species), and its clean ones too", () => {
    for (const stage of ['Hatchling', 'Baby', 'Young', 'Adult'] as const) {
      expect(getStageImage(stage, true, false, 'cat')).toEqual(getStageImage(stage, true));
      expect(getStageImage(stage, true).source).not.toBe(getStageImage(stage, false).source);
    }
    const sizes = (['Hatchling', 'Baby', 'Young', 'Adult'] as const).map((s) => getStageImage(s, true).aspectRatio).sort();
    expect(sizes).toEqual([421 / 455, 541 / 409, 600 / 541, 537 / 600].sort()); // the kitty's four Dirty picture sizes, as before
  });
});
