#!/usr/bin/env node
// Cuts the ten Sick / Critical sprite sheets (assets/images/pets/health/species/<folder>/sick_*.png and critical_*.png, four poses per sheet, left to right =
// Hatchling, Baby, Young, Adult) into 40 lossless WebP pictures:   assets/images/pets/species/health/<species>/<state>_<stage>.webp
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-health-sheets.js         (writes the pictures, assets/images/pets/species/health/pieces.json and src/utils/pet-species-health.generated.ts)
//
// How an animal is found: not by cutting at a column but by the animal itself. Every visible pixel (alpha > 10) that touches another belongs to the same shape, so
// the four biggest connected shapes ARE the four animals. Each sheet also has loose, intentional decorations (the purple swirl above the head, the motion bars, the
// squiggles): each one is given WHOLE to the animal whose box it is nearest to. Nothing is ever cut through or removed: each piece is the box around one animal and
// its own decorations (plus a 3 px margin of the sheet's own pixels), and the only thing left out is a different animal's pixels that happen to fall inside that
// box. Every pixel is an exact copy of the sheet's, colour and transparency alike.
//
// Checked for every piece before it is written: the WebP decodes to the identical pixels, and at the end all the visible pixels of each sheet are accounted for by
// its four pieces. Loose shapes that sit nearly as close to a second animal are listed, to be checked by eye. The original sheets are never modified; the app does
// not bundle them (only pictures the code require()s are bundled) and .easignore keeps them out of EAS uploads.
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
const SHEETS_ROOT = path.join(ROOT, 'assets', 'images', 'pets', 'health', 'species');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'species', 'health');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pet-species-health.generated.ts');
const FOLDERS = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const STATES = ['sick', 'critical'];
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'];
const CONTENT_ALPHA = 10;
const MARGIN = 3;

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

const boxDistance = (c, other) => Math.hypot(Math.max(c.x0 - other.x1, 0, other.x0 - c.x1), Math.max(c.y0 - other.y1, 0, other.y0 - c.y1));

async function main() {
  const table = {};
  const out = [];
  const ambiguous = [];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [species, folder] of Object.entries(FOLDERS)) {
    table[species] = {};
    for (const state of STATES) {
      const names = fs.readdirSync(path.join(SHEETS_ROOT, folder)).filter((n) => n.toLowerCase().startsWith(`${state}_`) && n.toLowerCase().endsWith('.png'));
      if (names.length !== 1) throw new Error(`${folder}/${state}: expected exactly one sheet, found ${names.length}`);
      const sheet = PNG.sync.read(fs.readFileSync(path.join(SHEETS_ROOT, folder, names[0])));
      const { width: W, height: H, data } = sheet;
      const { label, list } = components(sheet);
      const bySize = [...list].sort((a, b) => b.n - a.n);
      if (bySize.length < 4 || (bySize[4] && bySize[3].n < 1.5 * bySize[4].n)) throw new Error(`${species} ${state}: cannot tell the four animals from the loose decorations`);
      const big = bySize.slice(0, 4).sort((a, b) => a.x0 - b.x0);
      for (let i = 1; i < 4; i += 1) if (big[i].x0 <= big[i - 1].x1) throw new Error(`${species} ${state}: two animals overlap in columns (${i})`);
      const loose = bySize.slice(4);
      const owner = new Map(big.map((c, i) => [c.id, i]));
      for (const s of loose) {
        const d = big.map((c) => boxDistance(s, c));
        const order = d.map((v, i) => [v, i]).sort((a, b) => a[0] - b[0]);
        owner.set(s.id, order[0][1]);
        if (order[0][0] > 0 && order[1][0] < order[0][0] * 1.6 + 12) ambiguous.push(`${species} ${state}: shape of ${s.n} px at x${s.x0}-${s.x1} y${s.y0}-${s.y1} -> pose ${order[0][1] + 1} (${order[0][0].toFixed(0)} px away), next pose ${order[1][1] + 1} is ${order[1][0].toFixed(0)} px`);
      }
      table[species][state] = {};
      let visibleInPieces = 0;
      for (const [index, stage] of STAGES.entries()) {
        const mine = [big[index], ...loose.filter((s) => owner.get(s.id) === index)];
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
              removedOther += 1; // another animal's pixel inside this box: left transparent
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
          throw new Error(`${species} ${state} ${stage}: the WebP does not decode to the same pixels`);
        }
        const dir = path.join(OUT_DIR, species);
        fs.mkdirSync(dir, { recursive: true });
        fs.writeFileSync(path.join(dir, `${state}_${stage.toLowerCase()}.webp`), webp);
        table[species][state][stage] = { width, height, decorations: mine.length - 1, sheetX: x0, sheetY: y0, sheetWidth: W, otherPixelsLeftOut: removedOther, rgbaSha256: sha(pixels), source: names[0] };
        out.push({ species, state, stage, width, height, bytes: webp.length, decorations: mine.length - 1, removedOther });
      }
      let sheetVisible = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > CONTENT_ALPHA) sheetVisible += 1;
      if (sheetVisible !== visibleInPieces) throw new Error(`${species} ${state}: pieces hold ${visibleInPieces} visible pixels, the sheet ${sheetVisible}`);
    }
  }

  const lines = [];
  lines.push('// GENERATED by scripts/split-health-sheets.js from assets/images/pets/health/species (do not edit by hand; run the script again instead).');
  lines.push('// The Sick and Critical pictures of each newer animal at Hatchling, Baby, Young and Adult, with their pixel size.');
  lines.push('export type HealthSpeciesPicture = { source: number; width: number; height: number };');
  lines.push("export type HealthSpeciesId = 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';");
  lines.push("export type HealthSpeciesState = 'sick' | 'critical';");
  lines.push("export type HealthSpeciesStage = 'Hatchling' | 'Baby' | 'Young' | 'Adult';");
  lines.push('');
  lines.push('export const SPECIES_HEALTH_ART: Record<HealthSpeciesId, Record<HealthSpeciesState, Record<HealthSpeciesStage, HealthSpeciesPicture>>> = {');
  for (const species of Object.keys(FOLDERS)) {
    lines.push(`  ${species}: {`);
    for (const state of STATES) {
      lines.push(`    ${state}: {`);
      for (const stage of STAGES) {
        const at = table[species][state][stage];
        lines.push(`      ${stage}: { source: require('@/assets/images/pets/species/health/${species}/${state}_${stage.toLowerCase()}.webp'), width: ${at.width}, height: ${at.height} },`);
      }
      lines.push('    },');
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify(table, null, 1));
  for (const o of out) console.log(`${o.species.padEnd(6)} ${o.state.padEnd(8)} ${o.stage.padEnd(9)} ${String(o.width).padStart(4)} x ${String(o.height).padEnd(4)} ${String(o.bytes).padStart(8)} bytes  decorations ${o.decorations}  (other animals' pixels left out: ${o.removedOther})`);
  console.log(`${out.length} pictures written to ${path.relative(ROOT, OUT_DIR)}`);
  console.log(ambiguous.length ? `Loose shapes to check by eye (${ambiguous.length}):\n  ${ambiguous.join('\n  ')}` : 'No loose shape was ambiguous.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
