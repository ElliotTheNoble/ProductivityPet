// The toy artwork: the delivered PNG sheets (kept unchanged), the lossless WebP poses (the pet playing with each toy) and toy sprites (the toys themselves) cut from them, and the table the
// app reads. Each picture holds only its OWN toy's pixels (a neighbour's pixels inside its box are made transparent); the script checks every WebP decodes to the identical pixels.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const TOYS = path.resolve('assets/images/shop/toys');
const FILES: Record<string, { playing: string; toys: string | null; count: number; noPose: number[] }> = {
  cat: { playing: 'kitty_playing.png', toys: null, count: 24, noPose: [] },
  duck: { playing: 'duck/duck_playing.png', toys: 'duck/duck_toys.png', count: 24, noPose: [] },
  rat: { playing: 'fancy_rat/rat_playing.png', toys: 'fancy_rat/rat_toys.png', count: 25, noPose: [] },
  panda: { playing: 'panda/panda_playing.png', toys: 'panda/panda_toys.png', count: 24, noPose: [2, 22, 23, 24] },
  shiba: { playing: 'shiba/shiba_playing.png', toys: 'shiba/shiba_toys.png', count: 30, noPose: [29] },
  turtle: { playing: 'turtle/turtle_playing.png', toys: 'turtle/turtle_toys.png', count: 24, noPose: [] },
};
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const pieces = JSON.parse(fs.readFileSync(path.join(TOYS, 'pieces.json'), 'utf8'));
const { TOY_POSES, TOY_SPRITES } = require('@/utils/toys/toy-art.generated');

type Piece = { width: number; height: number; sheetX: number; sheetY: number; removedPixels: number; webpBytes: number };

// WebP header: lossless ('VP8L') with the picture's size and whether it has transparency.
function losslessInfo(file: string) {
  const raw = fs.readFileSync(file);
  expect(raw.toString('ascii', 0, 4)).toBe('RIFF');
  expect(raw.toString('ascii', 8, 12)).toBe('WEBP');
  expect(raw.toString('ascii', 12, 16)).toBe('VP8L');
  const bits = raw.readUInt32LE(21);
  return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1, alpha: ((bits >> 28) & 1) === 1 };
}

describe('the delivered toy sheets', () => {
  test('all 12 PNG sheets are there and are transparent RGBA; the six playing sheets are 1536 x 1024', () => {
    for (const [species, f] of Object.entries(FILES)) {
      for (const [kind, file] of [['playing', f.playing], ['toys', f.toys]] as const) {
        if (!file) continue;
        const raw = fs.readFileSync(path.join(TOYS, file));
        expect([species, kind, raw[25]]).toEqual([species, kind, 6]);
        if (kind === 'playing') expect([species, raw.readUInt32BE(16), raw.readUInt32BE(20)]).toEqual([species, 1536, 1024]);
      }
    }
    expect(fs.existsSync(path.join(TOYS, 'kitty_toys.png'))).toBe(true); // the kitty's toys sheet, still used by her Shop cards
  });

  test.each(Object.keys(FILES))('%s: the original PNG sheets are exactly what was converted (recorded fingerprints)', (species) => {
    const f = FILES[species];
    expect(sha(fs.readFileSync(path.join(TOYS, f.playing)))).toBe(pieces[species].playingSheetSha256);
    if (f.toys) expect(sha(fs.readFileSync(path.join(TOYS, f.toys)))).toBe(pieces[species].toysSheetSha256);
  });
});

