// One-time tool: splits each new species' growth sheet (four appearances, left to right) into four separate transparent PNGs.
//
//   node scripts/split-pet-sheets.js
//
// Reads  assets/images/pets/new_pet_stages/<sheet>.png   (never modified, moved or deleted)
// Writes assets/images/pets/species/<species>/<stage>.png (Hatchling, Baby, Young, Adult = left to right) and a generated TypeScript table,
//        src/utils/pet-species-art.generated.ts, with each picture's size.
//
// The pixels are copied exactly as they are (colour AND transparency: hearts, sparkles and soft edges included); nothing is resampled, recoloured or
// scaled. Each piece is only trimmed to its content (the same way the kitty's own stage pictures are trimmed), so nothing but fully empty space is lost.
// The cuts fall in the EMPTY columns nearest the quarter lines of the sheet, so a sparkle or heart that sits close to a neighbour is never clipped.
//
// `pngjs` is already installed (a dependency of the Expo tooling); this script adds no dependency.

const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

const ROOT = path.resolve(__dirname, '..');
const SHEETS_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'new_pet_stages');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'species');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pet-species-art.generated.ts');

const SPECIES = [
  { id: 'shiba', sheet: 'shiba_growth_stages.png' },
  { id: 'turtle', sheet: 'turtle_pet_growth_stages.png' },
  { id: 'panda', sheet: 'panda_growth_stages.png' },
  { id: 'rat', sheet: 'rat_pet_growth_stage.png' },
  { id: 'duck', sheet: 'duck_pet_growth_stages.png' },
];
const STAGES = ['hatchling', 'baby', 'young', 'adult'];
// A pixel counts as picture (not empty space) from this alpha up. Anything fainter than this OUTSIDE a piece's trimmed box is stray noise.
const CONTENT_ALPHA = 10;
const SEARCH_RADIUS = 160;

function readPng(file) {
  return PNG.sync.read(fs.readFileSync(file));
}

function alphaAt(png, x, y) {
  return png.data[(png.width * y + x) * 4 + 3];
}

// Which columns hold any picture at all.
function occupiedColumns(png) {
  const occupied = new Array(png.width).fill(false);
  for (let x = 0; x < png.width; x += 1) {
    for (let y = 0; y < png.height; y += 1) {
      if (alphaAt(png, x, y) > CONTENT_ALPHA) {
        occupied[x] = true;
        break;
      }
    }
  }
  return occupied;
}

// The cut near `boundary`: the middle of the widest run of empty columns within the search radius (nearest to the boundary on a tie).
function findCut(occupied, boundary) {
  let best = null;
  let x = Math.max(1, boundary - SEARCH_RADIUS);
  const end = Math.min(occupied.length - 1, boundary + SEARCH_RADIUS);
  while (x <= end) {
    if (occupied[x]) {
      x += 1;
      continue;
    }
    let runEnd = x;
    while (runEnd + 1 <= end && !occupied[runEnd + 1]) runEnd += 1;
    const width = runEnd - x + 1;
    const middle = Math.round((x + runEnd) / 2);
    if (!best || width > best.width || (width === best.width && Math.abs(middle - boundary) < Math.abs(best.middle - boundary))) best = { width, middle };
    x = runEnd + 1;
  }
  return best;
}

function crop(png, x0, x1) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (alphaAt(png, x, y) > CONTENT_ALPHA) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) throw new Error('an empty piece');
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const out = new PNG({ width, height });
  PNG.bitblt(png, out, minX, minY, width, height, 0, 0); // an exact copy of the pixels
  return { out, box: { x: minX, y: minY, width, height } };
}

function main() {
  const table = {};
  for (const species of SPECIES) {
    const png = readPng(path.join(SHEETS_DIR, species.sheet));
    const occupied = occupiedColumns(png);
    const quarter = png.width / 4;
    const cuts = [1, 2, 3].map((k) => {
      const cut = findCut(occupied, Math.round(quarter * k));
      if (!cut) {
        console.warn(`${species.id}: no empty column near the quarter line ${k}; cutting exactly on it`);
        return Math.round(quarter * k);
      }
      return cut.middle;
    });
    const edges = [0, ...cuts, png.width];
    const dir = path.join(OUT_DIR, species.id);
    fs.mkdirSync(dir, { recursive: true });
    table[species.id] = {};
    STAGES.forEach((stage, index) => {
      const { out, box } = crop(png, edges[index], edges[index + 1]);
      fs.writeFileSync(path.join(dir, `${stage}.png`), PNG.sync.write(out));
      table[species.id][stage] = { width: box.width, height: box.height };
      console.log(`${species.id}/${stage}: ${box.width} x ${box.height}  (sheet columns ${edges[index]}-${edges[index + 1]}, picture at x ${box.x}, y ${box.y})`);
    });
  }

  const lines = [
    '// GENERATED by scripts/split-pet-sheets.js from assets/images/pets/new_pet_stages (do not edit by hand; run the script again instead).',
    '// The four pictures of each new species, left to right on its growth sheet = Hatchling, Baby, Young, Adult, with their pixel sizes.',
    'export type SpeciesStagePicture = { source: number; width: number; height: number };',
    "export type SpeciesStages = Record<'Hatchling' | 'Baby' | 'Young' | 'Adult', SpeciesStagePicture>;",
    '',
    "export const NEW_SPECIES_ART: Record<'shiba' | 'turtle' | 'panda' | 'rat' | 'duck', SpeciesStages> = {",
  ];
  for (const species of SPECIES) {
    lines.push(`  ${species.id}: {`);
    for (const stage of STAGES) {
      const label = stage[0].toUpperCase() + stage.slice(1);
      const { width, height } = table[species.id][stage];
      lines.push(`    ${label}: { source: require('@/assets/images/pets/species/${species.id}/${stage}.png'), width: ${width}, height: ${height} },`);
    }
    lines.push('  },');
  }
  lines.push('};', '');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  console.log(`wrote ${path.relative(ROOT, TABLE_FILE)}`);
}

main();
