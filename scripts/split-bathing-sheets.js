// One-time tool: splits the new animals' bathing sheets (four poses side by side: Hatchling, Baby, Young, Adult) into separate transparent LOSSLESS WebP
// pictures.
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-bathing-sheets.js          (writes the pictures and the table, and checks every one)
//   node scripts/split-bathing-sheets.js --report (only prints the report)
//
// Reads  assets/images/pets/bathing/species/<folder>/<animal>_<soap|rinse|dry>_<1-5>.png   (the source sheets: never modified, moved or deleted, and never
//        included in the app, because the app only bundles pictures the code require()s; they are also kept out of EAS uploads by .easignore)
// Writes assets/images/pets/species/bathing/<species>/<phase>_<n>_<stage>.webp               (300 pictures)
//        src/utils/pet-species-bathing.generated.ts                                           (the table the app reads)
//
// How a sheet is cut: three straight vertical cuts, one near each quarter line. Where the poses are separated by empty columns, the cut goes through
// the middle of the widest empty run (nothing at all is cut). Where two poses TOUCH (a bubble bridges them) there is no empty column, so the cut goes through
// the column with the FEWEST visible pixels near the quarter line, and the report lists how many visible pixels that seam crosses, so it can be looked at.
// Each piece is only trimmed to its own content. Nothing is resampled, recoloured or scaled.
//
// Lossless WebP (with the "exact" option, which also keeps the colour stored under fully transparent pixels): every picture is DECODED again here and
// compared, channel by channel and pixel by pixel, with the sheet region it was cut from. The script stops if a single value differs, so a picture that
// is not an exact copy can never be written. WebP is about 30% smaller than the same picture as a PNG, and expo-image, Android, iOS and the web all read it.
//
// A frame's pictures differ in size (bubbles grow), so the table also gives, per animal and stage, the REFERENCE size: the largest width and height over
// all 15 frames of that stage. The app draws every frame at one scale taken from that reference (see @/components/species-bathing-frame.tsx).

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { PNG } = require('pngjs');

let sharp;
try {
  sharp = require('sharp');
} catch {
  console.error('This script needs the sharp package to write WebP: run  npm install --no-save sharp  once, then run it again.');
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..');
const SRC_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'bathing', 'species');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'pets', 'species', 'bathing');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pet-species-bathing.generated.ts');
const REPORT_ONLY = process.argv.includes('--report');

// species id -> the folder it was delivered in
const SPECIES = { shiba: 'shiba', turtle: 'turtle', panda: 'panda', rat: 'fancy_rat', duck: 'duck' };
const PHASES = ['soap', 'rinse', 'dry'];
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'];
const FRAMES = [1, 2, 3, 4, 5];
const CONTENT_ALPHA = 10;
const SEARCH_RADIUS = 150;
const MIN_CLEAN_GAP = 4; // an empty run narrower than this is treated as a touch, not a gap

function readPng(file) {
  return PNG.sync.read(fs.readFileSync(file));
}

// The delivered file names are not uniform (Shiba_dry_1.png, shiba_soap_3.png, rat_dry_1.png in fancy_rat): match them without caring about case.
function findSheet(folder, phase, n) {
  const dir = path.join(SRC_DIR, folder);
  const match = fs.readdirSync(dir).find((name) => new RegExp(`^[a-z]+_${phase}_${n}\\.png$`, 'i').test(name));
  if (!match) throw new Error(`missing ${folder} ${phase} ${n}`);
  return { file: path.join(dir, match), name: match };
}

function columnCounts(png) {
  const counts = new Array(png.width).fill(0);
  for (let y = 0; y < png.height; y += 1) {
    for (let x = 0; x < png.width; x += 1) {
      if (png.data[(png.width * y + x) * 4 + 3] > CONTENT_ALPHA) counts[x] += 1;
    }
  }
  return counts;
}

