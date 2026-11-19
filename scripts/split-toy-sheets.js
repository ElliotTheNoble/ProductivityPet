#!/usr/bin/env node
// Cuts the species toy artwork in assets/images/shop/toys/ and writes the table the app reads (src/utils/toys/toy-art.generated.ts):
//
//   <species>_playing.png (a sheet of poses: the pet playing with each toy)  ->  poses/<species>/<species>_<slot>.webp    LOSSLESS, one per toy slot
//   <species>_toys.png    (a sheet of the toys themselves, the five newer animals) ->  sprites/<species>/<species>_<slot>.webp  LOSSLESS, one per toy (the Shop card picture;
//                                                                              the kitty keeps her own crop table on kitty_toys.png)
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-toy-sheets.js
//
// A pose (or toy sprite) is every visible shape (alpha above 10) that belongs to one toy: the big shape (the pet with the toy) plus its small marks (sparkles, hearts), cut with a 4 px
// (sprites: 3 px) margin. Shapes are found as connected visible pixels, grouped into the sheet's rows and read left to right, top to bottom: that order is the toy order of the species'
// toys sheet. Neighbouring toys' bounding boxes can overlap (a splash, a handle), so only the pixels of the toy's OWN shapes are copied: any other visible pixel inside the box is made
// transparent (the count is recorded in pieces.json).
//
// A few toys have no pose yet (the Panda sheet has 20 poses for 24 toys, and the Shiba Doll's pose does not show the doll): NO_POSE below lists those toy slots, and they get no pose
// picture (their toy sprite is still made, so they can be added later without touching the order).
//
// Checked for every picture before it is written: the WebP decodes to the identical pixels. The original PNG sheets are never modified; .easignore keeps the six *_playing.png and the five
// newer animals' *_toys.png sheets out of EAS uploads (the app loads only the WebP pictures; kitty_toys.png is still bundled for the kitty's own crop table).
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
const TOYS = path.join(ROOT, 'assets', 'images', 'shop', 'toys');
const POSES = path.join(TOYS, 'poses');
const SPRITES = path.join(TOYS, 'sprites');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'toys', 'toy-art.generated.ts');
const VISIBLE_ALPHA = 10;
const BIG_SHAPE = 4000;
const POSE_MARGIN = 4;
const SPRITE_MARGIN = 3;

// species id -> { playing sheet, toys sheet (null for the kitty), rows on the playing sheet (poses per row), rows on the toys sheet (toys per row), toy slots without a pose }
const SPECIES = {
  cat: { playing: 'kitty_playing.png', toys: null, poseRows: [6, 6, 6, 6], toyRows: [6, 6, 6, 6], noPose: [] },
  duck: { playing: 'duck/duck_playing.png', toys: 'duck/duck_toys.png', poseRows: [6, 6, 6, 6], toyRows: [6, 6, 6, 6], noPose: [] },
  rat: { playing: 'fancy_rat/rat_playing.png', toys: 'fancy_rat/rat_toys.png', poseRows: [6, 6, 6, 7], toyRows: [6, 6, 6, 7], noPose: [] },
  panda: { playing: 'panda/panda_playing.png', toys: 'panda/panda_toys.png', poseRows: [5, 5, 5, 5], toyRows: [6, 6, 6, 6], noPose: [2, 22, 23, 24] },
  shiba: { playing: 'shiba/shiba_playing.png', toys: 'shiba/shiba_toys.png', poseRows: [6, 6, 6, 6, 6], toyRows: [6, 6, 6, 6, 6], noPose: [29] },
  turtle: { playing: 'turtle/turtle_playing.png', toys: 'turtle/turtle_toys.png', poseRows: [6, 6, 6, 6], toyRows: [6, 6, 6, 6], noPose: [] },
};

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

// The separate visible shapes (8-connected) with their id, size, bounding box and centre, and the label (shape id, 0 = none) of every pixel.
function shapesOf(png) {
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
    let sx = 0;
    let sy = 0;
    while (top) {
      const c = stack[--top];
      n += 1;
      const x = c % W;
      const y = (c / W) | 0;
      sx += x;
      sy += y;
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
    out.push({ id, n, x0, y0, x1, y1, cx: sx / n, cy: sy / n });
  }
  return { shapes: out, label };
}

// Groups the big shapes' centres into `rows` bands (k-means on the vertical centre), and returns the items band by band, each band left to right.
function inRows(items, rows) {
  const heights = items.map((i) => i.cy);
  const lo = Math.min(...heights);
  const hi = Math.max(...heights);
  let centres = Array.from({ length: rows }, (_, i) => lo + ((hi - lo) * i) / Math.max(1, rows - 1));
  let assign = [];
  for (let round = 0; round < 25; round += 1) {
    assign = items.map((it) => centres.reduce((best, c, i) => (Math.abs(it.cy - c) < Math.abs(it.cy - centres[best]) ? i : best), 0));
    centres = centres.map((c, i) => {
      const mine = items.filter((_, k) => assign[k] === i);
      return mine.length ? mine.reduce((s, m) => s + m.cy, 0) / mine.length : c;
    });
  }
  const bands = Array.from({ length: rows }, () => []);
  items.forEach((it, k) => bands[assign[k]].push(it));
  return bands.map((b) => b.sort((x, y) => x.cx - y.cx));
}

