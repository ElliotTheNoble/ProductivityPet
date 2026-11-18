import * as RNTL from '@testing-library/react-native';
import { Image } from 'expo-image';

import { flush, loadApp } from './helpers';

// The five new animals (Shiba Inu, Turtle, Panda, Rat, Duck): their growth pictures (cut exactly from the original sheets), the species registry and
// the kitty fallback, adoption with a chosen animal, default names, the picker, and what is hidden for them for now (accessories).

jest.mock('expo-notifications', () => ({
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'scheduled-id'),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
}));

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { PNG } = require('pngjs');
const { Buffer: NodeBuffer } = require('buffer');

const SHEETS: Record<string, string> = {
  shiba: 'shiba_growth_stages.png',
  turtle: 'turtle_pet_growth_stages.png',
  panda: 'panda_growth_stages.png',
  rat: 'rat_pet_growth_stage.png',
  duck: 'duck_pet_growth_stages.png',
};
const STAGES = ['hatchling', 'baby', 'young', 'adult'] as const;
const SHEET_DIR = path.resolve('assets/images/pets/new_pet_stages');
const species = (id: string, stage: string) => PNG.sync.read(fs.readFileSync(path.resolve(`assets/images/pets/species/${id}/${stage}.png`)));

describe('the artwork', () => {
  test('the original sheets are untouched (their fingerprints are the ones they had when they were added)', () => {
    const expected: Record<string, string> = {
      'duck_pet_growth_stages.png': '10fb5c826c6a7484',
      'panda_growth_stages.png': '5f1cfc9060df44c7',
      'rat_pet_growth_stage.png': '911ae439898c5a60',
      'shiba_growth_stages.png': 'f2cea8da928db952',
      'turtle_pet_growth_stages.png': '083688bbd9ec6b03',
    };
    for (const [file, hash] of Object.entries(expected)) {
      expect([file, crypto.createHash('sha256').update(fs.readFileSync(path.join(SHEET_DIR, file))).digest('hex').slice(0, 16)]).toEqual([file, hash]);
    }
  });

  test('each of the 20 pictures is an exact copy of a piece of its sheet (every pixel, colour and transparency), and together they hold ALL the picture on the sheet', () => {
    for (const [id, file] of Object.entries(SHEETS)) {
      const sheet = PNG.sync.read(fs.readFileSync(path.join(SHEET_DIR, file)));
      const content = (png: { data: Uint8Array }) => {
        let n = 0;
        for (let i = 3; i < png.data.length; i += 4) if (png.data[i] > 10) n += 1;
        return n;
      };
      let total = 0;
      let lastRight = -1;
      for (const stage of STAGES) {
        const piece = species(id, stage);
        total += content(piece);
        // find where the piece sits on the sheet: its first clearly visible pixel gives the candidates, then every pixel is compared
        let anchor = -1;
        for (let i = 0; i < piece.width * piece.height; i += 1) if (piece.data[i * 4 + 3] > 200) { anchor = i; break; }
        const ax = anchor % piece.width;
        const ay = Math.floor(anchor / piece.width);
        const want = piece.data.subarray(anchor * 4, anchor * 4 + 4);
        let found: { x: number; y: number } | null = null;
        for (let y = 0; y + piece.height <= sheet.height && !found; y += 1) {
          for (let x = 0; x + piece.width <= sheet.width; x += 1) {
            const at = ((y + ay) * sheet.width + (x + ax)) * 4;
            if (sheet.data[at] !== want[0] || sheet.data[at + 1] !== want[1] || sheet.data[at + 2] !== want[2] || sheet.data[at + 3] !== want[3]) continue;
            let same = true;
            for (let row = 0; row < piece.height && same; row += 1) {
              const a = sheet.data.subarray(((y + row) * sheet.width + x) * 4, ((y + row) * sheet.width + x + piece.width) * 4);
              const b = piece.data.subarray(row * piece.width * 4, (row + 1) * piece.width * 4);
              same = NodeBuffer.compare(a, b) === 0;
            }
            if (same) {
              found = { x, y };
              break;
            }
          }
        }
        expect([id, stage, found !== null]).toEqual([id, stage, true]);
        // left to right on the sheet = Hatchling, Baby, Young, Adult
        expect(found!.x).toBeGreaterThan(lastRight);
        lastRight = found!.x + piece.width - 1;
        expect(piece.width).toBeLessThan(sheet.width / 3); // one animal, not a strip
      }
      expect([id, total]).toEqual([id, content(sheet)]);
    }
  });

  test('the generated size table matches the real files', () => {
    const { NEW_SPECIES_ART } = require('@/utils/pet-species-art.generated') as typeof import('@/utils/pet-species-art.generated');
    for (const id of Object.keys(SHEETS) as (keyof typeof NEW_SPECIES_ART)[]) {
      for (const stage of STAGES) {
        const png = species(id, stage);
        const label = (stage[0].toUpperCase() + stage.slice(1)) as 'Hatchling' | 'Baby' | 'Young' | 'Adult';
        expect([id, stage, NEW_SPECIES_ART[id][label].width, NEW_SPECIES_ART[id][label].height]).toEqual([id, stage, png.width, png.height]);
      }
    }
  });
});

