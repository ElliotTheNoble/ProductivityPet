import golden from './fixtures/kitty-accessory-placements.json';

import { getStageImage, YOUNG_SCALE } from '@/components/pet-placeholder';
import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';
import { ACCESSORY_PLACEMENT_OVERRIDES, ACCESSORY_PROFILES, PROFILE_STAGES, adaptPlacement, headWidthInBox, pictureToBox, type ProfileStage } from '@/utils/pet-accessory-profiles';
import { KITTY_YOUNG_SCALE, kittyPlacement, resolveAccessoryPlacement } from '@/utils/pet-accessory-resolve';
import { NEW_SPECIES_ART } from '@/utils/pet-species-art.generated';
import { SPECIES_IDS, type SpeciesId } from '@/utils/pet-species';

// Species accessories: the kitty's finished placements must not move, and the five newer animals get them carried over by their head/neck profiles.

const NEW: SpeciesId[] = SPECIES_IDS.filter((s) => s !== 'cat');
const ALL_ART_IDS = Object.keys(PET_ACCESSORY_ART);
const IDS = ALL_ART_IDS.filter((id) => PET_ACCESSORY_ART[id].slot !== 'neckBandana'); // hats and bows: the only accessories in the game
const pct = (s: string | undefined) => (s === undefined ? 0 : parseFloat(s));

describe('the kitty keeps every finished placement exactly', () => {
  test('all 204 placements that existed (every bow and every hat, four stages) are identical to the saved reference', () => {
    let checked = 0;
    for (const id of IDS) {
      for (const stage of PROFILE_STAGES) {
        const before = (golden as Record<string, Record<string, unknown>>)[id][stage];
        if (before === null) continue;
        expect([id, stage, resolveAccessoryPlacement('cat', stage, id)?.placement]).toEqual([id, stage, before]);
        checked += 1;
      }
    }
    expect(checked).toBe(204);
  });

  test('bandanas are not part of the game: no placement for any animal at any stage, and no accessory the game offers lacks one', () => {
    const bandanas = ALL_ART_IDS.filter((id) => PET_ACCESSORY_ART[id].slot === 'neckBandana');
    expect(bandanas).toHaveLength(12); // the artwork stays in the project
    for (const id of bandanas) for (const species of ['cat', ...NEW] as const) for (const stage of PROFILE_STAGES) expect(resolveAccessoryPlacement(species, stage, id)).toBeUndefined();
    for (const id of IDS) for (const stage of PROFILE_STAGES) expect(resolveAccessoryPlacement('cat', stage, id)).toBeDefined();
  });

  test('a kitty with no species, the Egg, and an unknown accessory behave as before', () => {
    expect(resolveAccessoryPlacement(undefined, 'Baby', 'bow-1')).toEqual(resolveAccessoryPlacement('cat', 'Baby', 'bow-1'));
    expect(resolveAccessoryPlacement('cat', 'Egg', 'bow-1')).toBeDefined(); // unchanged kitty rule (screens pass no accessories for an Egg)
    expect(resolveAccessoryPlacement('duck', 'Baby', 'no-such-item')).toBeUndefined();
  });

  test('the Young scale used in the maths is the one the pet is really drawn with', () => {
    expect(KITTY_YOUNG_SCALE).toBe(YOUNG_SCALE);
  });
});

