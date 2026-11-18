// Bathing pictures of the five newer animals: the delivered sheets (transparent, five frames per phase), the 300 lossless WebP pictures cut from them,
// the table the app reads, the frame counts, and the kitty's own bathing data being exactly as it was.

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');
const { Buffer: NodeBuffer } = require('buffer');

const SHEETS_ROOT = path.resolve('assets/images/pets/bathing/species');
const PIECES_ROOT = path.resolve('assets/images/pets/species/bathing');
const pieceFile = (species: string, phase: string, n: number, stage: string) => path.join(PIECES_ROOT, species, `${phase}_${n}_${stage.toLowerCase()}.webp`);
const FOLDERS: Record<string, string> = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const PHASES = ['soap', 'rinse', 'dry'] as const;
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;
const readPng = (file: string) => PNG.sync.read(fs.readFileSync(file));
const alphaCount = (png: { data: Uint8Array }) => {
  let n = 0;
  for (let i = 3; i < png.data.length; i += 4) if (png.data[i] > 10) n += 1;
  return n;
};

const header = (file: string) => {
  const raw = fs.readFileSync(file);
  return { width: raw.readUInt32BE(16), height: raw.readUInt32BE(20), colorType: raw[25] };
};
// A lossless WebP: "RIFF" size "WEBP", then a "VP8L" chunk whose header holds the width and height (14 bits each, stored minus one). (The test runner has no WebP
// decoder, so the pixels themselves are checked by the generation script, which decodes every picture again and compares it with the sheet, and by the recorded
// fingerprints below.)
const webpHeader = (file: string) => {
  const raw = fs.readFileSync(file);
  const lossless = raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WEBP' && raw.toString('ascii', 12, 16) === 'VP8L' && raw[20] === 0x2f;
  const bits = raw.readUInt32LE(21);
  return { lossless, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, bytes: raw.length };
};
const sha = (data: Uint8Array) => require('crypto').createHash('sha256').update(data).digest('hex');
// (Decoding a 2172 x 724 picture takes a while in the test runner, so every file is checked by its header, and the pixels of a representative set in full:
// the two replaced Turtle sheets and every sheet where two poses touch or are close together.)
const SAMPLE: [string, string, number][] = [
  ['turtle', 'dry', 1], ['turtle', 'dry', 4], ['rat', 'rinse', 1], ['shiba', 'soap', 1], ['turtle', 'rinse', 3], ['panda', 'rinse', 3], ['duck', 'rinse', 2],
];
const sheetCache = new Map<string, { width: number; height: number; data: Uint8Array }>();
function sheetFor(species: string, phase: string, n: number) {
  const folder = FOLDERS[species];
  const name = fs.readdirSync(path.join(SHEETS_ROOT, folder)).find((x: string) => x.toLowerCase().endsWith(`_${phase}_${n}.png`));
  const key = `${folder}/${name}`;
  if (!sheetCache.has(key)) sheetCache.set(key, readPng(path.join(SHEETS_ROOT, folder, name)));
  return { name: name as string, png: sheetCache.get(key)! };
}

describe('the delivered sheets', () => {
  test('all 75 are RGBA PNGs of the same size (Shiba Dry 1 is one pixel narrower)', () => {
    let seen = 0;
    for (const folder of Object.values(FOLDERS)) {
      for (const name of fs.readdirSync(path.join(SHEETS_ROOT, folder))) {
        const h = header(path.join(SHEETS_ROOT, folder, name));
        expect([name, h.colorType]).toEqual([name, 6]); // colour type 6 = with an alpha channel
        expect([name, h.height]).toEqual([name, 724]);
        expect(name === 'Shiba_dry_1.png' ? h.width === 2171 : h.width === 2172).toBe(true);
        seen += 1;
      }
    }
    expect(seen).toBe(75);
  });

  test('the sampled sheets (both replaced Turtle Dry sheets included) are really transparent: empty corners and large see-through areas', () => {
    for (const [species, phase, n] of SAMPLE) {
      const { name, png } = sheetFor(species, phase, n);
      expect([name, png.data[3]]).toEqual([name, 0]);
      expect([name, png.data[(png.width * png.height - 1) * 4 + 3]]).toEqual([name, 0]);
      let transparent = 0;
      for (let i = 3; i < png.data.length; i += 4) if (png.data[i] === 0) transparent += 1;
      expect([name, transparent / (png.width * png.height) > 0.3]).toEqual([name, true]);
    }
  });

  test('every animal has five frames of each phase', () => {
    for (const folder of Object.values(FOLDERS)) {
      const names = fs.readdirSync(path.join(SHEETS_ROOT, folder)).map((n: string) => n.toLowerCase());
      for (const phase of PHASES) {
        for (let n = 1; n <= 5; n += 1) expect([folder, phase, n, names.some((x: string) => x.endsWith(`_${phase}_${n}.png`))]).toEqual([folder, phase, n, true]);
      }
    }
  });
});