// One cut near `boundary`: the middle of the widest empty run (a clean gap), or else the column with the fewest visible pixels (a touch).
function chooseCut(counts, boundary) {
  const lo = Math.max(1, boundary - SEARCH_RADIUS);
  const hi = Math.min(counts.length - 1, boundary + SEARCH_RADIUS);
  let best = null;
  let x = lo;
  while (x <= hi) {
    if (counts[x] !== 0) {
      x += 1;
      continue;
    }
    let end = x;
    while (end + 1 <= hi && counts[end + 1] === 0) end += 1;
    const width = end - x + 1;
    if (width >= MIN_CLEAN_GAP && (!best || width > best.width)) best = { x: Math.round((x + end) / 2), width, seam: 0 };
    x = end + 1;
  }
  if (best) return best;
  let seam = null;
  for (let c = lo; c <= hi; c += 1) {
    const score = counts[c] + Math.abs(c - boundary) * 0.05; // a tiny pull toward the quarter line
    if (!seam || score < seam.score) seam = { x: c, width: 0, seam: counts[c], score };
  }
  return seam;
}

function cropPiece(png, x0, x1) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -1;
  let maxY = -1;
  for (let y = 0; y < png.height; y += 1) {
    for (let x = x0; x < x1; x += 1) {
      if (png.data[(png.width * y + x) * 4 + 3] > CONTENT_ALPHA) {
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
  PNG.bitblt(png, out, minX, minY, width, height, 0, 0);
  return { out, box: { x: minX, y: minY, width, height } };
}

async function main() {
  const table = {};
  const reference = {};
  let webpBytes = 0;
  let pngBytes = 0;
  const report = [];
  for (const [species, folder] of Object.entries(SPECIES)) {
    table[species] = {};
    reference[species] = {};
    for (const phase of PHASES) {
      table[species][phase] = {};
      for (const n of FRAMES) {
        const { file, name } = findSheet(folder, phase, n);
        const png = readPng(file);
        const opaqueAlphaChannel = png.data.some((_, i) => i % 4 === 3 && png.data[i] < 255);
        if (!opaqueAlphaChannel) throw new Error(`${name} has no transparency at all`);
        const counts = columnCounts(png);
        const cuts = [1, 2, 3].map((k) => chooseCut(counts, Math.round((png.width * k) / 4)));
        const edges = [0, ...cuts.map((c) => c.x), png.width];
        for (let i = 1; i < edges.length; i += 1) if (edges[i] <= edges[i - 1]) throw new Error(`${name}: the cuts are not in order`);
        const seams = cuts.filter((c) => c.seam > 0);
        if (seams.length > 0) report.push(`SEAM  ${species} ${phase}_${n} (${name}): ${seams.map((c) => `x=${c.x} crosses ${c.seam} visible pixels`).join('; ')}`);
        const narrow = cuts.filter((c) => c.seam === 0 && c.width < 12);
        if (narrow.length > 0) report.push(`tight ${species} ${phase}_${n} (${name}): gap of ${narrow.map((c) => c.width).join('/')} px (cut in its middle, nothing cut)`);
        table[species][phase][n] = {};
        for (const [index, stage] of STAGES.entries()) {
          const { out, box } = cropPiece(png, edges[index], edges[index + 1]);
          if (!REPORT_ONLY) {
            const dir = path.join(OUT_DIR, species);
            fs.mkdirSync(dir, { recursive: true });
            // the piece must be an exact copy of its place on the sheet, and the WebP must decode back to exactly the piece
            for (let y = 0; y < box.height; y += 1) {
              const a = png.data.subarray(((box.y + y) * png.width + box.x) * 4, ((box.y + y) * png.width + box.x + box.width) * 4);
              const b = out.data.subarray(y * box.width * 4, (y + 1) * box.width * 4);
              if (Buffer.compare(a, b) !== 0) throw new Error(`${species} ${phase}_${n} ${stage}: the piece differs from the sheet at row ${y}`);
            }
            const webp = await sharp(out.data, { raw: { width: box.width, height: box.height, channels: 4 } })
              .webp({ lossless: true, exact: true, effort: 6 })
              .toBuffer();
            const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
            if (decoded.info.width !== box.width || decoded.info.height !== box.height || Buffer.compare(decoded.data, out.data) !== 0) {
              throw new Error(`${species} ${phase}_${n} ${stage}: the WebP does not decode to exactly the same pixels`);
            }
            fs.writeFileSync(path.join(dir, `${phase}_${n}_${stage.toLowerCase()}.webp`), webp);
            webpBytes += webp.length;
            pngBytes += PNG.sync.write(out).length;
          }
          table[species][phase][n][stage] = {
            width: box.width,
            height: box.height,
            sheetX: box.x,
            sheetY: box.y,
            sheetWidth: png.width,
            source: name,
            // the fingerprint of the picture's decoded pixels (RGBA): the WebP was checked to decode to exactly these, and a test checks them against the sheet
            rgbaSha256: crypto.createHash('sha256').update(out.data).digest('hex'),
          };
          const ref = (reference[species][stage] ||= { width: 0, height: 0 });
          ref.width = Math.max(ref.width, box.width);
          ref.height = Math.max(ref.height, box.height);
        }
      }
    }
  }

  console.log(report.length ? report.join('\n') : 'no seams and no tight gaps');
  if (REPORT_ONLY) return;

  const lines = [
    '// GENERATED by scripts/split-bathing-sheets.js from assets/images/pets/bathing/species (do not edit by hand; run the script again instead).',
    "// The bathing pictures of the five newer animals: for each phase (soap, rinse, dry), frame 1-5 and stage, one picture with its pixel size, and the",
    '// REFERENCE size of each animal and stage (the largest picture over all frames), used to draw every frame at one scale.',
    "export type BathingPicture = { source: number; width: number; height: number };",
    "export type BathingSpeciesId = 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';",
    "export type BathingPhaseId = 'soap' | 'rinse' | 'dry';",
    "export type BathingStageId = 'Hatchling' | 'Baby' | 'Young' | 'Adult';",
    '',
    'export const SPECIES_BATHING_ART: Record<BathingSpeciesId, Record<BathingPhaseId, Record<number, Record<BathingStageId, BathingPicture>>>> = {',
  ];
  for (const species of Object.keys(SPECIES)) {
    lines.push(`  ${species}: {`);
    for (const phase of PHASES) {
      lines.push(`    ${phase}: {`);
      for (const n of FRAMES) {
        lines.push(`      ${n}: {`);
        for (const stage of STAGES) {
          const { width, height } = table[species][phase][n][stage];
          lines.push(`        ${stage}: { source: require('@/assets/images/pets/species/bathing/${species}/${phase}_${n}_${stage.toLowerCase()}.webp'), width: ${width}, height: ${height} },`);
        }
        lines.push('      },');
      }
      lines.push('    },');
    }
    lines.push('  },');
  }
  lines.push('};', '', 'export const SPECIES_BATHING_REFERENCE: Record<BathingSpeciesId, Record<BathingStageId, { width: number; height: number }>> = {');
  for (const species of Object.keys(SPECIES)) {
    lines.push(`  ${species}: {`);
    for (const stage of STAGES) lines.push(`    ${stage}: { width: ${reference[species][stage].width}, height: ${reference[species][stage].height} },`);
    lines.push('  },');
  }
  lines.push('};', '');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  // the full per-piece record (where each piece sits on its sheet) for the test that proves every piece is an exact copy
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify(table, null, 1));
  console.log(`wrote 300 lossless WebP pictures (all verified pixel for pixel): ${(webpBytes / 1048576).toFixed(1)} MB, against ${(pngBytes / 1048576).toFixed(1)} MB as PNG`);
  console.log(`wrote pieces.json and ${path.relative(ROOT, TABLE_FILE)}`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
