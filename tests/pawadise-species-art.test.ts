// Pet Pawadise artwork of the five newer animals: the delivered PNGs (kept unchanged), the WebP pictures made from them (farewell and leaves lossless, postcards lossy q95),
// the table the app reads, the postcard front/back crop regions, and the registries the farewell and the postcard delivery / viewer read. The kitty's own artwork, crop tables
// and farewell layout are pinned as they were.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const FAREWELLS = path.resolve('assets/images/rooms/backgrounds/pawadise/farewells');
const SPECIES: Record<string, [string, string]> = { shiba: ['shiba', 'shiba'], turtle: ['turtle', 'turtle'], panda: ['panda', 'panda'], rat: ['fancy_rat', 'rat'], duck: ['duck', 'duck'] };
const SHEET_SIZE: Record<string, string> = { shiba: '2018x779', turtle: '1774x887', panda: '1774x887', rat: '2018x779', duck: '1774x887' };
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const pieces = JSON.parse(fs.readFileSync(path.join(FAREWELLS, 'pieces.json'), 'utf8'));
const { PAWADISE_SPECIES_ART } = require('@/utils/pawadise-species-art.generated');
const art = require('@/utils/pawadise-art') as typeof import('@/utils/pawadise-art');
const farewell = require('@/utils/pawadise-farewell') as typeof import('@/utils/pawadise-farewell');

