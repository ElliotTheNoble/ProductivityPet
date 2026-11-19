#!/usr/bin/env node
// Converts the species Pet Pawadise artwork (assets/images/rooms/backgrounds/pawadise/farewells/<folder>/) into WebP NEXT TO the original PNGs, and writes the table the
// app reads (src/utils/pawadise-species-art.generated.ts):
//
//   <name>_farewell.png      -> <name>_farewell.webp   LOSSLESS   (the character waving goodbye)
//   <name>_leaves.png        -> <name>_leaves.webp     LOSSLESS   (the departure scene)
//   <folder>_postcard/<name>_card_<1..15>.png -> .webp  LOSSY q95  (two postcards, front and back, in one picture)
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/convert-pawadise-art.js
//
// Measured from the ORIGINAL PNGs (never from the WebP) and recorded in the table:
//   - the character's visible bounds (every pixel with alpha above 10), so the farewell can centre and place her by what can really be seen;
//   - on each postcard sheet, the bounding boxes of the FRONT (left) and BACK (right) postcards: the two big separate shapes, with a clear gap between them.
//     (The kitty's postcard table was measured the same way; the app adds its own 5 px of padding, which stays inside the gap.)
//
// Checked for every picture before it is written: lossless pictures decode to the identical pixels; lossy postcards keep their size and their transparency
// exactly (alpha unchanged) and stay within a PSNR floor; each postcard has exactly two big shapes whose gap is wide enough for the padding.
// The original PNGs are never modified; .easignore keeps exactly those source PNGs out of EAS uploads (the WebP pictures and the kitty's artwork are bundled).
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
const FAREWELLS = path.join(ROOT, 'assets', 'images', 'rooms', 'backgrounds', 'pawadise', 'farewells');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pawadise-species-art.generated.ts');
// species id (as saved on a pet) -> [folder, file name prefix]
const SPECIES = { shiba: ['shiba', 'shiba'], turtle: ['turtle', 'turtle'], panda: ['panda', 'panda'], rat: ['fancy_rat', 'rat'], duck: ['duck', 'duck'] };
const CARDS = 15;
const VISIBLE_ALPHA = 10;
const PAD = 5; // the app's own padding around a postcard crop (see pawadise-art.ts)
const LOSSY_QUALITY = 95;
const PSNR_FLOOR = 30;
const BIG_SHAPE_PIXELS = 50000;

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

