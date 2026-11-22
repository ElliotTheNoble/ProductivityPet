#!/usr/bin/env node
// Cuts the six species room-preview sheets (assets/images/rooms/backgrounds/species_preview_room/<animal>_room_preview.png, 1536 x 1024: six illustrated room cards in a 3 x 2 grid) into
// 36 WebP pictures, one per animal and room:   assets/images/rooms/previews/<species>/<room>.webp
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-room-previews.js         (writes the pictures, assets/images/rooms/previews/pieces.json and src/utils/room-preview-art.generated.ts)
//
// The sheets keep their six cards on a transparent ground, so each card is found from the sheet's own alpha channel: the opaque pixels are joined into connected shapes and the bounding box of each
// shape is the crop (exactly six shapes must be found, or the script stops). The cards are read left to right, top row then bottom row: Living Room, Study Room, Gym / Bedroom, Bathroom, Cleaning.
// Each crop is the card's own pixels: its rounded corners stay transparent, its baked-in name plate, its colours and its proportions are untouched (nothing is scaled or recoloured).
// The picture is saved as lossy WebP at quality 95 with the transparency kept lossless (about a third of the size of lossless WebP, no visible change: the PSNR of every picture against its crop is
// written to pieces.json), the same choice made for the Pawadise postcards. The original sheets are never modified; the app does not bundle them (only pictures the code require()s are bundled) and
// .easignore keeps them out of EAS uploads.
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
const SHEET_DIR = path.join(ROOT, 'assets', 'images', 'rooms', 'backgrounds', 'species_preview_room');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'rooms', 'previews');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'room-preview-art.generated.ts');
// species id -> sheet file (the turtle's file is spelled "trutle" on disk; "turtle" is accepted too)
const SHEETS = {
  cat: ['kitty_room_preview.png'],
  shiba: ['shiba_room_preview.png'],
  turtle: ['turtle_room_preview.png', 'trutle_room_preview.png'],
  panda: ['panda_room_preview.png'],
  rat: ['rat_room_preview.png'],
  duck: ['duck_room_preview.png'],
};
const ROOMS = ['living', 'study', 'gym', 'bedroom', 'bathroom', 'cleaning'];
const QUALITY = 95;
const ALPHA = 24;
const MIN_AREA = 20000;

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');

function findCards(png) {
  const { width: W, height: H, data } = png;
  const solid = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i += 1) solid[i] = data[i * 4 + 3] > ALPHA ? 1 : 0;
  const label = new Int32Array(W * H);
  const cards = [];
  let count = 0;
  for (let start = 0; start < W * H; start += 1) {
    if (!solid[start] || label[start]) continue;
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
      area += 1;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (const [nx, ny] of [[x - 1, y], [x + 1, y], [x, y - 1], [x, y + 1]]) {
        if (nx < 0 || ny < 0 || nx >= W || ny >= H) continue;
        const q = ny * W + nx;
        if (solid[q] && !label[q]) {
          label[q] = count;
          stack.push(q);
        }
      }
    }
    if (area >= MIN_AREA) cards.push({ left: minX, top: minY, width: maxX - minX + 1, height: maxY - minY + 1, area });
  }
  if (cards.length !== ROOMS.length) throw new Error(`expected ${ROOMS.length} room cards, found ${cards.length}`);
  // top row then bottom row, each left to right
  const split = png.height / 2;
  const row = (c) => (c.top + c.height / 2 < split ? 0 : 1);
  cards.sort((a, b) => row(a) - row(b) || a.left - b.left);
  if (cards.slice(0, 3).some((c) => row(c) !== 0) || cards.slice(3).some((c) => row(c) !== 1)) throw new Error('the cards are not in two rows of three');
  return cards;
}

function psnr(a, b) {
  let sum = 0;
  let n = 0;
  for (let i = 0; i < a.length; i += 4) {
    if (a[i + 3] < 8 && b[i + 3] < 8) continue; // outside the card's rounded corner
    for (let c = 0; c < 3; c += 1) {
      const d = a[i + c] - b[i + c];
      sum += d * d;
      n += 1;
    }
  }
  const mse = sum / Math.max(1, n);
  return mse === 0 ? 99 : 10 * Math.log10((255 * 255) / mse);
}

