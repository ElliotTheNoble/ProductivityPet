#!/usr/bin/env node
// Cuts the five "dirty" sprite sheets (assets/images/pets/dirty/species/<folder>/*.png, four poses per sheet, left to right = Hatchling, Baby, Young, Adult)
// into 20 lossless WebP pictures:   assets/images/pets/species/dirty/<species>/<stage>.webp
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-dirty-sheets.js          (writes the pictures, assets/images/pets/species/dirty/pieces.json and src/utils/pet-species-dirty.generated.ts)
//
// How a pose is found: not by cutting at a column (two sheets have poses whose columns overlap) but by the pose itself. Every visible pixel (alpha > 10) that
// touches another belongs to the same pose, so the four big connected shapes ARE the four poses; a handful of stray one-to-three pixel specks are given to the pose
// whose box they sit in. Nothing is ever cut through: each piece is the box around one pose (plus a 3 px margin of the sheet's own pixels), and the only thing
// removed is a different pose's pixels that happen to fall inside that box. Every pixel is an exact copy of the sheet's, colour and transparency alike.
//
// Checked for every piece before it is written: the pixels equal the sheet's (except those of another pose), the WebP decodes to the identical pixels, and at
// the end all the visible pixels of each sheet are accounted for by its four pieces. The original sheets are never modified; the app does not bundle them (only
// pictures the code require()s are bundled) and .easignore keeps them out of EAS uploads.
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
const SHEETS_ROOT = path.join(ROOT, 'assets', 'images', 'pets', 'dirty', 'species');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'species', 'dirty');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pet-species-dirty.generated.ts');
const FOLDERS = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'];
const CONTENT_ALPHA = 10;
const MARGIN = 3;
const MIN_POSE_PIXELS = 10000;

function sha(buffer) {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}

function components(png) {
  const { width: W, height: H, data } = png;
  const label = new Int32Array(W * H).fill(-1);
  const list = [];
  for (let start = 0; start < W * H; start += 1) {
    if (label[start] >= 0 || data[start * 4 + 3] <= CONTENT_ALPHA) continue;
    const comp = { id: list.length, n: 0, x0: W, x1: 0, y0: H, y1: 0 };
    const stack = [start];
    label[start] = comp.id;
    while (stack.length) {
      const i = stack.pop();
      const x = i % W;
      const y = (i / W) | 0;
      comp.n += 1;
      if (x < comp.x0) comp.x0 = x;
      if (x > comp.x1) comp.x1 = x;
      if (y < comp.y0) comp.y0 = y;
      if (y > comp.y1) comp.y1 = y;
      for (let dy = -1; dy <= 1; dy += 1) {
        for (let dx = -1; dx <= 1; dx += 1) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
          const j = ny * W + nx;
          if (label[j] < 0 && data[j * 4 + 3] > CONTENT_ALPHA) {
            label[j] = comp.id;
            stack.push(j);
          }
        }
      }
    }
    list.push(comp);
  }
  return { label, list };
}