// Bounding box of all visible pixels.
function visibleBounds(png) {
  const { width: W, height: H, data } = png;
  let x0 = W;
  let y0 = H;
  let x1 = -1;
  let y1 = -1;
  for (let y = 0; y < H; y += 1) {
    for (let x = 0; x < W; x += 1) {
      if (data[(y * W + x) * 4 + 3] > VISIBLE_ALPHA) {
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  return [x0, y0, x1, y1];
}

// The separate visible shapes (8-connected), biggest first.
function shapes(png) {
  const { width: W, height: H, data } = png;
  const label = new Int32Array(W * H);
  const stack = new Int32Array(W * H);
  const out = [];
  for (let start = 0; start < W * H; start += 1) {
    if (label[start] || data[start * 4 + 3] <= VISIBLE_ALPHA) continue;
    const id = out.length + 1;
    let top = 0;
    stack[top++] = start;
    label[start] = id;
    let n = 0;
    let x0 = W;
    let y0 = H;
    let x1 = -1;
    let y1 = -1;
    while (top) {
      const c = stack[--top];
      n += 1;
      const x = c % W;
      const y = (c / W) | 0;
      if (x < x0) x0 = x;
      if (x > x1) x1 = x;
      if (y < y0) y0 = y;
      if (y > y1) y1 = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const k = ny * W + nx;
          if (!label[k] && data[k * 4 + 3] > VISIBLE_ALPHA) {
            label[k] = id;
            stack[top++] = k;
          }
        }
      }
    }
    out.push({ n, box: [x0, y0, x1, y1] });
  }
  return out.sort((a, b) => b.n - a.n);
}

async function decode(buffer) {
  return sharp(buffer).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
}

async function lossless(pngFile, webpFile) {
  const raw = fs.readFileSync(pngFile);
  const png = PNG.sync.read(raw);
  const pixels = Buffer.from(png.data.buffer, png.data.byteOffset, png.data.length);
  const webp = await sharp(pixels, { raw: { width: png.width, height: png.height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
  const back = await decode(webp);
  if (back.info.width !== png.width || back.info.height !== png.height || Buffer.compare(back.data, pixels) !== 0) {
    throw new Error(`${path.relative(ROOT, pngFile)}: the lossless WebP does not decode to the same pixels`);
  }
  fs.writeFileSync(webpFile, webp);
  return { png, pngBytes: raw.length, webpBytes: webp.length, pngSha256: sha(raw) };
}

async function lossy(pngFile, webpFile) {
  const raw = fs.readFileSync(pngFile);
  const png = PNG.sync.read(raw);
  const pixels = Buffer.from(png.data.buffer, png.data.byteOffset, png.data.length);
  const webp = await sharp(pixels, { raw: { width: png.width, height: png.height, channels: 4 } }).webp({ quality: LOSSY_QUALITY, effort: 6, alphaQuality: 100 }).toBuffer();
  const back = await decode(webp);
  if (back.info.width !== png.width || back.info.height !== png.height) throw new Error(`${path.relative(ROOT, pngFile)}: the WebP has another size`);
  // transparency must be unchanged; colour must stay close (PSNR over the practically opaque pixels: alpha 250 or more. Some exports have a card body of alpha 250-254
  // instead of 255, so "fully opaque" would find nothing there)
  let alphaMax = 0;
  let se = 0;
  let n = 0;
  for (let i = 0; i < png.width * png.height; i += 1) {
    const a = png.data[i * 4 + 3];
    const d = Math.abs(a - back.data[i * 4 + 3]);
    if (d > alphaMax) alphaMax = d;
    if (a >= 250) {
      for (let c = 0; c < 3; c += 1) {
        const e = png.data[i * 4 + c] - back.data[i * 4 + c];
        se += e * e;
      }
      n += 3;
    }
  }
  if (n === 0) throw new Error(`${path.relative(ROOT, pngFile)}: no opaque pixels to measure the quality on`);
  const psnr = 10 * Math.log10((255 * 255) / (se / n));
  if (!Number.isFinite(psnr)) throw new Error(`${path.relative(ROOT, pngFile)}: the quality could not be measured`);
  if (alphaMax > 1) throw new Error(`${path.relative(ROOT, pngFile)}: the WebP changed the transparency (max ${alphaMax})`);
  if (psnr < PSNR_FLOOR) throw new Error(`${path.relative(ROOT, pngFile)}: PSNR ${psnr.toFixed(1)} dB is under ${PSNR_FLOOR}`);
  fs.writeFileSync(webpFile, webp);
  return { png, pngBytes: raw.length, webpBytes: webp.length, pngSha256: sha(raw), psnr: +psnr.toFixed(1) };
}

// Runs `jobs` (functions returning promises) with at most `limit` at a time, keeping their order in the result.
async function pool(jobs, limit) {
  const results = new Array(jobs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: limit }, async () => {
      while (next < jobs.length) {
        const i = next;
        next += 1;
        results[i] = await jobs[i]();
      }
    })
  );
  return results;
}

async function main() {
  const table = {};
  const pieces = {};
  let totalPng = 0;
  let totalWebp = 0;
  for (const [species, [folder, name]] of Object.entries(SPECIES)) {
    const dir = path.join(FAREWELLS, folder);
    const farewell = await lossless(path.join(dir, `${name}_farewell.png`), path.join(dir, `${name}_farewell.webp`));
    const leaves = await lossless(path.join(dir, `${name}_leaves.png`), path.join(dir, `${name}_leaves.webp`));
    const bounds = visibleBounds(farewell.png);
    if (bounds[0] === 0 || bounds[1] === 0 || bounds[2] === farewell.png.width - 1 || bounds[3] === farewell.png.height - 1) {
      throw new Error(`${species}: the farewell character touches the edge of its picture`);
    }
    const jobs = [];
    for (let i = 1; i <= CARDS; i += 1) {
      jobs.push(async () => {
        const file = path.join(dir, `${folder}_postcard`, `${name}_card_${i}.png`);
        const done = await lossy(file, file.replace(/\.png$/, '.webp'));
        const found = shapes(done.png).filter((s) => s.n >= BIG_SHAPE_PIXELS);
        if (found.length !== 2) throw new Error(`${species} card ${i}: found ${found.length} big shapes, expected 2 (front and back)`);
        const [front, back] = found.sort((a, b) => a.box[0] - b.box[0]);
        // the app pads each crop by PAD on its inner side: with a gap of at least 2 * PAD empty columns the two crops can never overlap (and never show the other postcard)
        if (back.box[0] - front.box[2] - 1 < 2 * PAD) throw new Error(`${species} card ${i}: the gap between front and back is too narrow`);
        return { i, width: done.png.width, height: done.png.height, front: front.box, back: back.box, pngBytes: done.pngBytes, webpBytes: done.webpBytes, pngSha256: done.pngSha256, psnr: done.psnr };
      });
    }
    const cards = await pool(jobs, 3);
    console.log(`${species}: minimum gap between front and back ${Math.min(...cards.map((c) => c.back[0] - c.front[2] - 1))} columns`);
    table[species] = {
      folder,
      name,
      character: { width: farewell.png.width, height: farewell.png.height, visible: bounds },
      leaves: { width: leaves.png.width, height: leaves.png.height },
      cards,
    };
    pieces[species] = {
      farewell: { pngSha256: farewell.pngSha256, pngBytes: farewell.pngBytes, webpBytes: farewell.webpBytes, mode: 'lossless' },
      leaves: { pngSha256: leaves.pngSha256, pngBytes: leaves.pngBytes, webpBytes: leaves.webpBytes, mode: 'lossless' },
      cards: cards.map((c) => ({ card: c.i, pngSha256: c.pngSha256, pngBytes: c.pngBytes, webpBytes: c.webpBytes, mode: `lossy q${LOSSY_QUALITY}`, psnrDb: c.psnr })),
    };
    const speciesPng = farewell.pngBytes + leaves.pngBytes + cards.reduce((s, c) => s + c.pngBytes, 0);
    const speciesWebp = farewell.webpBytes + leaves.webpBytes + cards.reduce((s, c) => s + c.webpBytes, 0);
    totalPng += speciesPng;
    totalWebp += speciesWebp;
    console.log(`${species}: farewell ${farewell.png.width}x${farewell.png.height} visible ${bounds.join(',')}, ${CARDS} postcards, png ${(speciesPng / 1048576).toFixed(1)} MB -> webp ${(speciesWebp / 1048576).toFixed(1)} MB`);
  }

  const lines = [];
  lines.push('// GENERATED by scripts/convert-pawadise-art.js from assets/images/rooms/backgrounds/pawadise/farewells (do not edit by hand; run the script again instead).');
  lines.push("// The Pet Pawadise artwork of each newer animal: its farewell character (with her visible bounds), its departure scene, and its 15 postcards. Each postcard picture holds");
  lines.push('// two postcards side by side (FRONT on the left, BACK on the right); front and back are the pixel bounding boxes [x0, y0, x1, y1] (inclusive) of those two shapes.');
  lines.push('export type PawadiseBox = [number, number, number, number];');
  lines.push('export type PawadisePostcardArt = { source: number; width: number; height: number; front: PawadiseBox; back: PawadiseBox };');
  lines.push('export type PawadiseSpeciesArt = {');
  lines.push('  character: number;');
  lines.push('  characterWidth: number;');
  lines.push('  characterHeight: number;');
  lines.push('  characterVisible: PawadiseBox;');
  lines.push('  leaves: number;');
  lines.push('  leavesWidth: number;');
  lines.push('  leavesHeight: number;');
  lines.push('  postcards: PawadisePostcardArt[];');
  lines.push('};');
  lines.push("export type PawadiseArtSpeciesId = 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';");
  lines.push('');
  lines.push('export const PAWADISE_SPECIES_ART: Record<PawadiseArtSpeciesId, PawadiseSpeciesArt> = {');
  for (const species of Object.keys(SPECIES)) {
    const t = table[species];
    const base = `@/assets/images/rooms/backgrounds/pawadise/farewells/${t.folder}`;
    lines.push(`  ${species}: {`);
    lines.push(`    character: require('${base}/${t.name}_farewell.webp'),`);
    lines.push(`    characterWidth: ${t.character.width},`);
    lines.push(`    characterHeight: ${t.character.height},`);
    lines.push(`    characterVisible: [${t.character.visible.join(', ')}],`);
    lines.push(`    leaves: require('${base}/${t.name}_leaves.webp'),`);
    lines.push(`    leavesWidth: ${t.leaves.width},`);
    lines.push(`    leavesHeight: ${t.leaves.height},`);
    lines.push('    postcards: [');
    for (const c of t.cards) {
      lines.push(`      { source: require('${base}/${t.folder}_postcard/${t.name}_card_${c.i}.webp'), width: ${c.width}, height: ${c.height}, front: [${c.front.join(', ')}], back: [${c.back.join(', ')}] },`);
    }
    lines.push('    ],');
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  fs.writeFileSync(path.join(FAREWELLS, 'pieces.json'), JSON.stringify(pieces, null, 1));
  console.log(`done: png ${(totalPng / 1048576).toFixed(1)} MB -> webp ${(totalWebp / 1048576).toFixed(1)} MB`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
