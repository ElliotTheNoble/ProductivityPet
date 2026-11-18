// Sick and Critical pictures of the five newer animals: the delivered sheets (transparent, four animals each), the 40 lossless WebP pictures cut from them (with every
// swirl, motion mark and squiggle), the table the app reads, the picture choice and floor line, and the kitty being exactly as it was.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const SHEETS_ROOT = path.resolve('assets/images/pets/health/species');
const PIECES_ROOT = path.resolve('assets/images/pets/species/health');
const FOLDERS: Record<string, string> = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const STATES = ['sick', 'critical'] as const;
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const sheetPath = (species: string, state: string) => {
  const names = fs.readdirSync(path.join(SHEETS_ROOT, FOLDERS[species])).filter((n: string) => n.toLowerCase().startsWith(`${state}_`));
  return { count: names.length, file: path.join(SHEETS_ROOT, FOLDERS[species], names[0]) };
};
const webpHeader = (file: string) => {
  const raw = fs.readFileSync(file);
  const lossless = raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WEBP' && raw.toString('ascii', 12, 16) === 'VP8L' && raw[20] === 0x2f;
  const bits = raw.readUInt32LE(21);
  return { lossless, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
};
const table = JSON.parse(fs.readFileSync(path.join(PIECES_ROOT, 'pieces.json'), 'utf8'));

describe('the delivered Sick and Critical sheets', () => {
  test('each animal has one Sick and one Critical sheet: a transparent RGBA picture about 2172 x 724', () => {
    for (const species of Object.keys(FOLDERS)) {
      for (const state of STATES) {
        const { count, file } = sheetPath(species, state);
        expect([species, state, count]).toEqual([species, state, 1]);
        const raw = fs.readFileSync(file);
        expect([species, state, raw[25]]).toEqual([species, state, 6]); // colour type 6 = with an alpha channel
        expect(Math.abs(raw.readUInt32BE(16) - 2172)).toBeLessThanOrEqual(2);
        expect(Math.abs(raw.readUInt32BE(20) - 724)).toBeLessThanOrEqual(2);
      }
    }
  });
});

describe('the 40 Sick and Critical pictures', () => {
  test('all 40 exist as lossless WebP of the size the table says, left to right on their sheet, and none is left over as a PNG', () => {
    let pieces = 0;
    for (const species of Object.keys(FOLDERS)) {
      expect(fs.readdirSync(path.join(PIECES_ROOT, species)).sort()).toEqual(
        STATES.flatMap((state) => ['adult', 'baby', 'hatchling', 'young'].map((stage) => `${state}_${stage}.webp`)).sort()
      );
      for (const state of STATES) {
        let lastLeft = -1;
        for (const stage of STAGES) {
          const at = table[species][state][stage];
          const h = webpHeader(path.join(PIECES_ROOT, species, `${state}_${stage.toLowerCase()}.webp`));
          expect([species, state, stage, h.lossless, h.width, h.height]).toEqual([species, state, stage, true, at.width, at.height]);
          expect(at.sheetX).toBeGreaterThan(lastLeft); // Hatchling, Baby, Young, Adult from left to right
          lastLeft = at.sheetX;
          expect(at.decorations).toBeGreaterThanOrEqual(3); // the swirl, the motion marks and squiggles travel with their own animal
          pieces += 1;
        }
      }
    }
    expect(pieces).toBe(40);
  });

  test('every piece is an exact copy of that region of the ORIGINAL sheet (recorded fingerprint), no animal had to be cut around another, and the four pieces hold ALL the visible pixels of the sheet', () => {
    for (const species of Object.keys(FOLDERS)) {
      for (const state of STATES) {
        const sheet = PNG.sync.read(fs.readFileSync(sheetPath(species, state).file));
        const inside = new Uint8Array(sheet.width * sheet.height);
        for (const stage of STAGES) {
          const at = table[species][state][stage];
          expect([species, state, stage, at.otherPixelsLeftOut]).toEqual([species, state, stage, 0]);
          const region = new Uint8Array(at.width * at.height * 4);
          for (let y = 0; y < at.height; y += 1) {
            region.set(sheet.data.subarray(((at.sheetY + y) * sheet.width + at.sheetX) * 4, ((at.sheetY + y) * sheet.width + at.sheetX + at.width) * 4), y * at.width * 4);
            inside.fill(1, (at.sheetY + y) * sheet.width + at.sheetX, (at.sheetY + y) * sheet.width + at.sheetX + at.width);
          }
          expect([species, state, stage, at.rgbaSha256]).toEqual([species, state, stage, sha(region)]);
        }
        let visible = 0;
        let held = 0;
        for (let i = 0; i < sheet.width * sheet.height; i += 1) {
          if (sheet.data[i * 4 + 3] > 10) {
            visible += 1;
            held += inside[i];
          }
        }
        expect([species, state, held]).toEqual([species, state, visible]);
      }
    }
  });

  test('the generated table matches the files, with a different picture for each animal, state and stage', () => {
    const { SPECIES_HEALTH_ART } = require('@/utils/pet-species-health.generated');
    const seen = new Set<unknown>();
    for (const species of Object.keys(FOLDERS)) {
      for (const state of STATES) {
        for (const stage of STAGES) {
          const picture = SPECIES_HEALTH_ART[species][state][stage];
          const h = webpHeader(path.join(PIECES_ROOT, species, `${state}_${stage.toLowerCase()}.webp`));
          expect([species, state, stage, picture.width, picture.height]).toEqual([species, state, stage, h.width, h.height]);
          expect(String((picture.source as { testUri?: string }).testUri ?? picture.source)).toMatch(/health.*\.webp$/);
          seen.add(picture.source);
        }
      }
    }
    expect(seen.size).toBe(40);
  });
});

describe('the Sick / Critical picture a pet gets', () => {
  const { getStageImage } = require('@/components/pet-placeholder') as typeof import('@/components/pet-placeholder');
  const { SPECIES_HEALTH_ART } = require('@/utils/pet-species-health.generated');
  const { getSpeciesHealthPicture, speciesFloorShift } = require('@/utils/pet-species') as typeof import('@/utils/pet-species');
  const { getHealthArt } = require('@/utils/pet-health-art') as typeof import('@/utils/pet-health-art');

  test('a Sick or Critical newer animal gets its own picture, which wins over Dirty; healthy and deceased get the normal / Dirty one; an Egg is never sick', () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of STAGES) {
        for (const state of STATES) {
          for (const dirty of [false, true]) {
            const picture = getStageImage(stage, dirty, false, species, state);
            expect([species, stage, state, dirty, picture.source]).toEqual([species, stage, state, dirty, SPECIES_HEALTH_ART[species][state][stage].source]);
          }
        }
        for (const healthy of ['healthy', 'deceased', undefined] as const) {
          expect(getStageImage(stage, false, false, species, healthy)).toEqual(getStageImage(stage, false, false, species));
          expect(getStageImage(stage, true, false, species, healthy)).toEqual(getStageImage(stage, true, false, species));
        }
      }
      expect(getStageImage('Egg', true, false, species, 'critical')).toEqual(getStageImage('Egg'));
      expect(getSpeciesHealthPicture(species, 'Egg', 'sick')).toBeNull();
    }
  });

  test("the kitty is unchanged: naming a health state gives the same picture as before, and its own Sick / Critical pictures are still the ones in pet-health-art", () => {
    for (const stage of STAGES) {
      for (const state of ['sick', 'critical', 'healthy'] as const) {
        expect(getStageImage(stage, false, false, 'cat', state)).toEqual(getStageImage(stage));
        expect(getStageImage(stage, true, false, 'cat', state)).toEqual(getStageImage(stage, true));
      }
      expect(getSpeciesHealthPicture('cat', stage, 'sick')).toBeNull();
      expect(getHealthArt(stage, 'sick')).not.toBeNull();
    }
  });

  test('the floor line: a Sick / Critical picture is moved so its bottom meets the normal picture\'s bottom, and never leaves its box', () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of STAGES) {
        const normal = getStageImage(stage, false, false, species).aspectRatio;
        for (const state of STATES) {
          const health = getStageImage(stage, false, false, species, state).aspectRatio;
          for (const [w, h] of [[244, 244], [300, 260], [175, 175], [360, 300]]) {
            const shift = speciesFloorShift(species, stage, health, w, h);
            const normalHeight = Math.min(h, w / normal);
            const healthHeight = Math.min(h, w / health);
            const top = (h - healthHeight) / 2 + shift;
            expect(top).toBeGreaterThanOrEqual(-1e-9); // not cut off at the top
            expect(top + healthHeight).toBeLessThanOrEqual(h + 1e-9); // not cut off at the bottom
            if (Math.abs(shift) < (h - healthHeight) / 2 - 1e-9) expect((h - healthHeight) / 2 + shift + healthHeight).toBeCloseTo((h - normalHeight) / 2 + normalHeight, 6); // the same floor
          }
        }
      }
    }
    expect(speciesFloorShift('shiba', 'Baby', 1, 0, 0)).toBe(0);
  });
});
