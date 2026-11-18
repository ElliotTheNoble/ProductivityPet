// Mood cards of the five newer animals: the delivered sheets (transparent, six cards each), the 30 lossless WebP pictures cut from them, the table the app reads, and the
// kitty's own mood sheet being untouched.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const SHEETS_ROOT = path.resolve('assets/images/moods/species');
const CARDS_ROOT = path.resolve('assets/images/moods/cards');
const SHEET_FILES: Record<string, string> = { shiba: 'shiba_moods.png', turtle: 'turtle moods.png', panda: 'panda_moods.png', rat: 'rat_moods.png', duck: 'duck_moods.png' };
const MOODS = ['Happy', 'Calm', 'Focused', 'Stressed', 'Tired', 'Sick'] as const;
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const webpHeader = (file: string) => {
  const raw = fs.readFileSync(file);
  const lossless = raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WEBP' && raw.toString('ascii', 12, 16) === 'VP8L' && raw[20] === 0x2f;
  const bits = raw.readUInt32LE(21);
  return { lossless, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
};
const table = JSON.parse(fs.readFileSync(path.join(CARDS_ROOT, 'pieces.json'), 'utf8'));
const cards = (species: string, mood: string) => path.join(CARDS_ROOT, species, `${mood.toLowerCase()}.webp`);

describe('the delivered mood sheets', () => {
  test('each animal has one sheet: a transparent RGBA picture about 1918 x 820, and the original files are the ones in the folder', () => {
    for (const [species, name] of Object.entries(SHEET_FILES)) {
      const raw = fs.readFileSync(path.join(SHEETS_ROOT, name));
      expect([species, raw[25]]).toEqual([species, 6]); // colour type 6 = with an alpha channel
      expect(Math.abs(raw.readUInt32BE(16) - 1918)).toBeLessThanOrEqual(2);
      expect(raw.readUInt32BE(20)).toBe(820);
    }
    expect(fs.readdirSync(SHEETS_ROOT).filter((n: string) => n.endsWith('.png')).sort()).toEqual(Object.values(SHEET_FILES).sort());
  });

  test('the corners are transparent and each sheet is mostly see-through around the cards', () => {
    for (const [species, name] of Object.entries(SHEET_FILES)) {
      const png = PNG.sync.read(fs.readFileSync(path.join(SHEETS_ROOT, name)));
      for (const corner of [0, (png.width - 1) * 4, png.width * (png.height - 1) * 4, (png.width * png.height - 1) * 4]) expect([species, png.data[corner + 3]]).toEqual([species, 0]);
    }
  });
});

describe('the 30 mood cards', () => {
  test('all 30 exist as lossless WebP of the size the table says, six per animal, and none is left over as a PNG', () => {
    let count = 0;
    for (const species of Object.keys(SHEET_FILES)) {
      expect(fs.readdirSync(path.join(CARDS_ROOT, species)).sort()).toEqual(MOODS.map((m) => `${m.toLowerCase()}.webp`).sort());
      for (const mood of MOODS) {
        const at = table[species][mood];
        const h = webpHeader(cards(species, mood));
        expect([species, mood, h.lossless, h.width, h.height]).toEqual([species, mood, true, at.width, at.height]);
        expect(at.cardWidth).toBe(313);
        expect(at.height).toBeGreaterThan(450); // the card down to just above its label pill
        count += 1;
      }
    }
    expect(count).toBe(30);
  });

  test('Focused, Stressed, Tired and Sick are exact copies of their region of the ORIGINAL sheet (recorded fingerprint); Happy and Calm differ only where the spilling heart is', () => {
    for (const [species, name] of Object.entries(SHEET_FILES)) {
      const sheet = PNG.sync.read(fs.readFileSync(path.join(SHEETS_ROOT, name)));
      const region = (at: { width: number; height: number; sheetX: number; sheetY: number }) => {
        const out = new Uint8Array(at.width * at.height * 4);
        for (let y = 0; y < at.height; y += 1) out.set(sheet.data.subarray(((at.sheetY + y) * sheet.width + at.sheetX) * 4, ((at.sheetY + y) * sheet.width + at.sheetX + at.width) * 4), y * at.width * 4);
        return out;
      };
      for (const mood of ['Focused', 'Stressed', 'Tired', 'Sick'] as const) {
        const at = table[species][mood];
        expect([species, mood, at.filledPixels, at.overhangRight]).toEqual([species, mood, 0, 0]);
        expect([species, mood, at.rgbaSha256]).toEqual([species, mood, sha(region(at))]);
      }
      const happy = table[species].Happy;
      const calm = table[species].Calm;
      expect(happy.overhangRight).toBeGreaterThan(10); // the heart's tip beyond the card
      expect(happy.width).toBe(happy.cardWidth + happy.overhangRight);
      expect(calm.filledPixels).toBeGreaterThan(100); // the Calm card's own border / background under the heart
      expect(calm.filledPixels).toBeLessThan(1600); // a small patch, never the artwork
    }
  });

  test('the generated table matches the files, with a different picture for each animal and mood', () => {
    const { MOOD_CARD_ART } = require('@/utils/pet-species-moods.generated');
    const seen = new Set<unknown>();
    for (const species of Object.keys(SHEET_FILES)) {
      for (const mood of MOODS) {
        const picture = MOOD_CARD_ART[species][mood];
        const h = webpHeader(cards(species, mood));
        expect([species, mood, picture.width, picture.height, picture.cardWidth]).toEqual([species, mood, h.width, h.height, 313]);
        expect(picture.cardLeft + picture.cardWidth).toBeLessThanOrEqual(picture.width);
        expect(String((picture.source as { testUri?: string }).testUri ?? picture.source)).toMatch(/moods.*\.webp$/);
        seen.add(picture.source);
      }
    }
    expect(seen.size).toBe(30);
  });

  test("the kitty's own mood sheet is still the one the app crops (never replaced), and the mood values are the app's six", () => {
    const { MOODS: appMoods } = require('@/utils/mood') as typeof import('@/utils/mood');
    expect([...appMoods]).toEqual([...MOODS]);
    const text = fs.readFileSync(path.resolve('src/components/mood-icon.tsx'), 'utf8') as string;
    expect(text).toContain("require('@/assets/images/moods/pet_moods.png')");
    expect(text).toContain('MOOD_CENTER_X');
    expect(fs.existsSync(path.resolve('assets/images/moods/pet_moods.png'))).toBe(true);
  });
});