async function main() {
  const table = {};
  const report = {};
  let totalBytes = 0;
  for (const [species, names] of Object.entries(SHEETS)) {
    const file = names.map((n) => path.join(SHEET_DIR, n)).find((f) => fs.existsSync(f));
    if (!file) throw new Error(`no sheet found for ${species} (looked for ${names.join(', ')})`);
    const sheetBytes = fs.readFileSync(file);
    const png = PNG.sync.read(sheetBytes);
    if (png.width !== 1536 || png.height !== 1024) throw new Error(`${path.basename(file)} is ${png.width}x${png.height}, expected 1536x1024`);
    const cards = findCards(png);
    fs.mkdirSync(path.join(OUT_DIR, species), { recursive: true });
    table[species] = {};
    report[species] = { sheet: path.relative(ROOT, file).split(path.sep).join('/'), sheetSha256: sha(sheetBytes), cards: {} };
    for (let i = 0; i < ROOMS.length; i += 1) {
      const room = ROOMS[i];
      const box = cards[i];
      const rgba = Buffer.alloc(box.width * box.height * 4);
      for (let y = 0; y < box.height; y += 1) {
        const from = ((box.top + y) * png.width + box.left) * 4;
        png.data.copy(rgba, y * box.width * 4, from, from + box.width * 4);
      }
      const webp = await sharp(rgba, { raw: { width: box.width, height: box.height, channels: 4 } }).webp({ quality: QUALITY, alphaQuality: 100, effort: 6 }).toBuffer();
      const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (decoded.info.width !== box.width || decoded.info.height !== box.height) throw new Error(`${species}/${room}: the WebP has the wrong size`);
      const quality = psnr(rgba, decoded.data);
      if (quality < 30) throw new Error(`${species}/${room}: the WebP differs too much from the card (PSNR ${quality.toFixed(1)} dB)`);
      // the transparency must be exact (the rounded corners stay clean)
      for (let p = 3; p < rgba.length; p += 4) if (rgba[p] !== decoded.data[p]) throw new Error(`${species}/${room}: the transparency changed`);
      fs.writeFileSync(path.join(OUT_DIR, species, `${room}.webp`), webp);
      table[species][room] = { width: box.width, height: box.height };
      report[species].cards[room] = { left: box.left, top: box.top, width: box.width, height: box.height, rgbaSha256: sha(rgba), webpBytes: webp.length, psnrDb: Math.round(quality * 10) / 10 };
      totalBytes += webp.length;
    }
    console.log(`${species}: 6 cards, ${(Object.values(report[species].cards).reduce((n, c) => n + c.webpBytes, 0) / 1024).toFixed(0)} KB, lowest PSNR ${Math.min(...Object.values(report[species].cards).map((c) => c.psnrDb))} dB`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify({ quality: QUALITY, rooms: ROOMS, species: report }, null, 1));
  const lines = [
    '// GENERATED by scripts/split-room-previews.js from assets/images/rooms/backgrounds/species_preview_room (do not edit by hand; run the script again instead).',
    '// The six room preview cards of each animal (Living Room, Study Room, Gym, Bedroom, Bathroom, Cleaning): the WebP picture and its pixel size.',
    'export type RoomPreviewPicture = { source: number; width: number; height: number };',
    "export type RoomPreviewSlot = 'living' | 'study' | 'gym' | 'bedroom' | 'bathroom' | 'cleaning';",
    "export type RoomPreviewSpecies = 'cat' | 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';",
    '',
    'export const ROOM_PREVIEW_ART: Record<RoomPreviewSpecies, Record<RoomPreviewSlot, RoomPreviewPicture>> = {',
  ];
  for (const species of Object.keys(table)) {
    lines.push(`  ${species}: {`);
    for (const room of ROOMS) lines.push(`    ${room}: { source: require('@/assets/images/rooms/previews/${species}/${room}.webp'), width: ${table[species][room].width}, height: ${table[species][room].height} },`);
    lines.push('  },');
  }
  lines.push('};', '');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  console.log(`36 pictures written, ${(totalBytes / 1048576).toFixed(2)} MB`);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
