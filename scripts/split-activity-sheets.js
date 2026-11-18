#!/usr/bin/env node
// Cuts the 20 room-activity sprite sheets (assets/images/pets/Activities/<gym|study|cleaning|sleeping>/<folder>/<one sheet>.png, four poses per sheet, left to right =
// Hatchling, Baby, Young, Adult) into 80 lossless WebP pictures:   assets/images/pets/species/activities/<species>/<activity>_<stage>.webp
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-activity-sheets.js       (writes the pictures, assets/images/pets/species/activities/pieces.json and src/utils/pet-species-activities.generated.ts)
//
// Each sheet's four poses (with their props, sparkles and motion marks) are separated by completely empty columns, so every pose is cut at its own empty gaps: nothing is
// ever cut through. The picture is the pose's visible columns and rows plus a 3 px margin of the sheet's own pixels, an exact copy (colour and transparency).
//
// Checked for every picture before it is written: the WebP decodes to the identical pixels, and at the end all the visible pixels of each sheet are accounted for by its
// four pictures. The original sheets are never modified; the app does not bundle them (only pictures the code require()s are bundled) and .easignore keeps them out of EAS uploads.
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
const SHEETS_ROOT = path.join(ROOT, 'assets', 'images', 'pets', 'Activities');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'species', 'activities');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pet-species-activities.generated.ts');
const FOLDERS = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const ACTIVITIES = ['gym', 'study', 'sleeping', 'cleaning'];
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'];
const CONTENT_ALPHA = 10;
const MARGIN = 3;

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

async function main() {
  const table = {};
  const out = [];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [species, folder] of Object.entries(FOLDERS)) {
    table[species] = {};
    for (const activity of ACTIVITIES) {
      const dir = path.join(SHEETS_ROOT, activity, folder);
      const names = fs.readdirSync(dir).filter((n) => n.toLowerCase().endsWith('.png'));
      if (names.length !== 1) throw new Error(`${activity}/${folder}: expected exactly one sheet, found ${names.length}`);
      const sheet = PNG.sync.read(fs.readFileSync(path.join(dir, names[0])));
      const { width: W, height: H, data } = sheet;
      const at = (x, y) => (y * W + x) * 4;
      // columns holding any visible pixel, grouped into runs separated by empty columns
      const colHas = new Array(W).fill(false);
      for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (data[at(x, y) + 3] > CONTENT_ALPHA) colHas[x] = true;
      const runs = [];
      let start = -1;
      for (let x = 0; x <= W; x += 1) {
        const on = x < W && colHas[x];
        if (on && start < 0) start = x;
        if (!on && start >= 0) {
          runs.push([start, x - 1]);
          start = -1;
        }
      }
      if (runs.length !== 4) throw new Error(`${species} ${activity}: found ${runs.length} poses, expected 4`);
      if (runs[0][0] === 0 || runs[3][1] === W - 1) throw new Error(`${species} ${activity}: a pose touches the edge of the sheet`);
      table[species][activity] = {};
      let visibleInPieces = 0;
      for (const [index, stage] of STAGES.entries()) {
        const [rx0, rx1] = runs[index];
        let y0 = H;
        let y1 = -1;
        for (let y = 0; y < H; y += 1) {
          for (let x = rx0; x <= rx1; x += 1) {
            if (data[at(x, y) + 3] > CONTENT_ALPHA) {
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
          }
        }
        const x0 = Math.max(0, rx0 - MARGIN);
        const x1 = Math.min(W - 1, rx1 + MARGIN);
        y0 = Math.max(0, y0 - MARGIN);
        y1 = Math.min(H - 1, y1 + MARGIN);
        if (index > 0 && x0 <= runs[index - 1][1] + MARGIN && x0 < runs[index - 1][1]) throw new Error(`${species} ${activity} ${stage}: pieces overlap`);
        const width = x1 - x0 + 1;
        const height = y1 - y0 + 1;
        const pixels = Buffer.alloc(width * height * 4);
        let visible = 0;
        for (let y = 0; y < height; y += 1) {
          for (let x = 0; x < width; x += 1) {
            const sx = x0 + x;
            const sy = y0 + y;
            // the margin may reach into the next pose's empty gap only (never its pixels): pixels of another run are left transparent
            const inOwnRun = sx >= rx0 && sx <= rx1;
            const from = at(sx, sy);
            const to = (y * width + x) * 4;
            if (!inOwnRun && data[from + 3] > CONTENT_ALPHA) continue;
            pixels[to] = data[from];
            pixels[to + 1] = data[from + 1];
            pixels[to + 2] = data[from + 2];
            pixels[to + 3] = data[from + 3];
            if (data[from + 3] > CONTENT_ALPHA) visible += 1;
          }
        }
        visibleInPieces += visible;
        const webp = await sharp(pixels, { raw: { width, height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
        const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
        if (decoded.info.width !== width || decoded.info.height !== height || Buffer.compare(decoded.data, pixels) !== 0) {
          throw new Error(`${species} ${activity} ${stage}: the WebP does not decode to the same pixels`);
        }
        const speciesDir = path.join(OUT_DIR, species);
        fs.mkdirSync(speciesDir, { recursive: true });
        fs.writeFileSync(path.join(speciesDir, `${activity}_${stage.toLowerCase()}.webp`), webp);
        table[species][activity][stage] = { width, height, sheetX: x0, sheetY: y0, sheetWidth: W, rgbaSha256: sha(pixels), source: `${activity}/${folder}/${names[0]}` };
        out.push({ species, activity, stage, width, height, bytes: webp.length });
      }
      let sheetVisible = 0;
      for (let i = 3; i < data.length; i += 4) if (data[i] > CONTENT_ALPHA) sheetVisible += 1;
      if (sheetVisible !== visibleInPieces) throw new Error(`${species} ${activity}: pieces hold ${visibleInPieces} visible pixels, the sheet ${sheetVisible}`);
    }
  }

  const lines = [];
  lines.push('// GENERATED by scripts/split-activity-sheets.js from assets/images/pets/Activities (do not edit by hand; run the script again instead).');
  lines.push('// The room-activity picture of each newer animal at Hatchling, Baby, Young and Adult, with its pixel size: gym (Gym), study (Study Room), sleeping (Bedroom),');
  lines.push('// cleaning (Kitchen).');
  lines.push('export type ActivityPicture = { source: number; width: number; height: number };');
  lines.push("export type ActivitySpeciesId = 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';");
  lines.push("export type ActivityId = 'gym' | 'study' | 'sleeping' | 'cleaning';");
  lines.push("export type ActivityStageId = 'Hatchling' | 'Baby' | 'Young' | 'Adult';");
  lines.push('');
  lines.push('export const SPECIES_ACTIVITY_ART: Record<ActivitySpeciesId, Record<ActivityId, Record<ActivityStageId, ActivityPicture>>> = {');
  for (const species of Object.keys(FOLDERS)) {
    lines.push(`  ${species}: {`);
    for (const activity of ACTIVITIES) {
      lines.push(`    ${activity}: {`);
      for (const stage of STAGES) {
        const at = table[species][activity][stage];
        lines.push(`      ${stage}: { source: require('@/assets/images/pets/species/activities/${species}/${activity}_${stage.toLowerCase()}.webp'), width: ${at.width}, height: ${at.height} },`);
      }
      lines.push('    },');
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify(table, null, 1));
  const total = out.reduce((n, o) => n + o.bytes, 0);
  console.log(`${out.length} pictures written to ${path.relative(ROOT, OUT_DIR)} (${(total / 1048576).toFixed(1)} MB)`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
