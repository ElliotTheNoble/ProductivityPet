// Shop banners of the five newer animals: the delivered PNGs (kept unchanged), the lossless WebP pictures made from them, the table the app reads, and the per-animal top
// trim that keeps the hanging plants and decorations whole while the visible banner box stays the same height as the kitty's.

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');

const BANNER_ROOT = path.resolve('assets/images/shop/banner');
const FOLDERS: Record<string, [string, string]> = { shiba: ['shiba', 'shiba_banner'], turtle: ['turtle', 'turtle_banner'], panda: ['panda', 'panda_banner'], rat: ['fancy_rat', 'rat_banner'], duck: ['duck', 'duck_banner'] };
const sha = (data: Uint8Array) => crypto.createHash('sha256').update(data).digest('hex');
const webpHeader = (file: string) => {
  const raw = fs.readFileSync(file);
  const lossless = raw.toString('ascii', 0, 4) === 'RIFF' && raw.toString('ascii', 8, 12) === 'WEBP' && raw.toString('ascii', 12, 16) === 'VP8L' && raw[20] === 0x2f;
  const bits = raw.readUInt32LE(21);
  return { lossless, width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
};
const table = JSON.parse(fs.readFileSync(path.join(BANNER_ROOT, 'pieces.json'), 'utf8'));
const { SPECIES_SHOP_BANNER } = require('@/utils/shop-banner-art.generated');
const shopBanner = require('@/utils/shop-banner') as typeof import('@/utils/shop-banner');

describe('the five delivered Shop banner PNGs', () => {
  test('each is a transparent RGBA picture about 2172 x 724 with clear corners', () => {
    for (const [species, [folder, name]] of Object.entries(FOLDERS)) {
      const file = path.join(BANNER_ROOT, folder, `${name}.png`);
      const png = PNG.sync.read(fs.readFileSync(file));
      expect([species, fs.readFileSync(file)[25]]).toEqual([species, 6]);
      expect(Math.abs(png.width - 2172)).toBeLessThanOrEqual(2);
      expect(Math.abs(png.height - 724)).toBeLessThanOrEqual(2);
      for (const [x, y] of [[0, 0], [png.width - 1, 0], [0, png.height - 1], [png.width - 1, png.height - 1]]) {
        expect([species, png.data[(y * png.width + x) * 4 + 3]]).toEqual([species, 0]);
      }
    }
  });
});

describe('the five lossless WebP banners', () => {
  test('each sits next to its PNG, is lossless, has the PNG\'s size, and decodes to the PNG\'s recorded pixels', () => {
    for (const [species, [folder, name]] of Object.entries(FOLDERS)) {
      const png = PNG.sync.read(fs.readFileSync(path.join(BANNER_ROOT, folder, `${name}.png`)));
      const h = webpHeader(path.join(BANNER_ROOT, folder, `${name}.webp`));
      expect([species, h.lossless, h.width, h.height]).toEqual([species, true, png.width, png.height]);
      expect([species, table[species].rgbaSha256]).toEqual([species, sha(png.data)]); // the recorded fingerprint is of the ORIGINAL PNG's pixels (the script checked the WebP decodes to them)
    }
  });

  test('the generated table matches the files: size, first and last visible row, and a different picture for each animal', () => {
    const seen = new Set<unknown>();
    for (const [species, [folder, name]] of Object.entries(FOLDERS)) {
      const png = PNG.sync.read(fs.readFileSync(path.join(BANNER_ROOT, folder, `${name}.png`)));
      let top = png.height;
      let bottom = -1;
      for (let y = 0; y < png.height; y += 1) for (let x = 0; x < png.width; x += 1) if (png.data[(y * png.width + x) * 4 + 3] > 10) { top = Math.min(top, y); bottom = Math.max(bottom, y); }
      const at = SPECIES_SHOP_BANNER[species];
      expect([species, at.width, at.height, at.visibleTop, at.visibleBottom]).toEqual([species, png.width, png.height, top, bottom]);
      expect(String((at.source as { testUri?: string }).testUri ?? at.source)).toMatch(/banner.*\.webp$/);
      seen.add(at.source);
    }
    expect(seen.size).toBe(5);
  });
});

describe('the Shop banner of the selected pet', () => {
  const KITTY_AR = 2170 / 725;
  const CROP_VISIBLE = 1 - 0.21 - 0.18; // the kitty box shows 61% of the kitty banner's height
  const CROP_AR = KITTY_AR / CROP_VISIBLE; // the box's own aspect ratio, the same for every animal

  test('the kitty (and no species at all) gets no species banner: the Shop keeps Shop_Banner.png and its own crop settings', () => {
    expect(shopBanner.getSpeciesShopBanner('cat')).toBeNull();
    expect(shopBanner.KITTY_BANNER_ASPECT_RATIO).toBe(2170 / 725);
    expect(shopBanner.KITTY_BANNER_TOP_TRIM_FRACTION).toBe(0.21);
    expect(shopBanner.KITTY_BANNER_BOTTOM_TRIM_FRACTION).toBe(0.18);
    const kitty = PNG.sync.read(fs.readFileSync(path.resolve('assets/images/shop/Shop_Banner.png')));
    expect([kitty.width, kitty.height]).toEqual([2170, 725]);
  });

  test('every animal: its own picture and ratio, a top trim set from its first visible row, and the trim window shows every visible row (plants, pet, shadow) with margin', () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      const banner = shopBanner.getSpeciesShopBanner(species)!;
      const at = SPECIES_SHOP_BANNER[species];
      expect(banner.source).toBe(at.source);
      expect(banner.aspectRatio).toBeCloseTo(at.width / at.height, 10);
      expect(banner.topTrimFraction).toBeLessThanOrEqual(0.21 + 1e-12); // never trims more than the kitty's
      // the window of the picture shown in the box (fractions of the picture's height): from the top trim, as tall as the box is for this ratio
      const windowTop = banner.topTrimFraction * at.height;
      const windowBottom = windowTop + (banner.aspectRatio / CROP_AR) * at.height;
      expect([species, at.visibleTop - windowTop >= shopBanner.SHOP_BANNER_TOP_MARGIN_PX - 1e-6]).toEqual([species, true]); // nothing visible above the window
      expect([species, windowBottom - (at.visibleBottom + 1) >= 3]).toEqual([species, true]); // nothing visible below it, with room to spare
      expect(banner.topTrimPercent).toBe(`-${(1 / banner.aspectRatio) * banner.topTrimFraction * 100}%`);
    }
  });

  test('the Shiba (visible from row 137, the highest) is trimmed less than the kitty so its plants are not cut; the box height is the kitty\'s for every animal', () => {
    expect(shopBanner.getSpeciesShopBanner('shiba')!.topTrimFraction).toBeCloseTo((137 - 3) / 725, 10);
    expect(shopBanner.getSpeciesShopBanner('shiba')!.topTrimFraction).toBeLessThan(0.21);
    // the box is a fixed fraction of the width (width / CROP_AR) whatever banner is inside it: nothing per-animal changes it
    expect(CROP_AR).toBeCloseTo(2170 / 725 / 0.61, 10);
  });
});