describe('the 300 pictures', () => {
  const table = JSON.parse(fs.readFileSync(path.join(PIECES_ROOT, 'pieces.json'), 'utf8'));

  test('all 300 exist as lossless WebP of the size the table says, left to right on their sheet without overlapping, and none is left over as a PNG', () => {
    let pieces = 0;
    for (const species of Object.keys(FOLDERS)) {
      expect(fs.readdirSync(path.join(PIECES_ROOT, species)).filter((n: string) => n.endsWith('.png'))).toEqual([]);
      for (const phase of PHASES) {
        for (let n = 1; n <= 5; n += 1) {
          const meta = table[species][phase][n];
          let lastRight = -1;
          for (const stage of STAGES) {
            const h = webpHeader(pieceFile(species, phase, n, stage));
            const at = meta[stage];
            expect([species, phase, n, stage, h.lossless, h.width, h.height]).toEqual([species, phase, n, stage, true, at.width, at.height]);
            expect(at.sheetX).toBeGreaterThan(lastRight);
            lastRight = at.sheetX + at.width - 1;
            pieces += 1;
          }
          expect(lastRight).toBeLessThan(meta.Hatchling.sheetWidth);
        }
      }
    }
    expect(pieces).toBe(300);
  });

  test('the recorded pixel fingerprint of each sampled piece equals the fingerprint of that exact region of the ORIGINAL sheet, and the four pieces hold ALL the visible pixels of the sheet', () => {
    for (const [species, phase, n] of SAMPLE) {
      const meta = table[species][phase][n];
      const sheet = sheetFor(species, phase, n).png;
      let visibleInPieces = 0;
      for (const stage of STAGES) {
        const at = meta[stage];
        const region = new Uint8Array(at.width * at.height * 4);
        for (let y = 0; y < at.height; y += 1) {
          sheet.data.subarray(((at.sheetY + y) * sheet.width + at.sheetX) * 4, ((at.sheetY + y) * sheet.width + at.sheetX + at.width) * 4).forEach((v: number, i: number) => {
            region[y * at.width * 4 + i] = v;
          });
        }
        expect([species, phase, n, stage, at.rgbaSha256]).toEqual([species, phase, n, stage, sha(region)]);
        visibleInPieces += alphaCount({ data: region });
      }
      expect([species, phase, n, visibleInPieces]).toEqual([species, phase, n, alphaCount(sheet)]);
    }
  });

  test('the generated table matches the files, and every frame fits inside its stage reference size (so one scale fits all frames)', () => {
    const { SPECIES_BATHING_ART, SPECIES_BATHING_REFERENCE } = require('@/utils/pet-species-bathing.generated');
    for (const species of Object.keys(FOLDERS)) {
      for (const stage of STAGES) {
        const ref = SPECIES_BATHING_REFERENCE[species][stage];
        let widest = 0;
        let tallest = 0;
        for (const phase of PHASES) {
          expect(Object.keys(SPECIES_BATHING_ART[species][phase])).toEqual(['1', '2', '3', '4', '5']);
          for (let n = 1; n <= 5; n += 1) {
            const picture = SPECIES_BATHING_ART[species][phase][n][stage];
            const png = webpHeader(pieceFile(species, phase, n, stage));
            expect([picture.width, picture.height]).toEqual([png.width, png.height]);
            widest = Math.max(widest, picture.width);
            tallest = Math.max(tallest, picture.height);
          }
        }
        expect([species, stage, ref.width, ref.height]).toEqual([species, stage, widest, tallest]);
      }
    }
  });
});

describe('frames and counts', () => {
  const { bathingStepCounts, getSpeciesBathingFrame, hasSpeciesBathingArt } = require('@/utils/pet-species-bathing') as typeof import('@/utils/pet-species-bathing');
  const { BATHING_STEP_COUNTS, getBathingStepArt } = require('@/utils/bathing-stage-art') as typeof import('@/utils/bathing-stage-art');

  test('the kitty keeps its 4 / 5 / 5 pictures; the newer animals have 5 / 5 / 5; only the newer animals have this art', () => {
    expect(bathingStepCounts('cat')).toEqual({ soap: 4, rinse: 5, dry: 5 });
    expect(BATHING_STEP_COUNTS).toEqual({ soap: 4, rinse: 5, dry: 5 });
    for (const id of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      expect(bathingStepCounts(id)).toEqual({ soap: 5, rinse: 5, dry: 5 });
      expect(hasSpeciesBathingArt(id)).toBe(true);
    }
    expect(hasSpeciesBathingArt('cat')).toBe(false);
  });

  test('each step and number gives that animal its own picture for the stage (15 different ones), every frame of a stage shares one reference size', () => {
    const generated = require('@/utils/pet-species-bathing.generated');
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of STAGES) {
        const seen = new Set<unknown>();
        for (const phase of PHASES) {
          for (let n = 1; n <= 5; n += 1) {
            const frame = getSpeciesBathingFrame(species, phase, n, stage);
            expect(frame.source).toBe(generated.SPECIES_BATHING_ART[species][phase][n][stage].source);
            expect(String((frame.source as { testUri?: string }).testUri ?? frame.source)).toMatch(/.webp$/);
            expect([frame.referenceWidth, frame.referenceHeight]).toEqual([generated.SPECIES_BATHING_REFERENCE[species][stage].width, generated.SPECIES_BATHING_REFERENCE[species][stage].height]);
            seen.add(frame.source);
          }
        }
        expect(seen.size).toBe(15);
      }
    }
    // a number past 5 never goes off the end
    expect(getSpeciesBathingFrame('duck', 'soap', 9, 'Baby').source).toBe(getSpeciesBathingFrame('duck', 'soap', 5, 'Baby').source);
  });

  test("the kitty's bathing data is exactly as it was (first crops, through the Hatchling / Baby swap)", () => {
    expect(getBathingStepArt('soap', 1, 'Baby')).toMatchObject({ sheetWidth: 2172, sheetHeight: 724, cropX: 18, cropY: 201, cropWidth: 393, cropHeight: 404 });
    expect(getBathingStepArt('soap', 1, 'Hatchling')).toMatchObject({ cropX: 520, cropY: 275, cropWidth: 511, cropHeight: 341 });
    expect(getBathingStepArt('soap', 2, 'Adult')).toMatchObject({ cropX: 1698, cropY: 128, cropWidth: 465, cropHeight: 532 });
  });
});