describe('the mapping', () => {
  const profile = ACCESSORY_PROFILES.cat.Baby;

  test('mapping a placement onto the SAME profile gives the same placement (all kitty placements, all stages)', () => {
    for (const id of IDS) for (const stage of PROFILE_STAGES) {
      const art = PET_ACCESSORY_ART[id];
      const p = kittyPlacement(art, stage);
      if (!p) continue;
      const side = { profile: ACCESSORY_PROFILES.cat[stage], scale: stage === 'Young' ? YOUNG_SCALE : 1 };
      const same = adaptPlacement(p, art.slot, art.cropWidth / art.cropHeight, side, side);
      expect([id, stage, pct(same.width)]).toEqual([id, stage, expect.closeTo(pct(p.width), 3)]);
      expect([id, stage, pct(same.marginTop)]).toEqual([id, stage, expect.closeTo(pct(p.marginTop), 3)]);
      expect([id, stage, pct(same.marginLeft)]).toEqual([id, stage, expect.closeTo(pct(p.marginLeft), 3)]);
      expect(same.rotate).toBe(p.rotate);
    }
  });

  test('a hand-worked case: a head half as wide, moved right and down, takes the hat half the size to the matching spot', () => {
    // square pictures, no body scale: the head is at (0.5, 0.5) and 0.4 wide on the reference, at (0.6, 0.7) and 0.2 wide on the other animal
    const ref = { aspect: 1, head: { x: 0.5, y: 0.5, w: 0.4 }, neck: { x: 0.5, y: 0.7 } };
    const other = { aspect: 1, head: { x: 0.6, y: 0.7, w: 0.2 }, neck: { x: 0.6, y: 0.9 } };
    // a hat 40% wide, 1:1, centred horizontally, top at 20%: its centre is (0.5, 0.4), i.e. 0.1 above the head centre
    const out = adaptPlacement({ width: '40%', marginTop: '20%', rotate: '5deg', scaleX: 1.1 }, 'headHat', 1, { profile: ref, scale: 1 }, { profile: other, scale: 1 });
    // ratio 0.5: width 20%; centre = (0.6, 0.7) + (0, -0.1) * 0.5 = (0.6, 0.65); top = 0.65 - 0.1 = 0.55; marginLeft = (0.6 - 0.5) * 2 = 0.2
    expect(out).toEqual({ width: '20%', marginTop: '55%', marginLeft: '20%', rotate: '5deg', scaleX: 1.1 });
  });

  test('a bow follows the NECK anchor, a hat follows the HEAD anchor', () => {
    const ref = { aspect: 1, head: { x: 0.5, y: 0.3, w: 0.4 }, neck: { x: 0.5, y: 0.6 } };
    const other = { aspect: 1, head: { x: 0.5, y: 0.3, w: 0.4 }, neck: { x: 0.5, y: 0.8 } }; // only the neck is lower
    const placement = { width: '20%', marginTop: '50%' } as const;
    const hat = adaptPlacement(placement, 'headHat', 1, { profile: ref, scale: 1 }, { profile: other, scale: 1 });
    const bow = adaptPlacement(placement, 'neckCollar', 1, { profile: ref, scale: 1 }, { profile: other, scale: 1 });
    expect(hat.marginTop).toBe('50%'); // same head: unchanged
    expect(bow.marginTop).toBe('70%'); // the neck is 0.2 lower: the bow moves down by 0.2
  });

  test('a picture is drawn contained and centred in the square box, and the kitty\'s Young body is scaled about the box centre', () => {
    expect(pictureToBox({ ...profile, aspect: 2 }, 0, 0, 1)).toEqual({ x: 0, y: 0.25 });
    expect(pictureToBox({ ...profile, aspect: 0.5 }, 1, 1, 1)).toEqual({ x: 0.75, y: 1 });
    expect(pictureToBox({ ...profile, aspect: 1 }, 1, 0.5, 1.21).x).toBeCloseTo(0.5 + 0.5 * 1.21, 6);
    expect(headWidthInBox({ ...profile, aspect: 2, head: { x: 0, y: 0, w: 0.5 } }, 1)).toBe(0.5);
  });
});