describe('the lossless WebP poses', () => {
  test.each(Object.keys(FILES))('%s: one pose file for each toy that has a pose (and none for a toy without), lossless with transparency, the size the table says', (species) => {
    const f = FILES[species];
    const dir = path.join(TOYS, 'poses', species);
    const slots = Object.keys(pieces[species].poses).map(Number).sort((a, b) => a - b);
    expect(slots).toEqual(Array.from({ length: f.count }, (_, i) => i + 1).filter((n) => !f.noPose.includes(n)));
    expect(fs.readdirSync(dir).sort()).toEqual(slots.map((n) => `${species}_${n}.webp`).sort()); // nothing left over, nothing for a toy with no pose
    for (const slot of slots) {
      const at: Piece = pieces[species].poses[slot];
      const info = losslessInfo(path.join(dir, `${species}_${slot}.webp`));
      expect([species, slot, info.width, info.height, info.alpha]).toEqual([species, slot, at.width, at.height, true]);
      expect([species, slot, TOY_POSES[species][slot].width, TOY_POSES[species][slot].height]).toEqual([species, slot, at.width, at.height]);
      expect([species, slot, fs.statSync(path.join(dir, `${species}_${slot}.webp`)).size]).toEqual([species, slot, at.webpBytes]);
      expect([species, slot, at.removedPixels < 4000]).toEqual([species, slot, true]); // only a few pixels of a neighbouring pose fell inside its box
    }
  });

  test('the kitty\'s, Rat\'s and Turtle\'s poses needed no cleaning at all; the generated table has a different picture for each of the 146 poses', () => {
    for (const species of ['cat', 'rat', 'turtle']) {
      for (const p of Object.values(pieces[species].poses) as Piece[]) expect(p.removedPixels).toBe(0);
    }
    const seen = new Set<unknown>();
    for (const species of Object.keys(FILES)) for (const pose of Object.values(TOY_POSES[species]) as { source: unknown }[]) seen.add(pose.source);
    expect(seen.size).toBe(146);
  });
});

describe('the toy sprites of the five newer animals', () => {
  test.each(['duck', 'rat', 'panda', 'shiba', 'turtle'])('%s: one lossless sprite for EVERY toy slot (the toys with no pose yet included), the size the table says', (species) => {
    const f = FILES[species];
    const dir = path.join(TOYS, 'sprites', species);
    expect(fs.readdirSync(dir).sort()).toEqual(Array.from({ length: f.count }, (_, i) => `${species}_${i + 1}.webp`).sort());
    for (let slot = 1; slot <= f.count; slot += 1) {
      const at: Piece = pieces[species].sprites[slot];
      const info = losslessInfo(path.join(dir, `${species}_${slot}.webp`));
      expect([species, slot, info.width, info.height, info.alpha]).toEqual([species, slot, at.width, at.height, true]);
      expect([species, slot, TOY_SPRITES[species][slot].width, TOY_SPRITES[species][slot].height]).toEqual([species, slot, at.width, at.height]);
      expect([species, slot, at.width > 40 && at.height > 40 && at.width < 400 && at.height < 400]).toEqual([species, slot, true]);
    }
  });

  test('the toys that overlapped a neighbour\'s box (Duck 4 and 10, Panda 11, 12, 17 and 18, Shiba 21 and 27) were cleaned of its pixels; Rat and Turtle needed no cleaning', () => {
    const removed = (species: string, slot: number) => (pieces[species].sprites[slot] as Piece).removedPixels;
    for (const [species, slots] of [['duck', [4, 10]], ['panda', [11, 12, 17, 18]], ['shiba', [21, 27]]] as const) for (const slot of slots) expect([species, slot, removed(species, slot) > 0]).toEqual([species, slot, true]);
    for (const species of ['rat', 'turtle']) for (const p of Object.values(pieces[species].sprites) as Piece[]) expect(p.removedPixels).toBe(0);
  });
});

describe('each pose is where its toy is', () => {
  // The pose of toy N sits in the same place on the playing sheet as toy N does on the toys sheet (same row, and the same place along it): the strongest check that the order of the two
  // sheets agrees. (The Panda's playing sheet has 5 columns for its 6, so its rows differ and it is checked by name in tests/toy-catalog.test.ts and by eye.)
  test.each(['duck', 'rat', 'shiba', 'turtle'])('%s: pose slot N and toy slot N have the same row and almost the same place on their sheets', (species) => {
    for (const [slot, at] of Object.entries(pieces[species].poses) as [string, Piece][]) {
      const toy: Piece = pieces[species].sprites[slot];
      const sheetW = species === 'rat' ? 1536 : 1774;
      const sheetH = species === 'rat' ? 1024 : 887;
      const pose = [(at.sheetX + at.width / 2) / 1536, (at.sheetY + at.height / 2) / 1024];
      const sprite = [(toy.sheetX + toy.width / 2) / sheetW, (toy.sheetY + toy.height / 2) / sheetH];
      expect([species, slot, Math.abs(pose[1] - sprite[1]) < 0.1, Math.abs(pose[0] - sprite[0]) < 0.1]).toEqual([species, slot, true, true]);
    }
  });
});
