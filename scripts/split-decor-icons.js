#!/usr/bin/env node
// Cuts the four faint background decorations of the Stats screen out of the decor sheet (assets/images/stats/decor_asset.png, 1774 x 887: paws, hearts, stars and sparkles in
// five colours) into four lossless WebP pictures, so the app does not have to load the whole 1 MB sheet for them:
//   assets/images/stats/decor/pink-paw.webp, yellow-star.webp, pink-heart.webp, purple-paw.webp
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-decor-icons.js           (writes the pictures, assets/images/stats/decor/pieces.json and src/utils/stats-decor-art.generated.ts)
//
// Each picture is an exact copy of the sheet's own pixels inside a box measured from the sheet's alpha channel (the bounding box of one decoration's opaque pixels). Before anything is
// written the script checks that the box really isolates ONE decoration: the opaque pixels inside it touch all four of its sides, and a margin of MARGIN pixels around it is empty
// (no neighbouring decoration is cut in half). Then the WebP is decoded and compared with the cropped pixels. Nothing is scaled, recoloured or changed. The original sheet is never
// modified; the app does not bundle it (only pictures the code require()s are bundled) and .easignore keeps it out of EAS uploads.
const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

let sharp;
try {
  sharp = require('sharp');
} catch {
  console.error('This script needs the sharp package to write WebP: run  npm install --no-save sharp  once, then run it again.');
  process.exit(2);
}

const ROOT = path.resolve(__dirname, '..');
const SHEET = path.join(ROOT, 'assets', 'images', 'stats', 'decor_asset.png');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'stats', 'decor');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'stats-decor-art.generated.ts');
const ALPHA = 24;
const MARGIN = 6;
// name -> [key used in the code, left, top, width, height], measured from the sheet's alpha channel
const PIECES = {
  'pink-paw': ['pinkPaw', 93, 338, 147, 139],
  'yellow-star': ['yellowStar', 1353, 249, 180, 170],
  'pink-heart': ['pinkHeart', 96, 689, 143, 124],
  'purple-paw': ['purplePaw', 1137, 342, 148, 141],
};

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

async function main() {
  const sheetBytes = fs.readFileSync(SHEET);
  const png = PNG.sync.read(sheetBytes);
  const { width: W, height: H, data } = png;
  const opaque = (x, y) => x >= 0 && y >= 0 && x < W && y < H && data[(y * W + x) * 4 + 3] > ALPHA;
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const table = {};
  for (const [name, [key, left, top, width, height]] of Object.entries(PIECES)) {
    // the opaque pixels inside the box touch all four sides ...
    let minX = W;
    let maxX = -1;
    let minY = H;
    let maxY = -1;
    for (let y = top; y < top + height; y += 1) {
      for (let x = left; x < left + width; x += 1) {
        if (!opaque(x, y)) continue;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
    if (minX !== left || maxX !== left + width - 1 || minY !== top || maxY !== top + height - 1) throw new Error(`${name}: the box is not the decoration's own bounding box`);
    // ... and nothing opaque lies in the margin around it (no neighbour is cut in half)
    for (let y = top - MARGIN; y < top + height + MARGIN; y += 1) {
      for (let x = left - MARGIN; x < left + width + MARGIN; x += 1) {
        const inside = x >= left && x < left + width && y >= top && y < top + height;
        if (!inside && opaque(x, y)) throw new Error(`${name}: another decoration touches the box at (${x}, ${y})`);
      }
    }
    const rgba = Buffer.alloc(width * height * 4);
    for (let y = 0; y < height; y += 1) {
      const from = ((top + y) * W + left) * 4;
      data.copy(rgba, y * width * 4, from, from + width * 4);
    }
    const webp = await sharp(rgba, { raw: { width, height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
    const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (decoded.info.width !== width || decoded.info.height !== height || !decoded.data.equals(rgba)) throw new Error(`${name}: the WebP does not decode to the same pixels`);
    fs.writeFileSync(path.join(OUT_DIR, `${name}.webp`), webp);
    table[name] = { key, left, top, width, height, rgbaSha256: sha(rgba), webpBytes: webp.length };
    console.log(`${name}: ${width}x${height} at (${left}, ${top}) -> webp ${(webp.length / 1024).toFixed(1)} KB`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify({ sheet: 'assets/images/stats/decor_asset.png', sheetSha256: sha(sheetBytes), sheetWidth: W, sheetHeight: H, pieces: table }, null, 1));
  const lines = [
    '// GENERATED by scripts/split-decor-icons.js from assets/images/stats/decor_asset.png (do not edit by hand; run the script again instead).',
    '// The four faint background decorations of the Stats screen: the lossless WebP of each (an exact copy of its pixels on the sheet) and its pixel size.',
    'export type DecorPicture = { source: number; width: number; height: number };',
    "export type DecorId = 'pinkPaw' | 'yellowStar' | 'pinkHeart' | 'purplePaw';",
    '',
    'export const DECOR_ART: Record<DecorId, DecorPicture> = {',
    ...Object.entries(table).map(([name, at]) => `  ${at.key}: { source: require('@/assets/images/stats/decor/${name}.webp'), width: ${at.width}, height: ${at.height} },`),
    '};',
    '',
  ];
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
