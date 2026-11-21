#!/usr/bin/env node
// Cuts the Stats "Reflect" icon sheet (assets/images/stats/stats_reflect.png, 1774 x 887: the Mood Journey notebook on the left, the Year in Review calendar on the right) into
// two kinds of lossless WebP pictures:
//   assets/images/stats/reflect/full/mood-journey.webp, year-review.webp   the full-size crops (regeneration sources: the app does NOT load them, .easignore keeps them out of uploads)
//   assets/images/stats/reflect/mood-journey.webp, year-review.webp       the DISPLAY pictures the app loads: the same icons scaled down (Lanczos) to DISPLAY_HEIGHT pixels tall
// The icons are shown 32 to 64 px tall (up to about 100 px when a large desktop window magnifies the page), so 256 px is at least 2.5x the largest size they are ever drawn at:
// sharp on a 3x phone screen and on a magnified desktop, at a fraction of the full-size file.
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-reflect-icons.js         (writes the pictures, assets/images/stats/reflect/pieces.json and src/utils/stats-reflect-art.generated.ts)
//
// Each picture is the icon's own visible pixels: the sheet's alpha channel is read, the opaque pixels are grown a little (so an icon's sparkles and halo stay with it) and joined
// into connected shapes, and the bounding box of each shape's own opaque pixels is the crop. The sheet must hold exactly two shapes (left = Mood Journey, right = Year in
// Review) or the script stops. Every picture is checked before it is written: the WebP decodes to the identical pixels as the crop. The original sheet is never modified; the
// app does not bundle it (only pictures the code require()s are bundled) and .easignore keeps it out of EAS uploads.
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
const SHEET = path.join(ROOT, 'assets', 'images', 'stats', 'stats_reflect.png');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'stats', 'reflect');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'stats-reflect-art.generated.ts');
const ALPHA = 24;
const GROW = 8;
const MIN_AREA = 20000;
const NAMES = ['mood-journey', 'year-review'];
const DISPLAY_HEIGHT = 256;
const FULL_DIR = path.join(OUT_DIR, 'full');

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function findShapes(png) {
  const { width: W, height: H, data } = png;
  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i += 1) solid[i] = data[i * 4 + 3] > ALPHA ? 1 : 0;
  const grown = new Uint8Array(W * H);
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (!solid[y * W + x]) continue;
      for (let dy = -GROW; dy <= GROW; dy += 1) {
        const yy = y + dy;
        if (yy < 0 || yy >= H) continue;
        for (let dx = -GROW; dx <= GROW; dx += 1) {
          const xx = x + dx;
          if (xx >= 0 && xx < W) grown[yy * W + xx] = 1;
        }
      }
    }
  }
  const label = new Int32Array(W * H);
  const shapes = [];
  let count = 0;
  for (let start = 0; start < W * H; start += 1) {
    if (!grown[start] || label[start]) continue;
    count += 1;
    label[start] = count;
    const stack = [start];
    let minX = W;
    let minY = H;
    let maxX = 0;
    let maxY = 0;
    let area = 0;
    while (stack.length) {
      const p = stack.pop();
      const x = p % W;
      const y = (p / W) | 0;
      if (solid[p]) {
        area += 1;
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (grown[q] && !label[q]) {
          label[q] = count;
          stack.push(q);
        }
      }
    }
    if (area >= MIN_AREA) shapes.push({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1, area });
  }
  return shapes.sort((a, b) => a.left - b.left);
}

async function main() {
  const sheetBytes = fs.readFileSync(SHEET);
  const png = PNG.sync.read(sheetBytes);
  const shapes = findShapes(png);
  if (shapes.length !== NAMES.length) throw new Error(`expected ${NAMES.length} icons on the sheet, found ${shapes.length}`);
  fs.mkdirSync(OUT_DIR, { recursive: true });
  const table = {};
  for (let i = 0; i < NAMES.length; i += 1) {
    const name = NAMES[i];
    const box = shapes[i];
    const rgba = Buffer.alloc(box.width * box.height * 4);
    for (let y = 0; y < box.height; y += 1) {
      const from = ((box.top + y) * png.width + box.left) * 4;
      png.data.copy(rgba, y * box.width * 4, from, from + box.width * 4);
    }
    const webp = await sharp(rgba, { raw: { width: box.width, height: box.height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
    const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (decoded.info.width !== box.width || decoded.info.height !== box.height || !decoded.data.equals(rgba)) throw new Error(`${name}: the full-size WebP does not decode to the same pixels`);
    fs.mkdirSync(FULL_DIR, { recursive: true });
    fs.writeFileSync(path.join(FULL_DIR, `${name}.webp`), webp);
    // the display picture: the same icon scaled down (alpha is premultiplied while scaling, so the soft edge stays clean)
    const displayWidth = Math.round((box.width * DISPLAY_HEIGHT) / box.height);
    const scaled = await sharp(rgba, { raw: { width: box.width, height: box.height, channels: 4 } }).resize({ width: displayWidth, height: DISPLAY_HEIGHT, kernel: 'lanczos3', fit: 'fill' }).ensureAlpha().raw().toBuffer();
    const displayWebp = await sharp(scaled, { raw: { width: displayWidth, height: DISPLAY_HEIGHT, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
    const decodedDisplay = await sharp(displayWebp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    if (decodedDisplay.info.width !== displayWidth || decodedDisplay.info.height !== DISPLAY_HEIGHT || !decodedDisplay.data.equals(scaled)) throw new Error(`${name}: the display WebP does not decode to the same pixels`);
    fs.writeFileSync(path.join(OUT_DIR, `${name}.webp`), displayWebp);
    table[name] = { ...box, rgbaSha256: sha(rgba), fullWebpBytes: webp.length, displayWidth, displayHeight: DISPLAY_HEIGHT, displayRgbaSha256: sha(scaled), displayWebpBytes: displayWebp.length };
    console.log(`${name}: full ${box.width}x${box.height} at (${box.left}, ${box.top}) -> ${(webp.length / 1024).toFixed(0)} KB; display ${displayWidth}x${DISPLAY_HEIGHT} -> ${(displayWebp.length / 1024).toFixed(0)} KB`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify({ sheet: 'assets/images/stats/stats_reflect.png', sheetSha256: sha(sheetBytes), sheetWidth: png.width, sheetHeight: png.height, pieces: table }, null, 1));
  const lines = [
    '// GENERATED by scripts/split-reflect-icons.js from assets/images/stats/stats_reflect.png (do not edit by hand; run the script again instead).',
    '// The two Stats "Reflect" pictures the app loads: the display WebP of each icon (256 px tall, lossless) and its pixel size. The full-size crops in reflect/full/ are regeneration sources only.',
    'export type ReflectPicture = { source: number; width: number; height: number };',
    '',
    'export const REFLECT_ART: { mood: ReflectPicture; review: ReflectPicture } = {',
    `  mood: { source: require('@/assets/images/stats/reflect/mood-journey.webp'), width: ${table['mood-journey'].displayWidth}, height: ${table['mood-journey'].displayHeight} },`,
    `  review: { source: require('@/assets/images/stats/reflect/year-review.webp'), width: ${table['year-review'].displayWidth}, height: ${table['year-review'].displayHeight} },`,
    '};',
    '',
  ];
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
