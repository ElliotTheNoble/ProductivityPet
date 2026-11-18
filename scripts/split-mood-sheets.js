#!/usr/bin/env node
// Cuts the five species mood sheets (assets/images/moods/species/<species>_moods.png, six cards side by side = Happy, Calm, Focused, Stressed, Tired, Sick, each with a
// label pill underneath) into 30 lossless WebP pictures:   assets/images/moods/cards/<species>/<mood>.webp
//
//   npm install --no-save sharp                 (once: the WebP encoder; not a project dependency, nothing is added to package.json)
//   node scripts/split-mood-sheets.js           (writes the pictures, assets/images/moods/cards/pieces.json and src/utils/pet-species-moods.generated.ts)
//
// What each picture is: ONE card, from its top down to just above the label pill. The pill (English text) is never used: the app draws its own translated labels. The card's
// bottom corners were hidden behind the pill, so the app rounds them when it draws the card (see src/components/mood-icon.tsx): a display-time mask, nothing is
// painted into the pictures.
//
// Cards sit side by side with their outlines nearly touching, and ONE decoration spills over the edge onto the next card: the small heart beside the Happy card lands on the
// Calm card's left border (all five sheets). To give every card only its own artwork without cutting the heart:
//   1. the heart is found as the connected pink sticker with its white outline (flood fill from its pink fill),
//   2. it is given WHOLE to the Happy card and drawn beyond that card's edge in its picture (the "overhang", `cardLeft` / `cardWidth` in the table say where the card itself is),
//   3. on the Calm card the pixels under the heart are filled from the same column above and below it (the card's own border and background), so no heart shows there.
// Everything else is an exact copy of the sheet's pixels. The number of filled pixels is written to pieces.json and printed.
//
// Checked for every picture before it is written: the WebP decodes to the identical pixels. The original sheets are never modified; the app does not bundle them (only pictures
// the code require()s are bundled) and .easignore keeps them out of EAS uploads.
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
const SHEETS_ROOT = path.join(ROOT, 'assets', 'images', 'moods', 'species');
const OUT_DIR = path.join(ROOT, 'assets', 'images', 'moods', 'cards');
const TABLE_FILE = path.join(ROOT, 'src', 'utils', 'pet-species-moods.generated.ts');
const SHEETS = { shiba: 'shiba_moods.png', turtle: 'turtle moods.png', panda: 'panda_moods.png', rat: 'rat_moods.png', duck: 'duck_moods.png' };
const MOODS = ['Happy', 'Calm', 'Focused', 'Stressed', 'Tired', 'Sick'];
const CARD_WIDTH = 313;
const DILATE = 2;
const OUTLINE = 9;
const RING = 9;
const ZONE = 44;

const sha = (buffer) => crypto.createHash('sha256').update(buffer).digest('hex');
const median = (values) => [...values].sort((a, b) => a - b)[values.length >> 1];