describe('every animal, every stage, every accessory', () => {
  test('all 51 hats and bows resolve for the five newer animals at the four stages, drawn over their own pictures with sane numbers', () => {
    let n = 0;
    for (const species of NEW) for (const stage of PROFILE_STAGES) for (const id of IDS) {
      const r = resolveAccessoryPlacement(species, stage, id);
      expect([species, stage, id, !!r]).toEqual([species, stage, id, true]);
      const w = pct(r!.placement.width);
      const cx = 50 + pct(r!.placement.marginLeft) / 2;
      const kittyWidth = pct(resolveAccessoryPlacement('cat', stage, id)!.placement.width);
      expect([species, stage, id, w / kittyWidth > 0.5 && w / kittyWidth < 1.7]).toEqual([species, stage, id, true]); // a similar size to the kitty's, never absurd
      expect([species, stage, id, cx > -20 && cx < 120, pct(r!.placement.marginTop) > -70 && pct(r!.placement.marginTop) < 130]).toEqual([species, stage, id, true, true]);
      n += 1;
    }
    expect(n).toBe(5 * 4 * 51);
  });

  test('without a final hand-tuned placement, the kitty\'s rotation, stretch and squash come across unchanged', () => {
    for (const species of NEW) for (const stage of PROFILE_STAGES) for (const id of IDS) {
      if (ACCESSORY_PLACEMENT_OVERRIDES[species]?.[stage]?.[id]) continue; // hand-tuned: its own numbers
      const k = resolveAccessoryPlacement('cat', stage, id)!.placement;
      const o = resolveAccessoryPlacement(species, stage, id)!.placement;
      expect([species, stage, id, o.rotate, o.scaleX, o.scaleY]).toEqual([species, stage, id, k.rotate, k.scaleX, k.scaleY]);
    }
  });

  test('the Egg wears nothing on a newer animal', () => {
    for (const species of NEW) for (const id of IDS) expect([species, id, resolveAccessoryPlacement(species, 'Egg', id)]).toEqual([species, id, undefined]);
  });

  test('an individual override replaces the derived placement for that accessory, animal and stage only', () => {
    const fix = { width: '33%', marginTop: '12%' } as const;
    const saved = ACCESSORY_PLACEMENT_OVERRIDES.panda;
    ACCESSORY_PLACEMENT_OVERRIDES.panda = { Adult: { 'hat-1': fix } };
    try {
      expect(resolveAccessoryPlacement('panda', 'Adult', 'hat-1')!.placement).toEqual(fix);
      expect(resolveAccessoryPlacement('panda', 'Young', 'hat-1')!.placement).not.toEqual(fix);
      expect(resolveAccessoryPlacement('duck', 'Adult', 'hat-1')!.placement).not.toEqual(fix);
      expect(resolveAccessoryPlacement('panda', 'Adult', 'hat-2')!.placement).not.toEqual(fix);
    } finally {
      ACCESSORY_PLACEMENT_OVERRIDES.panda = saved;
    }
  });

  test('the final hand-tuned placements are applied exactly as written and are never recalculated', () => {
    const at = (sp: SpeciesId, st: ProfileStage, id: string) => resolveAccessoryPlacement(sp, st, id)!.placement;
    expect(at('shiba', 'Hatchling', 'bow-1')).toEqual({ width: '35.0208%', marginTop: '65.9782%', marginLeft: '-14.62%' });
    expect(at('shiba', 'Adult', 'hat-1')).toEqual({ width: '77.2763%', marginTop: '-15.5921%', marginLeft: '0.36%', rotate: '12deg', scaleX: 0.95 });
    expect(at('turtle', 'Adult', 'hat-12')).toEqual({ width: '44.6774%', marginTop: '-27.3228%', marginLeft: '15.3865%', rotate: '17deg' });
    expect(at('panda', 'Hatchling', 'hat2-6')).toEqual({ width: '82.7832%', marginTop: '4.4068%', marginLeft: '10.24%', rotate: '17deg', scaleX: 1.0584, scaleY: 1.06 });
    expect(at('rat', 'Adult', 'hat2-9')).toEqual({ width: '77.1387%', marginTop: '-27.4657%', marginLeft: '8.403%', rotate: '20deg', scaleX: 1.0371 });
    expect(at('duck', 'Baby', 'hat2-6')).toEqual({ width: '65.4089%', marginTop: '0.4469%', marginLeft: '-1.1805%', rotate: '1deg', scaleX: 1.1801, scaleY: 1.18 });
    expect(at('duck', 'Young', 'hat2-3')).toEqual({ width: '90.2178%', marginTop: '-15.5137%', marginLeft: '24.0756%', rotate: '19deg', scaleX: 1.2145 });
    // anything with no final entry keeps the carried-over placement; the table holds hats and bows only
    expect(ACCESSORY_PLACEMENT_OVERRIDES.duck?.Hatchling?.['bow-1']).toBeUndefined();
    for (const stages of Object.values(ACCESSORY_PLACEMENT_OVERRIDES)) for (const items of Object.values(stages ?? {})) for (const id of Object.keys(items)) expect(PET_ACCESSORY_ART[id].slot).not.toBe('neckBandana');
    expect(Object.values(ACCESSORY_PLACEMENT_OVERRIDES).flatMap((s) => Object.values(s ?? {}).flatMap((i) => Object.keys(i))).length).toBe(969);
  });

  test('the profile numbers are fractions and agree with the real pictures\' proportions', () => {
    for (const species of SPECIES_IDS) for (const stage of PROFILE_STAGES as readonly ProfileStage[]) {
      const pr = ACCESSORY_PROFILES[species][stage];
      for (const v of [pr.head.x, pr.head.y, pr.neck.x, pr.neck.y]) expect([species, stage, v >= 0 && v <= 1]).toEqual([species, stage, true]);
      expect([species, stage, pr.head.w > 0.3 && pr.head.w < 0.9, pr.neck.y > pr.head.y]).toEqual([species, stage, true, true]);
      const real = species === 'cat' ? getStageImage(stage, false, false, 'cat').aspectRatio : NEW_SPECIES_ART[species as Exclude<SpeciesId, 'cat'>][stage].width / NEW_SPECIES_ART[species as Exclude<SpeciesId, 'cat'>][stage].height;
      expect([species, stage, pr.aspect]).toEqual([species, stage, expect.closeTo(real, 2)]);
    }
  });
});