// One item per toy: each big shape plus the small shapes nearest to it (sparkles, hearts, a detached tail), in sheet order; checks the number of items in each row.
function itemsOf(png, rowCounts, label) {
  const { shapes: all, label: shapeAt } = shapesOf(png);
  const big = all.filter((s) => s.n > BIG_SHAPE).map((s) => ({ ...s, members: new Set([s.id]) }));
  for (const s of all) {
    if (s.n > BIG_SHAPE) continue;
    let best = 0;
    let distance = Infinity;
    big.forEach((b, i) => {
      const d = Math.hypot(s.cx - b.cx, s.cy - b.cy);
      if (d < distance) {
        distance = d;
        best = i;
      }
    });
    const b = big[best];
    b.members.add(s.id);
    b.x0 = Math.min(b.x0, s.x0);
    b.y0 = Math.min(b.y0, s.y0);
    b.x1 = Math.max(b.x1, s.x1);
    b.y1 = Math.max(b.y1, s.y1);
  }
  const bands = inRows(big, rowCounts.length);
  const counts = bands.map((b) => b.length);
  if (JSON.stringify(counts) !== JSON.stringify(rowCounts)) throw new Error(`${label}: found rows of ${counts.join('/')} shapes, expected ${rowCounts.join('/')}`);
  const items = bands.flat();
  // which item owns each shape (a shape id -> the item's number)
  const owner = new Int32Array(all.length + 1).fill(-1);
  items.forEach((it, index) => it.members.forEach((id) => (owner[id] = index)));
  return { items, shapeAt, owner };
}

// The picture of one item: its bounding box plus a margin, with every visible pixel that belongs to ANOTHER item made transparent. Returns the pixels, the box and how many visible
// pixels were removed.
function cutItem(png, found, index, margin) {
  const item = found.items[index];
  const x0 = Math.max(0, item.x0 - margin);
  const y0 = Math.max(0, item.y0 - margin);
  const x1 = Math.min(png.width - 1, item.x1 + margin);
  const y1 = Math.min(png.height - 1, item.y1 + margin);
  const width = x1 - x0 + 1;
  const height = y1 - y0 + 1;
  const pixels = Buffer.alloc(width * height * 4);
  let removed = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const from = ((y0 + y) * png.width + x0 + x) * 4;
      const shape = found.shapeAt[(y0 + y) * png.width + x0 + x];
      if (shape && found.owner[shape] !== index) {
        removed += 1; // a pixel of a neighbouring toy that falls inside this box: left transparent
        continue;
      }
      png.data.copy(pixels, (y * width + x) * 4, from, from + 4);
    }
  }
  return { pixels, width, height, x0, y0, removed };
}