async function main() {
  const table = {};
  const report = [];
  fs.mkdirSync(OUT_DIR, { recursive: true });
  for (const [species, fileName] of Object.entries(SHEETS)) {
    const sheet = PNG.sync.read(fs.readFileSync(path.join(SHEETS_ROOT, fileName)));
    const { width: W, height: H, data } = sheet;
    const at = (x, y) => (y * W + x) * 4;
    // card bands: equal cards from the first to the last opaque column
    let l0 = 0;
    while (data[at(l0, 400) + 3] < 128) l0 += 1;
    let r0 = W - 1;
    while (data[at(r0, 400) + 3] < 128) r0 -= 1;
    const pitch = (r0 - CARD_WIDTH + 1 - l0) / 5;
    const bands = MOODS.map((_, i) => {
      const L = Math.round(l0 + i * pitch);
      return { L, R: L + CARD_WIDTH - 1 };
    });
    // the label pill starts where the card's rounded corner meets the pill's: the row where the left edge is furthest in
    const notches = bands.map(({ L }) => {
      let bestY = 0;
      let bestInset = -1;
      for (let y = 585; y <= 650; y += 1) {
        let inset = -1;
        for (let x = L; x < L + 70; x += 1) {
          if (data[at(x, y) + 3] > 200) {
            inset = x - L;
            break;
          }
        }
        if (inset > bestInset) {
          bestInset = inset;
          bestY = y;
        }
      }
      return bestY;
    });
    const notch = median(notches);
    const lastRow = notch - 2;
    let topRow = H;
    for (let y = 0; y < H && topRow === H; y += 1) {
      for (let x = l0; x <= r0; x += 1) {
        if (data[at(x, y) + 3] > 128) {
          topRow = y;
          break;
        }
      }
    }
    topRow = Math.max(0, topRow - 1);
    const rows = lastRow - topRow + 1;

    // ---- the heart on the Happy | Calm edge
    const seam = bands[0].R; // pixels with x <= seam belong to the Happy card's band
    const isPink = (x, y) => {
      const i = at(x, y);
      return data[i + 3] > 200 && data[i] > 200 && data[i] - data[i + 1] > 45 && data[i + 1] < 190 && data[i + 2] > 90 && data[i] - data[i + 2] > 25;
    };
    const isWhite = (x, y) => {
      const i = at(x, y);
      return data[i + 3] > 200 && data[i] >= 243 && data[i + 1] >= 243 && data[i + 2] >= 243;
    };
    const isRim = (x, y) => {
      const i = at(x, y);
      return data[i + 3] > 200 && data[i] > 170 && data[i] - data[i + 1] > 70 && data[i + 2] < 175;
    };
    const zx0 = seam - ZONE;
    const zx1 = seam + ZONE;
    // the heart's pink fill: a compact pink blob whose edge is a white outline (a pink ear or paw is outlined in dark brown instead)
    const heart = new Set();
    const taken = new Set();
    for (let y0 = topRow; y0 <= lastRow; y0 += 1) {
      for (let x0 = zx0; x0 <= zx1; x0 += 1) {
        const start = y0 * W + x0;
        if (taken.has(start) || !isPink(x0, y0)) continue;
        const blob = [];
        const st = [[x0, y0]];
        taken.add(start);
        while (st.length) {
          const [x, y] = st.pop();
          blob.push([x, y]);
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < zx0 || nx > zx1 || ny < topRow || ny > lastRow) continue;
            const k = ny * W + nx;
            if (!taken.has(k) && isPink(nx, ny)) {
              taken.add(k);
              st.push([nx, ny]);
            }
          }
        }
        if (blob.length < 250 || blob.length > 2500) continue;
        // a heart is ringed by a thick white outline (a pink ear or paw is outlined in dark brown): count the white pixels within RING px of the blob
        let ring = new Set(blob.map(([x, y]) => y * W + x));
        const inBlob = new Set(ring);
        for (let round = 0; round < RING; round += 1) {
          const grow = [];
          for (const k of ring) {
            const x = k % W;
            const y = (k / W) | 0;
            for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
              const nx = x + dx;
              const ny = y + dy;
              if (nx < zx0 || nx > zx1 || ny < topRow || ny > lastRow) continue;
              const k2 = ny * W + nx;
              if (!ring.has(k2) && data[at(nx, ny) + 3] > 10) grow.push(k2);
            }
          }
          grow.forEach((k) => ring.add(k));
        }
        let around = 0;
        let white = 0;
        for (const k of ring) {
          if (inBlob.has(k)) continue;
          around += 1;
          if (isWhite(k % W, (k / W) | 0)) white += 1;
        }
        ring = null;
        if (around && white / around >= 0.3) blob.forEach(([x, y]) => heart.add(y * W + x));
      }
    }
    // its white outline: white pixels at most OUTLINE px from the fill (not transitively, so white fur beside the heart is never swallowed)
    for (let round = 0; round < OUTLINE; round += 1) {
      const add = [];
      for (const key of heart) {
        const x = key % W;
        const y = (key / W) | 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < zx0 || nx > zx1 || ny < topRow || ny > lastRow) continue;
            const k2 = ny * W + nx;
            if (!heart.has(k2) && (isWhite(nx, ny) || isRim(nx, ny) || isPink(nx, ny))) add.push(k2);
          }
        }
      }
      add.forEach((k) => heart.add(k));
    }
    for (let round = 0; round < DILATE; round += 1) {
      const add = [];
      for (const key of heart) {
        const x = key % W;
        const y = (key / W) | 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < zx0 || nx > zx1 || ny < topRow || ny > lastRow) continue;
            const k2 = ny * W + nx;
            if (!heart.has(k2) && data[at(nx, ny) + 3] > 10) add.push(k2);
          }
        }
      }
      add.forEach((k) => heart.add(k));
    }
    // separate shapes: a heart wholly inside the Happy card needs nothing
    const seen = new Set();
    const spill = []; // pixels of the spilling heart that lie on the Calm card's side
    let overhang = 0;
    for (const start of heart) {
      if (seen.has(start)) continue;
      const shape = [];
      const st = [start];
      seen.add(start);
      while (st.length) {
        const k = st.pop();
        shape.push(k);
        const x = k % W;
        const y = (k / W) | 0;
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const k2 = (y + dy) * W + (x + dx);
            if (heart.has(k2) && !seen.has(k2)) {
              seen.add(k2);
              st.push(k2);
            }
          }
        }
      }
      let onCalm = 0;
      let maxX = -1;
      let minY = 1e9;
      let maxY = -1;
      for (const k of shape) {
        const x = k % W;
        const y = (k / W) | 0;
        if (x > seam) onCalm += 1;
        maxX = Math.max(maxX, x);
        minY = Math.min(minY, y);
        maxY = Math.max(maxY, y);
      }
      if (!onCalm) continue;
      overhang = Math.max(overhang, maxX - bands[0].R);
      report.push(`${species}: the heart on the Happy | Calm edge (${shape.length} px, y ${minY}-${maxY}) has ${onCalm} px on the Calm card's side (reaches ${maxX - seam} px past the edge): it goes to Happy whole`);
      for (const k of shape) if (k % W > seam) spill.push(k);
    }
    const spillSet = new Set(spill);
    const calmFill = new Map(); // `${x},${y}` -> [r,g,b,a] for the Calm card under the heart
    for (const k of spill) {
      const x = k % W;
      const y = (k / W) | 0;
      let up = y;
      while (up > topRow && spillSet.has(up * W + x)) up -= 1;
      let down = y;
      while (down < lastRow && spillSet.has(down * W + x)) down += 1;
      const w2 = (y - up) / Math.max(1, down - up);
      const ia = at(x, up);
      const ib = at(x, down);
      calmFill.set(`${x},${y}`, [0, 1, 2, 3].map((c) => Math.round(data[ia + c] * (1 - w2) + data[ib + c] * w2)));
    }

    table[species] = { rows, topRow, lastRow, notch };
    for (let i = 0; i < 6; i += 1) {
      const { L, R } = bands[i];
      const over = { left: 0, right: i === 0 && overhang ? overhang + 2 : 0 };
      const width = over.left + CARD_WIDTH + over.right;
      const pixels = Buffer.alloc(width * rows * 4);
      let filled = 0;
      for (let y = 0; y < rows; y += 1) {
        for (let x = 0; x < width; x += 1) {
          const sx = L - over.left + x;
          const sy = topRow + y;
          const to = (y * width + x) * 4;
          const from = at(sx, sy);
          if (sx >= L && sx <= R) {
            const fill = i === 1 ? calmFill.get(`${sx},${sy}`) : undefined;
            if (fill) {
              pixels[to] = fill[0];
              pixels[to + 1] = fill[1];
              pixels[to + 2] = fill[2];
              pixels[to + 3] = fill[3];
              filled += 1;
            } else {
              pixels[to] = data[from];
              pixels[to + 1] = data[from + 1];
              pixels[to + 2] = data[from + 2];
              pixels[to + 3] = data[from + 3];
            }
          } else if (i === 0 && spillSet.has(sy * W + sx)) {
            pixels[to] = data[from];
            pixels[to + 1] = data[from + 1];
            pixels[to + 2] = data[from + 2];
            pixels[to + 3] = data[from + 3];
          }
        }
      }
      const webp = await sharp(pixels, { raw: { width, height: rows, channels: 4 } }).webp({ lossless: true, exact: true, effort: 6 }).toBuffer();
      const decoded = await sharp(webp).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
      if (decoded.info.width !== width || decoded.info.height !== rows || Buffer.compare(decoded.data, pixels) !== 0) throw new Error(`${species} ${MOODS[i]}: the WebP does not decode to the same pixels`);
      const dir = path.join(OUT_DIR, species);
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, `${MOODS[i].toLowerCase()}.webp`), webp);
      table[species][MOODS[i]] = { width, height: rows, cardLeft: over.left, cardWidth: CARD_WIDTH, overhangRight: over.right, filledPixels: filled, sheetX: L - over.left, sheetY: topRow, rgbaSha256: sha(pixels), source: fileName, bytes: webp.length };
    }
  }

  const lines = [];
  lines.push('// GENERATED by scripts/split-mood-sheets.js from assets/images/moods/species (do not edit by hand; run the script again instead).');
  lines.push('// One picture per animal and mood: the card from its top down to just above its label pill. `cardLeft` / `cardWidth` say where the card itself sits inside the picture');
  lines.push('// (the Happy card has extra columns on its right for the heart that spills over its edge).');
  lines.push('export type MoodCardPicture = { source: number; width: number; height: number; cardLeft: number; cardWidth: number };');
  lines.push("export type MoodCardSpeciesId = 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';");
  lines.push("export type MoodCardMood = 'Happy' | 'Calm' | 'Focused' | 'Stressed' | 'Tired' | 'Sick';");
  lines.push('');
  lines.push('export const MOOD_CARD_ART: Record<MoodCardSpeciesId, Record<MoodCardMood, MoodCardPicture>> = {');
  for (const species of Object.keys(SHEETS)) {
    lines.push(`  ${species}: {`);
    for (const mood of MOODS) {
      const m = table[species][mood];
      lines.push(`    ${mood}: { source: require('@/assets/images/moods/cards/${species}/${mood.toLowerCase()}.webp'), width: ${m.width}, height: ${m.height}, cardLeft: ${m.cardLeft}, cardWidth: ${m.cardWidth} },`);
    }
    lines.push('  },');
  }
  lines.push('};');
  lines.push('');
  fs.writeFileSync(TABLE_FILE, lines.join('\n'));
  fs.writeFileSync(path.join(OUT_DIR, 'pieces.json'), JSON.stringify(table, null, 1));
  for (const species of Object.keys(SHEETS)) {
    const t = table[species];
    console.log(`${species.padEnd(6)} rows ${t.topRow}-${t.lastRow} (label starts at ${t.notch}): ` + MOODS.map((m) => `${m} ${t[m].width}x${t[m].height}${t[m].filledPixels ? ` (${t[m].filledPixels} px filled)` : ''}`).join(', '));
  }
  console.log(`30 pictures written to ${path.relative(ROOT, OUT_DIR)}`);
  console.log(report.length ? `Decorations spilling over a card edge (${report.length}):\n  ${report.join('\n  ')}` : 'No decoration spills over a card edge.');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
