// Room-activity pictures of the five newer animals: the delivered sheets (transparent, four poses each, nothing touching the sheet's edge), the 80 lossless WebP pictures cut
// from them, the table the app reads, and the kitty's own room crop tables being exactly as they were.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const SHEETS_ROOT = path.resolve('assets/images/pets/Activities');
const PIECES_ROOT = path.resolve('assets/images/pets/species/activities');
const FOLDERS: Record<string, string> = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const ACTIVITIES = ['gym', 'study', 'sleeping', 'cleaning'] as const;
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const sheetFile = (species: string, activity: string) => {
  const dir = path.join(SHEETS_ROOT, activity, FOLDERS[species]);
  const names = fs.readdirSync(dir).filter((n: string) => n.toLowerCase().endsWith('.png'));
  return { count: names.length, file: path.join(dir, names[0]) };
};
const webpHeader = (file: string) => {
  const raw = fs.readFileSync(file);
  const lossless = raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WEBP' && raw.toString('ascii', 12, 16) === 'VP8L' && raw[20] === 0x2f;
  const bits = raw.readUInt32LE(21);
  return { lossless, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
};
const table = JSON.parse(fs.readFileSync(path.join(PIECES_ROOT, 'pieces.json'), 'utf8'));
const piece = (species: string, activity: string, stage: string) => path.join(PIECES_ROOT, species, `${activity}_${stage.toLowerCase()}.webp`);

describe('the delivered activity sheets', () => {
  test('each animal has one sheet per activity (20 in all): a transparent RGBA picture about 2172 x 724', () => {
    let seen = 0;
    for (const species of Object.keys(FOLDERS)) {
      for (const activity of ACTIVITIES) {
        const { count, file } = sheetFile(species, activity);
        expect([species, activity, count]).toEqual([species, activity, 1]);
        const raw = fs.readFileSync(file);
        expect([species, activity, raw[25]]).toEqual([species, activity, 6]); // colour type 6 = with an alpha channel (the Duck's cleaning sheet no longer has a black background)
        expect(Math.abs(raw.readUInt32BE(16) - 2172)).toBeLessThanOrEqual(2);
        expect(Math.abs(raw.readUInt32BE(20) - 724)).toBeLessThanOrEqual(2);
        seen += 1;
      }
    }
    expect(seen).toBe(20);
  });
});

describe('the 80 activity pictures', () => {
  test('all 80 exist as lossless WebP of the size the table says, left to right on their sheet, and none is left over as a PNG', () => {
    let count = 0;
    for (const species of Object.keys(FOLDERS)) {
      expect(fs.readdirSync(path.join(PIECES_ROOT, species)).sort()).toEqual(ACTIVITIES.flatMap((a) => ['adult', 'baby', 'hatchling', 'young'].map((s) => `${a}_${s}.webp`)).sort());
      for (const activity of ACTIVITIES) {
        let lastRight = -1;
        for (const stage of STAGES) {
          const at = table[species][activity][stage];
          const h = webpHeader(piece(species, activity, stage));
          expect([species, activity, stage, h.lossless, h.width, h.height]).toEqual([species, activity, stage, true, at.width, at.height]);
          expect(at.sheetX).toBeGreaterThan(lastRight); // Hatchling, Baby, Young, Adult from left to right
          lastRight = at.sheetX + at.width - 1;
          count += 1;
        }
      }
    }
    expect(count).toBe(80);
  });

  test('every picture is an exact copy of its region of the ORIGINAL sheet (recorded fingerprint), nothing touches the sheet edge, and the four pictures hold ALL the visible pixels of the sheet', () => {
    for (const species of Object.keys(FOLDERS)) {
      for (const activity of ACTIVITIES) {
        const sheet = PNG.sync.read(fs.readFileSync(sheetFile(species, activity).file));
        const inside = new Uint8Array(sheet.width * sheet.height);
        for (const stage of STAGES) {
          const at = table[species][activity][stage];
          const region = new Uint8Array(at.width * at.height * 4);
          for (let y = 0; y < at.height; y += 1) {
            region.set(sheet.data.subarray(((at.sheetY + y) * sheet.width + at.sheetX) * 4, ((at.sheetY + y) * sheet.width + at.sheetX + at.width) * 4), y * at.width * 4);
            inside.fill(1, (at.sheetY + y) * sheet.width + at.sheetX, (at.sheetY + y) * sheet.width + at.sheetX + at.width);
          }
          expect([species, activity, stage, at.rgbaSha256]).toEqual([species, activity, stage, sha(region)]);
        }
        let visible = 0;
        let held = 0;
        let onEdge = 0;
        for (let i = 0; i < sheet.width * sheet.height; i += 1) {
          if (sheet.data[i * 4 + 3] > 10) {
            visible += 1;
            held += inside[i];
            const x = i % sheet.width;
            if (x === 0 || x === sheet.width - 1) onEdge += 1;
          }
        }
        expect([species, activity, held]).toEqual([species, activity, visible]);
        expect([species, activity, onEdge]).toEqual([species, activity, 0]); // no pose is cut by the sheet's own edge
      }
    }
  });

  test('the generated table matches the files, with a different picture for each animal, activity and stage', () => {
    const { SPECIES_ACTIVITY_ART } = require('@/utils/pet-species-activities.generated');
    const seen = new Set<unknown>();
    for (const species of Object.keys(FOLDERS)) {
      for (const activity of ACTIVITIES) {
        for (const stage of STAGES) {
          const picture = SPECIES_ACTIVITY_ART[species][activity][stage];
          const h = webpHeader(piece(species, activity, stage));
          expect([species, activity, stage, picture.width, picture.height]).toEqual([species, activity, stage, h.width, h.height]);
          expect(String((picture.source as { testUri?: string }).testUri ?? picture.source)).toMatch(/activities.*\.webp$/);
          seen.add(picture.source);
        }
      }
    }
    expect(seen.size).toBe(80);
  });
});

describe('which picture a pet gets in a room', () => {
  const { getSpeciesActivityPicture } = require('@/utils/pet-species') as typeof import('@/utils/pet-species');
  const { SPECIES_ACTIVITY_ART } = require('@/utils/pet-species-activities.generated');
  const ROOMS: Record<string, string> = { 'study-room': 'study', gym: 'gym', bedroom: 'sleeping', kitchen: 'cleaning' };

  test('Study Room, Gym, Bedroom and Kitchen give a newer animal its own study, gym, sleeping and cleaning picture for its stage; the Living Room, Bathroom, an Egg and the kitty get none', () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of STAGES) {
        for (const [room, activity] of Object.entries(ROOMS)) {
          const picture = getSpeciesActivityPicture(species, room, stage);
          expect([species, room, stage, picture && picture.source]).toEqual([species, room, stage, SPECIES_ACTIVITY_ART[species][activity][stage].source]);
        }
        expect(getSpeciesActivityPicture(species, 'bathroom', stage)).toBeNull();
        expect(getSpeciesActivityPicture(species, 'living-room', stage)).toBeNull();
      }
      expect(getSpeciesActivityPicture(species, 'gym', 'Egg')).toBeNull();
    }
    for (const stage of STAGES) expect(getSpeciesActivityPicture('cat', 'gym', stage)).toBeNull();
  });

  test('the Kitchen Baby lift: 30 px, only for a newer animal, only in landscape, only the Baby cleaning picture in the Kitchen', () => {
    const { speciesActivityLiftPx } = require('@/utils/pet-species') as typeof import('@/utils/pet-species');
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const room of ['study-room', 'gym', 'bedroom', 'kitchen', 'bathroom']) {
        for (const stage of ['Egg', ...STAGES] as const) {
          for (const landscape of [true, false]) {
            const want = landscape && room === 'kitchen' && stage === 'Baby' ? 30 : 0;
            expect([species, room, stage, landscape, speciesActivityLiftPx(species, room, stage, landscape)]).toEqual([species, room, stage, landscape, want]);
          }
        }
      }
    }
    for (const stage of STAGES) expect(speciesActivityLiftPx('cat', 'kitchen', stage, true)).toBe(0);
  });

  test("the kitty's own room crops are exactly as they were (first crops of each room, through the Hatchling / Baby swap)", () => {
    const { getRoomPetArt } = require('@/utils/room-pet-art') as typeof import('@/utils/room-pet-art');
    expect(getRoomPetArt('gym', 'Baby')).toMatchObject({ cropX: 16, cropY: 287, cropWidth: 514, cropHeight: 360 });
    expect(getRoomPetArt('study-room', 'Adult')).toMatchObject({ cropX: 1665, cropY: 127, cropWidth: 507, cropHeight: 536 });
    expect(getRoomPetArt('bedroom', 'Young')).toMatchObject({ cropX: 1122, cropY: 210, cropWidth: 491, cropHeight: 408 });
    expect(getRoomPetArt('kitchen', 'Adult')).toMatchObject({ cropX: 1712, cropY: 144, cropWidth: 437, cropHeight: 463 });
  });
});