async function main() {
  const table = {};
  const out = [];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [species, folder] of Object.entries(FOLDERS)) {
    const names = fs.readdirSync(path.join(SHEETS_ROOT, folder)).filter((n) => n.toLowerCase().endsWith('.png'));
    if (names.length !== 1) throw new Error(`${folder}: expected exactly one sheet, found ${names.length}`);
    const sheetFile = path.join(SHEETS_ROOT, folder, names[0]);
    const sheet = PNG.sync.read(fs.readFileSync(sheetFile));
    const { width: W, height: H, data } = sheet;
    const { label, list } = components(sheet);
    const big = list.filter((c) => c.n >= MIN_POSE_PIXELS).sort((a, b) => a.x0 - b.x0);
    if (big.length !== 4) throw new Error(`${species}: found ${big.length} poses, expected 4`);
    const specks = list.filter((c) => c.n < MIN_POSE_PIXELS);
    if (specks.some((c) => c.n > 50)) throw new Error(`${species}: a loose shape bigger than a speck (${Math.max(...specks.map((c) => c.n))} px)`);
    // each speck goes to the pose whose box holds it (or the nearest box)
    const owner = new Map(big.map((c, i) => [c.id, i]));
    for (const s of specks) {
      const cx = (s.x0 + s.x1) / 2;
      const cy = (s.y0 + s.y1) / 2;
      let best = 0;
      let bestDistance = Infinity;
      big.forEach((c, i) => {
        const dx = Math.max(c.x0 - cx, 0, cx - c.x1);
        const dy = Math.max(c.y0 - cy, 0, cy - c.y1);
        const d = Math.hypot(dx, dy);
        if (d < bestDistance) {
          bestDistance = d;
          best = i;
        }
      });
      owner.set(s.id, best);
    }
    table[species] = {};
    let visibleInPieces = 0;
    for (const [index, stage] of STAGES.entries()) {
      const mine = [big[index], ...specks.filter((s) => owner.get(s.id) === index)];
      const x0 = Math.max(0, Math.min(...mine.map((c) => c.x0)) - MARGIN);
      const x1 = Math.min(W - 1, Math.max(...mine.map((c) => c.x1)) + MARGIN);
      const y0 = Math.max(0, Math.min(...mine.map((c) => c.y0)) - MARGIN);
      const y1 = Math.min(H - 1, Math.max(...mine.map((c) => c.y1)) + MARGIN);
      const width = x1 - x0 + 1;
      const height = y1 - y0 + 1;
      const pixels = Buffer.alloc(width * height * 4);
      let visible = 0;
      let removedOther = 0;
      for (let y = 0; y < height; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const from = (y0 + y) * W + (x0 + x);
          const l = label[from];
          if (l >= 0 && owner.get(l) !== index) {
            removedOther += 1; // another pose's pixel inside this box: left transparent
            continue;
          }
          const to = (y * width + x) * 4;
          pixels[to] = data[from * 4];
          pixels[to + 1] = data[from * 4 + 1];
          pixels[to + 2] = data[from * 4 + 2];
          pixels[to + 3] = data[from * 4 + 3];
          if (data[from * 4 + 3] > CONTENT_ALPHA) visible += 1;
        }
      }
      visibleInPieces += visible;
      const webp = await sharp(pixels, { raw: { width, height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
      const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (decoded.info.width !== width || decoded.info.height !== height || Buffer.compare(decoded.data, pixels) !== 0) {
        throw new Error(`${species} ${stage}: the WebP does not decode to the same pixels`);
      }
      const dir = path.join(OUT_DIR, species);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${stage.toLowerCase()}.webp`), webp);
      table[species][stage] = { width, height, sheetX: x0, sheetY: y0, sheetWidth: W, otherPosePixelsLeftOut: removedOther, rgbaSha256: sha(pixels), source: names[0] };
      out.push({ species, stage, width, height, bytes: webp.length, removedOther });
    }
    const sheetVisible = [...data.subarray(0)].reduce((n, v, i) => (i % 4 === 3 && v > CONTENT_ALPHA ? n + 1 : n), 0);
    if (sheetVisible !== visibleInPieces) throw new Error(`${species}: pieces hold ${visibleInPieces} visible pixels, the sheet ${sheetVisible}`);
  }

  const lines = [];
  lines.push('// GENERATED by scripts/split-dirty-sheets.js from assets/images/pets/dirty/species (do not edit by hand; run the script again instead).');
  lines.push('// The Dirty picture of each newer animal at Hatchling, Baby, Young and Adult, with its pixel size.');
  lines.push('export type DirtySpeciesPicture = { source: number; width: number; height: number };');
  lines.push("export type DirtySpeciesId = 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';");
  lines.push("export type DirtyStageId = 'Hatchling' | 'Baby' | 'Young' | 'Adult';");
  lines.push('');
  lines.push('export const SPECIES_DIRTY_ART: Record<DirtySpeciesId, Record<DirtyStageId, DirtySpeciesPicture>> = {');
  for (const species of Object.keys(FOLDERS)) {
    lines.push(`  ${species}: {`);
    for (const stage of STAGES) {
      const at = table[species][stage];
      lines.push(`    ${stage}: { source: require('@/assets/images/pets/species/dirty/${species}/${stage.toLowerCase()}.webp'), width: ${at.width}, height: ${at.height} },`);
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify(table, null, 1));
  for (const o of out) console.log(`${o.species.padEnd(6)} ${o.stage.padEnd(9)} ${String(o.width).padStart(4)} x ${String(o.height).padEnd(4)} ${String(o.bytes).padStart(8)} bytes  (other poses' pixels left out: ${o.removedOther})`);
  console.log(`${out.length} pictures written to ${path.relative(ROOT, OUT_DIR)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