// Encodes lossless WebP, checks it decodes to the same pixels, writes it, and returns the record for pieces.json.
async function writeLossless(file, cut) {
  const { pixels, width, height, x0, y0, removed } = cut;
  const webp = await sharp(pixels, { raw: { width, height, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
  const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  if (decoded.info.width !== width || decoded.info.height !== height || Buffer.compare(decoded.data, pixels) !== 0) {
    throw new Error(`${path.relative(ROOT, file)}: the WebP does not decode to the same pixels`);
  }
  fs.writeFileSync(file, webp);
  return { width, height, sheetX: x0, sheetY: y0, removedPixels: removed, rgbaSha256: sha(pixels), webpBytes: webp.length };
}

async function main() {
  const table = {};
  const pieces = {};
  let totalPng = 0;
  let totalPoses = 0;
  let totalSprites = 0;
  for (const [species, spec] of Object.entries(SPECIES)) {
    const playingFile = path.join(TOYS, spec.playing);
    const sheet = PNG.sync.read(fs.readFileSync(playingFile));
    const found = itemsOf(sheet, spec.poseRows, `${species} playing sheet`);
    const toyCount = spec.toyRows.reduce((a, b) => a + b, 0);
    // Either the sheet has one pose for EVERY toy (then the poses of the toys in noPose are simply not used: the Shiba Doll's pose does not show the doll), or it has one pose
    // for each toy that is NOT in noPose (the Panda sheet is missing four), matched in order.
    const allSlots = Array.from({ length: toyCount }, (_, i) => i + 1);
    const slotsWithPose = allSlots.filter((slot) => !spec.noPose.includes(slot));
    let slotOfItem;
    if (found.items.length === toyCount) slotOfItem = allSlots;
    else if (found.items.length === slotsWithPose.length) slotOfItem = slotsWithPose;
    else throw new Error(`${species}: ${found.items.length} poses for ${toyCount} toys (${spec.noPose.length} without a pose)`);
    const poseDir = path.join(POSES, species);
    fs.mkdirSync(poseDir, { recursive: true });
    const poses = {};
    for (let index = 0; index < found.items.length; index += 1) {
      const slot = slotOfItem[index];
      if (spec.noPose.includes(slot)) continue; // a pose exists on the sheet but is deliberately not used yet
      poses[slot] = await writeLossless(path.join(poseDir, `${species}_${slot}.webp`), cutItem(sheet, found, index, POSE_MARGIN));
      totalPoses += poses[slot].webpBytes;
    }
    totalPng += fs.statSync(playingFile).size;
    table[species] = { poses, sprites: null };
    pieces[species] = { playingSheet: spec.playing, playingSheetSha256: sha(fs.readFileSync(playingFile)), poses };

    if (spec.toys) {
      const toysFile = path.join(TOYS, spec.toys);
      const toysSheet = PNG.sync.read(fs.readFileSync(toysFile));
      const toyFound = itemsOf(toysSheet, spec.toyRows, `${species} toys sheet`);
      if (toyFound.items.length !== toyCount) throw new Error(`${species}: ${toyFound.items.length} toys on the toys sheet, expected ${toyCount}`);
      const spriteDir = path.join(SPRITES, species);
      fs.mkdirSync(spriteDir, { recursive: true });
      const sprites = {};
      for (let index = 0; index < toyFound.items.length; index += 1) {
        sprites[index + 1] = await writeLossless(path.join(spriteDir, `${species}_${index + 1}.webp`), cutItem(toysSheet, toyFound, index, SPRITE_MARGIN));
        totalSprites += sprites[index + 1].webpBytes;
      }
      table[species].sprites = sprites;
      pieces[species].toysSheet = spec.toys;
      pieces[species].toysSheetSha256 = sha(fs.readFileSync(toysFile));
      pieces[species].sprites = sprites;
    }
    const removed = Object.values(poses).reduce((n, p) => n + p.removedPixels, 0) + Object.values(table[species].sprites || {}).reduce((n, p) => n + p.removedPixels, 0);
    console.log(`${species}: ${Object.keys(poses).length} poses (toy slots without a pose: ${spec.noPose.length ? spec.noPose.join(',') : 'none'}), ${toyCount} toys${spec.toys ? ', toy sprites made' : ''}; ${removed} neighbouring pixels made transparent`);
  }

  const lines = [];
  lines.push('// GENERATED by scripts/split-toy-sheets.js from assets/images/shop/toys (do not edit by hand; run the script again instead).');
  lines.push('// TOY_POSES: for each animal, the picture of the pet playing with each toy (lossless WebP), by toy slot (1-based, the order of its toys sheet); a toy slot with no entry has no pose yet.');
  lines.push("// TOY_SPRITES: the five newer animals' toy pictures for the Shop and Home Features (lossless WebP, one per toy slot; the kitty keeps her own crop table in cat-toy-art.ts).");
  lines.push("export type ToyArtSpeciesId = 'cat' | 'duck' | 'rat' | 'panda' | 'shiba' | 'turtle';");
  lines.push('export type ToyPoseArt = { source: number; width: number; height: number };');
  lines.push('export type ToySpriteArt = { source: number; width: number; height: number };');
  lines.push('');
  lines.push('export const TOY_POSES: Record<ToyArtSpeciesId, Record<number, ToyPoseArt>> = {');
  for (const species of Object.keys(SPECIES)) {
    lines.push(`  ${species}: {`);
    for (const [slot, p] of Object.entries(table[species].poses)) {
      lines.push(`    ${slot}: { source: require('@/assets/images/shop/toys/poses/${species}/${species}_${slot}.webp'), width: ${p.width}, height: ${p.height} },`);
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  lines.push("export const TOY_SPRITES: Record<Exclude<ToyArtSpeciesId, 'cat'>, Record<number, ToySpriteArt>> = {");
  for (const species of Object.keys(SPECIES)) {
    const sprites = table[species].sprites;
    if (!sprites) continue;
    lines.push(`  ${species}: {`);
    for (const [slot, p] of Object.entries(sprites)) {
      lines.push(`    ${slot}: { source: require('@/assets/images/shop/toys/sprites/${species}/${species}_${slot}.webp'), width: ${p.width}, height: ${p.height} },`);
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  fs.writeFileSync(path.join(TOYS, 'pieces.json'), JSON.stringify(pieces, null, 1));
  console.log(`done: playing sheets ${(totalPng / 1048576).toFixed(1)} MB -> lossless WebP poses ${(totalPoses / 1048576).toFixed(1)} MB, toy sprites ${(totalSprites / 1048576).toFixed(1)} MB`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