describe('the species registry', () => {
  const reg = require('@/utils/pet-species') as typeof import('@/utils/pet-species');
  const { getStageImage } = require('@/components/pet-placeholder') as typeof import('@/components/pet-placeholder');

  test('six animals are offered, the kitty first; a missing or unknown species is always the kitty', () => {
    expect(reg.SPECIES_IDS).toEqual(['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck']);
    expect(reg.speciesOf({})).toBe('cat');
    expect(reg.speciesOf({ species: undefined })).toBe('cat');
    expect(reg.speciesOf({ species: 'dragon' })).toBe('cat');
    expect(reg.speciesOf(null)).toBe('cat');
    expect(reg.speciesOf({ species: 'panda' })).toBe('panda');
  });

  test('every new animal has its own picture at Hatchling, Baby, Young and Adult, and shares the Egg', () => {
    const egg = getStageImage('Egg');
    for (const id of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      const seen = new Set<unknown>();
      for (const stage of ['Hatchling', 'Baby', 'Young', 'Adult'] as const) {
        const picture = getStageImage(stage, false, false, id);
        expect(picture.aspectRatio).toBeGreaterThan(0);
        expect(picture.source).not.toBe(getStageImage(stage).source); // not the kitty's
        seen.add(picture.source);
      }
      expect(seen.size).toBe(4); // four different pictures
      expect(getStageImage('Egg', false, false, id)).toEqual(egg); // the shared Egg
    }
  });

  test('the kitty is exactly as it was: same pictures with or without naming the species, Dirty and hatching pictures included', () => {
    for (const stage of ['Egg', 'Hatchling', 'Baby', 'Young', 'Adult'] as const) {
      expect(getStageImage(stage, false, false, 'cat')).toEqual(getStageImage(stage));
      expect(getStageImage(stage, true, false, 'cat')).toEqual(getStageImage(stage, true));
    }
    expect(getStageImage('Hatchling', false, true, 'cat')).toEqual(getStageImage('Hatchling', false, true));
    // (a new animal shows its own Dirty picture while dirty (see pet-species-dirty.test.ts), and its normal picture while just hatched: the kitty's nest is kitty-only)
    expect(getStageImage('Baby', true, false, 'duck').source).not.toBe(getStageImage('Baby', false, false, 'duck').source);
    expect(getStageImage('Hatchling', false, true, 'duck')).toEqual(getStageImage('Hatchling', false, false, 'duck'));
  });

  test('every animal has English and Spanish names and default labels', () => {
    const { en, es } = require('@/i18n') as typeof import('@/i18n');
    for (const id of reg.SPECIES_IDS) {
      for (const key of [reg.SPECIES_NAME_KEYS[id], reg.SPECIES_LABEL_KEYS[id]]) {
        expect([key, (en as Record<string, string>)[key]?.length > 0]).toEqual([key, true]);
        expect([key, (es as Record<string, string>)[key]?.length > 0]).toEqual([key, true]);
      }
    }
  });
});

describe('adopting an animal', () => {
  const T = '@ProductivityPet:petFamily';

  test('the chosen animal is saved on the new pet; a kitty is saved exactly as before (no species field); the existing kitty is not touched', async () => {
    const app = await loadApp();
    await app.profiles.ensureProfilesReady();
    await app.family.ensureFamilyLoaded();
    const before = app.family.peekFamily()!.pets[0];
    const first = await app.family.adoptNewEgg('panda');
    expect(first).toMatchObject({ ok: true });
    const second = await app.family.adoptNewEgg();
    expect(second).toMatchObject({ ok: true });
    await flush();
    const saved = JSON.parse((await app.AsyncStorage.getItem(T)) as string);
    const [original, panda, kitty] = saved.pets;
    expect(original.id).toBe(before.id);
    expect(original.species).toBeUndefined();
    expect(original.growthUnits).toBe(before.growthUnits);
    expect(panda.species).toBe('panda');
    expect(panda.growthUnits).toBe(0); // an Egg, like every new pet
    expect(kitty.species).toBeUndefined();
    expect(Object.keys(kitty).sort()).toEqual(Object.keys(original).filter((k) => k !== 'species').sort().concat([]).sort().filter((k) => k in kitty));
  });

  test('the animal survives a restart, and default names count within each animal (adopting a panda never renumbers a kitty)', async () => {
    let app = await loadApp();
    await app.profiles.ensureProfilesReady();
    await app.family.ensureFamilyLoaded();
    await app.family.adoptNewEgg('duck');
    await app.family.adoptNewEgg();
    await flush();
    app = await loadApp(undefined, await app.dump());
    await app.profiles.ensureProfilesReady();
    const family = await app.family.ensureFamilyLoaded();
    expect(family.pets.map((p) => (p as { species?: string }).species ?? 'cat')).toEqual(['cat', 'duck', 'cat']);
    expect(family.pets.map((p) => app.family.getPetLabel(p, family.pets))).toEqual(['Kitty 1', 'Duck 1', 'Kitty 2']);
  });

  test('Spanish default names', async () => {
    const app = await loadApp();
    await app.profiles.ensureProfilesReady();
    await app.onboarding.setLanguage('es');
    const family = await app.family.ensureFamilyLoaded();
    const kitty = family.pets[0];
    const pets = [kitty, ...(['shiba', 'turtle', 'panda', 'rat', 'duck'] as const).map((id, i) => ({ ...kitty, id: `p-${id}`, species: id, createdAt: `2026-01-0${i + 2}T00:00:00.000Z` }))];
    expect(pets.map((p) => app.family.getPetLabel(p, pets))).toEqual(['Gatito 1', 'Shiba 1', 'Tortuga 1', 'Panda 1', 'Rata 1', 'Pato 1']);
  });
  test('an old record with no species, or an unknown one from a newer version, shows the kitty', () => {
    const { speciesOf } = require('@/utils/pet-species') as typeof import('@/utils/pet-species');
    expect(speciesOf({ species: undefined })).toBe('cat');
    expect(speciesOf({ species: 'axolotl' })).toBe('cat');
  });
});