// WebP header: lossless ('VP8L') or lossy ('VP8 ', inside a 'VP8X' extended file when it has transparency), with the picture's size.
function webpInfo(file: string) {
  const raw = fs.readFileSync(file);
  expect(raw.toString('ascii', 0, 4)).toBe('RIFF');
  expect(raw.toString('ascii', 8, 12)).toBe('WEBP');
  const first = raw.toString('ascii', 12, 16);
  if (first === 'VP8L') {
    const bits = raw.readUInt32LE(21);
    return { kind: 'lossless', alpha: ((bits >> 28) & 1) === 1, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
  }
  expect(first).toBe('VP8X');
  const width = 1 + raw.readUIntLE(24, 3);
  const height = 1 + raw.readUIntLE(27, 3);
  const alpha = (raw[20] & 0x10) !== 0;
  let kind = 'unknown';
  for (let o = 30; o + 8 <= raw.length; ) {
    const type = raw.toString('ascii', o, o + 4);
    if (type === 'VP8L') kind = 'lossless';
    if (type === 'VP8 ') kind = 'lossy';
    o += 8 + raw.readUInt32LE(o + 4) + (raw.readUInt32LE(o + 4) % 2);
  }
  return { kind, alpha, width, height };
}
const colorType = (file: string) => fs.readFileSync(file)[25] as number;
const pngSize = (file: string) => {
  const raw = fs.readFileSync(file);
  return `${raw.readUInt32BE(16)}x${raw.readUInt32BE(20)}`;
};

describe('the delivered Pawadise PNGs and the WebP pictures made from them', () => {
  test.each(Object.keys(SPECIES))('%s: the original PNGs are all there and unchanged since they were converted; the WebP pictures are the right kind and size', (species) => {
    const [folder, name] = SPECIES[species];
    const dir = path.join(FAREWELLS, folder);
    expect(pieces[species].cards).toHaveLength(15);

    // farewell character and leaves scene: lossless, same size as the PNG
    for (const [kind, key, ct] of [['farewell', 'farewell', 6], ['leaves', 'leaves', 2]] as const) {
      const pngFile = path.join(dir, `${name}_${kind}.png`);
      expect(colorType(pngFile)).toBe(ct); // the character has transparency, the departure scene is a full picture
      expect(sha(fs.readFileSync(pngFile))).toBe(pieces[species][key].pngSha256); // the original is exactly what was converted
      const info = webpInfo(path.join(dir, `${name}_${kind}.webp`));
      expect(info.kind).toBe('lossless');
      expect(`${info.width}x${info.height}`).toBe(pngSize(pngFile));
    }
    expect(webpInfo(path.join(dir, `${name}_farewell.webp`)).alpha).toBe(true);

    // 15 postcards: lossy, with transparency, the same size as the PNG, a lot smaller
    for (let i = 1; i <= 15; i += 1) {
      const pngFile = path.join(dir, `${folder}_postcard`, `${name}_card_${i}.png`);
      expect([species, i, colorType(pngFile)]).toEqual([species, i, 6]); // every postcard PNG has a real alpha channel
      expect(pngSize(pngFile)).toBe(SHEET_SIZE[species]);
      expect([species, i, sha(fs.readFileSync(pngFile))]).toEqual([species, i, pieces[species].cards[i - 1].pngSha256]);
      const webpFile = pngFile.replace(/\.png$/, '.webp');
      const info = webpInfo(webpFile);
      expect([species, i, info.kind, info.alpha, `${info.width}x${info.height}`]).toEqual([species, i, 'lossy', true, SHEET_SIZE[species]]);
      expect(fs.statSync(webpFile).size).toBeLessThan(fs.statSync(pngFile).size * 0.35);
      expect(pieces[species].cards[i - 1].psnrDb).toBeGreaterThanOrEqual(30);
    }
  });

  test('the generated table matches the files: sizes, a different picture for each of the 85, and the character\'s visible bounds sit inside her picture', () => {
    const seen = new Set<unknown>();
    for (const [species, [folder, name]] of Object.entries(SPECIES)) {
      const a = PAWADISE_SPECIES_ART[species];
      const dir = path.join(FAREWELLS, folder);
      expect(`${a.characterWidth}x${a.characterHeight}`).toBe(pngSize(path.join(dir, `${name}_farewell.png`)));
      expect(`${a.leavesWidth}x${a.leavesHeight}`).toBe('1536x1024');
      const [x0, y0, x1, y1] = a.characterVisible;
      expect(x0).toBeGreaterThan(0); // nothing touches the picture's own edge: the whole character is there
      expect(y0).toBeGreaterThan(0);
      expect(x1).toBeLessThan(a.characterWidth - 1);
      expect(y1).toBeLessThan(a.characterHeight - 1);
      seen.add(a.character);
      seen.add(a.leaves);
      expect(a.postcards).toHaveLength(15);
      for (const card of a.postcards) {
        expect(`${card.width}x${card.height}`).toBe(SHEET_SIZE[species]);
        seen.add(card.source);
      }
    }
    expect(seen.size).toBe(85);
  });

  test.each(Object.keys(SPECIES))('%s: all 15 postcards have a wide enough gap between front and back; the first, the last and the narrowest-gap card are scanned pixel by pixel on the ORIGINAL PNG: the boxes hug the two postcards', (species) => {
    const [folder, name] = SPECIES[species];
    const cards = PAWADISE_SPECIES_ART[species].postcards as { front: number[]; back: number[] }[];
    const gap = (i: number) => cards[i - 1].back[0] - cards[i - 1].front[2] - 1;
    // the app pads each side by 5: with 10 empty columns the two crops can never overlap (all 15 checked; every PNG is exactly the one the script measured, its fingerprint is checked for all 75 above)
    for (let i = 1; i <= 15; i += 1) expect([species, i, cards[i - 1].front[2] < cards[i - 1].back[0], gap(i) >= 10]).toEqual([species, i, true, true]);
    let narrowest = 1;
    for (let i = 2; i <= 15; i += 1) if (gap(i) < gap(narrowest)) narrowest = i;
    for (const i of [...new Set([1, 15, narrowest])]) {
      const png = PNG.sync.read(fs.readFileSync(path.join(FAREWELLS, folder, `${folder}_postcard`, `${name}_card_${i}.png`)));
      const { width: W, height: H, data } = png;
      const { front, back } = cards[i - 1];
      const label = `${species} card ${i}`;
      const inside = (x: number, y: number, b: number[]) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
      let visible = 0;
      let outside = 0;
      const edge = { frontTop: 0, frontBottom: 0, frontLeft: 0, frontRight: 0, backTop: 0, backBottom: 0, backLeft: 0, backRight: 0 };
      for (let y = 0; y < H; y += 1) {
        for (let x = 0; x < W; x += 1) {
          if (data[(y * W + x) * 4 + 3] <= 10) continue;
          visible += 1;
          const f = inside(x, y, front);
          const b = inside(x, y, back);
          if (!f && !b) outside += 1;
          if (f) {
            if (y === front[1]) edge.frontTop += 1;
            if (y === front[3]) edge.frontBottom += 1;
            if (x === front[0]) edge.frontLeft += 1;
            if (x === front[2]) edge.frontRight += 1;
          }
          if (b) {
            if (y === back[1]) edge.backTop += 1;
            if (y === back[3]) edge.backBottom += 1;
            if (x === back[0]) edge.backLeft += 1;
            if (x === back[2]) edge.backRight += 1;
          }
        }
      }
      expect([label, outside]).toEqual([label, outside <= 30 ? outside : 'too many visible pixels outside the two boxes']); // at most a few stray specks
      expect([label, visible > 600000]).toEqual([label, true]);
      for (const [side, n] of Object.entries(edge)) expect([label, side, n > 0]).toEqual([label, side, true]); // each box edge touches the art: the boxes are tight, nothing is cut off
    }
  }, 120000);
});

describe('the postcard registry (delivery and the viewer read only this)', () => {
  const KITTY = art.POSTCARD_DESIGNS_BY_SPECIES.cat;

  test('the kitty keeps her 10 designs and their crop tables exactly; each newer animal has 15 of its own', () => {
    expect(Object.keys(art.POSTCARD_DESIGNS_BY_SPECIES).sort()).toEqual(['cat', 'duck', 'panda', 'rat', 'shiba', 'turtle']);
    expect(KITTY).toBe(art.CAT_POSTCARD_DESIGNS);
    expect(KITTY).toHaveLength(10);
    expect(KITTY.map((d) => d.key)).toEqual(Array.from({ length: 10 }, (_, i) => `cat-postcard-${i + 1}`));
    // two of the kitty's crops, from her original table (front [33,42,864,846] with the app's 5 px padding, and the back of the last card)
    expect(KITTY[0]).toMatchObject({ sheetWidth: 1774, sheetHeight: 887, front: { x: 28, y: 37, width: 842, height: 815 } });
    expect(KITTY[9]).toMatchObject({ sheetWidth: 2019, sheetHeight: 779, back: { x: 1101, y: 17, width: 886, height: 746 } });
    for (const species of Object.keys(SPECIES)) expect(art.POSTCARD_DESIGNS_BY_SPECIES[species]).toHaveLength(15);
  });

  test('75 new postcards: unique keys <species>-postcard-1..15, each with its own picture; getPostcardDesign finds every one (and still the kitty\'s), nothing for an unknown key', () => {
    const keys = new Set<string>();
    const sources = new Set<unknown>();
    for (const species of Object.keys(SPECIES)) {
      art.POSTCARD_DESIGNS_BY_SPECIES[species].forEach((d, index) => {
        expect(d.key).toBe(`${species}-postcard-${index + 1}`);
        keys.add(d.key);
        sources.add(d.source);
        expect(art.getPostcardDesign(d.key)).toBe(d);
        // the crop regions lie inside the sheet and do not overlap: the front is never visible on the back and the other way round
        expect(d.front.x).toBeGreaterThanOrEqual(0);
        expect(d.front.y).toBeGreaterThanOrEqual(0);
        expect(d.front.x + d.front.width).toBeLessThanOrEqual(d.sheetWidth);
        expect(d.back.x + d.back.width).toBeLessThanOrEqual(d.sheetWidth);
        expect(d.front.y + d.front.height).toBeLessThanOrEqual(d.sheetHeight);
        expect(d.back.y + d.back.height).toBeLessThanOrEqual(d.sheetHeight);
        expect(d.front.x + d.front.width).toBeLessThanOrEqual(d.back.x);
        // the same cut as the kitty's: the front is the box plus 5 px (clamped to the sheet)
        const card = PAWADISE_SPECIES_ART[species].postcards[index];
        expect(d.front).toEqual({ x: Math.max(0, card.front[0] - 5), y: Math.max(0, card.front[1] - 5), width: Math.min(d.sheetWidth, card.front[2] + 6) - Math.max(0, card.front[0] - 5), height: Math.min(d.sheetHeight, card.front[3] + 6) - Math.max(0, card.front[1] - 5) });
      });
    }
    expect(keys.size).toBe(75);
    expect(sources.size).toBe(75);
    for (const d of KITTY) expect(art.getPostcardDesign(d.key)).toBe(d);
    expect(art.getPostcardDesign('duck-postcard-16')).toBeNull();
    expect(art.getPostcardDesign(null)).toBeNull();
  });

  test('the shared Pawadise pictures are the same files as before', () => {
    expect(String((art.PAWADISE_SCENE as unknown as { testUri?: string }).testUri ?? art.PAWADISE_SCENE)).toMatch(/Pawadise_enterance\.png$/);
    expect(art.PAWADISE_SCENE_ASPECT_RATIO).toBe(1672 / 941);
    expect(art.MAILBOX_ASPECT_RATIO).toBe(1443 / 1090);
    expect(art.ENVELOPE_ASPECT_RATIO).toBe(1536 / 1024);
  });
});

describe('the farewell scenes', () => {
  const uri = (source: unknown) => String((source as { testUri?: string })?.testUri ?? source);

  test('the kitty\'s farewell, layout, timing and focus are exactly as they were', () => {
    const kitty = farewell.getFarewellScenes('cat')!;
    expect(uri(kitty.character)).toMatch(/farewells\/Kitty_farewell\.png$/);
    expect(uri(kitty.leaves)).toMatch(/farewells\/Kitty_leaves\.png$/);
    expect(kitty.characterAspectRatio).toBe(1295 / 1214);
    expect(kitty.characterVisible).toEqual({ left: 19 / 1295, right: 1269 / 1295, top: 18 / 1214, bottom: 1190 / 1214 });
    expect(kitty.leavesAspectRatio).toBe(1536 / 1024);
    expect(kitty.backgroundAspectRatio).toBe(1672 / 941);
    expect(farewell.FAREWELL_CHARACTER_LAYOUT).toEqual({
      tall: { maxWidthFraction: 0.84, maxHeightFraction: 0.5, centerX: 0.5, bottom: 0.03 },
      wide: { maxWidthFraction: 0.4, maxHeightFraction: 0.74, centerX: 0.45, bottom: 0.03 },
    });
    expect(farewell.FAREWELL_DEPARTURE_FOCUS_X).toEqual({ portrait: '46%', wide: '20%' });
    expect(kitty.departureFocusX).toBeUndefined(); // the kitty uses the shared focus
    expect([farewell.FAREWELL_FADE_MS, farewell.FAREWELL_DEPARTURE_HOLD_MS, farewell.FAREWELL_MESSAGE_COUNT, farewell.FAREWELL_POOL_SIZE]).toEqual([1400, 3800, 3, 7]);
  });

  test('only the Panda has its own departure focus (portrait 41%: she stands farther left in her scene); the kitty and the other four animals use the shared one', () => {
    for (const species of ['cat', 'shiba', 'turtle', 'rat', 'duck']) expect([species, farewell.getFarewellScenes(species)!.departureFocusX]).toEqual([species, undefined]);
    expect(farewell.getFarewellScenes('panda')!.departureFocusX).toEqual({ portrait: '41%' }); // wide screens keep the shared 20%
  });

  test('each newer animal has its own farewell: the shared entrance behind her, her own character and departure scene, bounds measured from her PNG; unknown species have none', () => {
    const entrance = farewell.getFarewellScenes('cat')!.background;
    const characters = new Set<unknown>();
    for (const [species, [folder, name]] of Object.entries(SPECIES)) {
      const scenes = farewell.getFarewellScenes(species)!;
      expect(scenes).not.toBeNull();
      expect(scenes.background).toBe(entrance);
      expect(scenes.backgroundAspectRatio).toBe(1672 / 941);
      expect(uri(scenes.character)).toMatch(new RegExp(`farewells/${folder}/${name}_farewell\\.webp$`));
      expect(uri(scenes.leaves)).toMatch(new RegExp(`farewells/${folder}/${name}_leaves\\.webp$`));
      expect(scenes.leavesAspectRatio).toBe(1536 / 1024);
      const a = PAWADISE_SPECIES_ART[species];
      expect(scenes.characterAspectRatio).toBe(a.characterWidth / a.characterHeight);
      const v = scenes.characterVisible;
      expect(v.left).toBeCloseTo(a.characterVisible[0] / a.characterWidth, 12);
      expect(v.right).toBeCloseTo((a.characterVisible[2] + 1) / a.characterWidth, 12);
      expect(v.top).toBeCloseTo(a.characterVisible[1] / a.characterHeight, 12);
      expect(v.bottom).toBeCloseTo((a.characterVisible[3] + 1) / a.characterHeight, 12);
      expect(v.left).toBeGreaterThan(0);
      expect(v.right).toBeLessThan(1);
      expect(v.top).toBeGreaterThan(0);
      expect(v.bottom).toBeLessThan(1);
      characters.add(scenes.character);
    }
    expect(characters.size).toBe(5);
    expect(farewell.getFarewellScenes('dragon')).toBeNull();
    expect(farewell.getFarewellScenes('')).toBeNull();
  });
});
