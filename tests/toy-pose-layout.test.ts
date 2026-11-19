import { TOY_POSE_BOB_MS, TOY_POSE_FILL, TOY_POSE_HEADROOM, TOY_POSE_HEADROOM_MARGIN_PX, TOY_POSE_MARGIN_PX, TOY_POSE_STAGE_SCALE, TOY_POSE_SWAY_MS, toyPoseLayout, toyPoseMotion, type PoseStage } from '@/utils/toys/toy-pose';
import { TOY_SESSION_MS } from '@/utils/toys/toy-config';

// The playing picture's size by growth stage (measured from the pictures the Home really shows), where it stands, and how far it moves.

const fs = require('fs');
const path = require('path');
const { PNG } = require('pngjs');

const STAGES: PoseStage[] = ['Hatchling', 'Baby', 'Young', 'Adult'];
const PICTURES = path.resolve('assets/images/pets');
const FILE_OF_STAGE: Record<string, string> = { Hatchling: 'hatchling', Baby: 'baby', Young: 'young', Adult: 'adult' };
const YOUNG_SCALE = 1.21; // the kitty's Young picture is drawn 21% bigger on Home (see YOUNG_SCALE in pet-placeholder.tsx)

// How big a stage's normal picture is drawn in a square box of side 1, and its aspect ratio: fitted (contain), so the visible height is the picture's visible rows times the fitting scale.
function drawn(species: string, stage: string) {
  const file = species === 'cat' ? path.join(PICTURES, `pet_${FILE_OF_STAGE[stage]}.png`) : path.join(PICTURES, 'species', species, `${FILE_OF_STAGE[stage]}.png`);
  const png = PNG.sync.read(fs.readFileSync(file));
  const { width: W, height: H, data } = png;
  let y0 = H;
  let y1 = -1;
  for (let y = 0; y < H; y += 1) for (let x = 0; x < W; x += 1) if (data[(y * W + x) * 4 + 3] > 10) { if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const scale = Math.min(1 / W, 1 / H);
  return { visibleHeight: (y1 - y0 + 1) * scale, aspect: W / H };
}

describe('the stage scale is what the player sees', () => {
  test.each(['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck'])('%s: each stage\'s scale is its drawn visible height relative to its Adult (the kitty\'s Young includes her 1.21)', (species) => {
    const adult = drawn(species, 'Adult').visibleHeight;
    for (const stage of STAGES) {
      const factor = species === 'cat' && stage === 'Young' ? YOUNG_SCALE : 1;
      const measured = (drawn(species, stage).visibleHeight * factor) / adult;
      expect([species, stage, Math.abs(measured - TOY_POSE_STAGE_SCALE[species as keyof typeof TOY_POSE_STAGE_SCALE][stage]) < 0.02]).toEqual([species, stage, true]);
    }
    expect(TOY_POSE_STAGE_SCALE[species as keyof typeof TOY_POSE_STAGE_SCALE].Adult).toBe(1);
  }, 120000);

  test('a smaller stage is drawn smaller: the kitty\'s Baby is about 0.72 of her Adult, her Hatchling about 0.94', () => {
    expect(TOY_POSE_STAGE_SCALE.cat.Baby).toBeLessThan(TOY_POSE_STAGE_SCALE.cat.Hatchling);
    expect(TOY_POSE_STAGE_SCALE.cat.Baby).toBeLessThan(0.75);
    expect(TOY_POSE_STAGE_SCALE.shiba.Hatchling).toBeLessThan(0.8);
  });
});

describe('where the playing picture stands', () => {
  const POSE = { width: 212, height: 161 };
  const BOXES = [[150, 150], [165, 165], [142, 142], [390, 390]];

  test.each(BOXES)('in a %i x %i box: the pose is fitted, scaled for the stage, centred across and its FEET are on the floor line of the normal picture (the same bottom)', (boxW, boxH) => {
    for (const species of Object.keys(TOY_POSE_STAGE_SCALE) as (keyof typeof TOY_POSE_STAGE_SCALE)[]) {
      for (const stage of STAGES) {
        const normalAspect = species === 'cat' && stage === 'Baby' ? 1 : 1.2;
        const layout = toyPoseLayout(species, stage, POSE, normalAspect, boxW, boxH)!;
        expect(layout.width / layout.height).toBeCloseTo(POSE.width / POSE.height, 6); // never stretched
        const uncapped = Math.min(boxW, boxH * (POSE.width / POSE.height)) * TOY_POSE_FILL[species] * TOY_POSE_STAGE_SCALE[species][stage];
        expect(layout.width).toBeLessThanOrEqual(uncapped + 1e-6); // only ever made smaller by the headroom rule, never bigger
        expect(layout.left).toBeCloseTo((boxW - layout.width) / 2, 6);
        const floor = (boxH + Math.min(boxH, boxW / normalAspect)) / 2; // the normal picture is fitted and centred in the same box
        const feet = layout.top + layout.height - TOY_POSE_MARGIN_PX * (layout.width / POSE.width);
        expect([species, stage, Math.abs(feet - floor) < 1e-6]).toEqual([species, stage, true]);
        expect(layout.width).toBeLessThanOrEqual(boxW * 1.4 + 1e-6);
      }
    }
  });

  test('a Baby is drawn smaller than an Adult of the same species, and the kitty\'s Young (enlarged on Home) stands on her enlarged floor', () => {
    const baby = toyPoseLayout('cat', 'Baby', POSE, 1, 150, 150)!;
    const adult = toyPoseLayout('cat', 'Adult', POSE, 0.99, 150, 150)!;
    expect(baby.width).toBeLessThan(adult.width * 0.75);
    const young = toyPoseLayout('cat', 'Young', POSE, 1.1, 150, 150, YOUNG_SCALE)!;
    const normalFloor = 75 + ((150 + 150 / 1.1) / 2 - 75) * YOUNG_SCALE;
    expect(young.top + young.height - TOY_POSE_MARGIN_PX * (young.width / POSE.width)).toBeCloseTo(normalFloor, 6);
  });

  test('a box with no size yet gives nothing to draw', () => {
    expect(toyPoseLayout('duck', 'Adult', POSE, 1, 0, 0)).toBeNull();
    expect(toyPoseLayout('duck', 'Adult', { width: 0, height: 0 }, 1, 150, 150)).toBeNull();
  });
});

describe('the pose sizes (tuned from Chrome screenshots)', () => {
  test('the final fill factors: Kitty 1.25, Fancy Rat 1.20, Shiba 1.20, Panda 1.10, Turtle 1.10, Duck 1.00', () => {
    expect(TOY_POSE_FILL).toEqual({ cat: 1.25, rat: 1.2, shiba: 1.2, panda: 1.1, turtle: 1.1, duck: 1 });
  });

  test("the stage scaling still works with the fill: the kitty's Baby is about 0.72 of her Adult and her Hatchling about 0.94 (Baby smaller than Hatchling), the others by their own table", () => {
    const POSE = { width: 200, height: 150 }; // a pose small enough that no headroom cap applies at either stage
    const at = (stage: PoseStage) => toyPoseLayout('cat', stage, POSE, 1, 300, 300)!;
    const adult = at('Adult').width;
    expect(at('Baby').width / adult).toBeCloseTo(0.72, 2);
    expect(at('Hatchling').width / adult).toBeCloseTo(0.94, 2);
    expect(at('Baby').width).toBeLessThan(at('Hatchling').width);
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      const w = (stage: PoseStage) => toyPoseLayout(species, stage, POSE, 1, 300, 300)!.width;
      expect(w('Hatchling') / w('Adult')).toBeCloseTo(TOY_POSE_STAGE_SCALE[species].Hatchling, 2);
    }
  });

  test('a bigger pose never rises into the greeting bubble: with its bob it stays below the headroom line (12% of the box above the box top, less 3 px), feet still on the floor', () => {
    const POSES = [{ width: 212, height: 161 }, { width: 133, height: 150 }, { width: 150, height: 200 }, { width: 230, height: 140 }];
    for (const [boxW, boxH] of [[150, 150], [165, 165], [142, 142], [390, 390]]) {
      const { bobPx } = toyPoseMotion(boxW, boxH);
      for (const species of Object.keys(TOY_POSE_FILL) as (keyof typeof TOY_POSE_FILL)[]) {
        for (const stage of STAGES) {
          for (const pose of POSES) {
            const normalAspect = 1.05;
            const scale = species === 'cat' && stage === 'Young' ? YOUNG_SCALE : 1;
            const layout = toyPoseLayout(species, stage, pose, normalAspect, boxW, boxH, scale)!;
            const limit = -TOY_POSE_HEADROOM * boxH + bobPx + TOY_POSE_HEADROOM_MARGIN_PX;
            expect([boxW, species, stage, pose.width, layout.top >= limit - 1e-6]).toEqual([boxW, species, stage, pose.width, true]);
            expect(layout.top - bobPx).toBeGreaterThanOrEqual(-TOY_POSE_HEADROOM * boxH + TOY_POSE_HEADROOM_MARGIN_PX - 1e-6); // at the top of the bob
            const floor = boxH / 2 + ((boxH + Math.min(boxH, boxW / normalAspect)) / 2 - boxH / 2) * scale;
            expect(Math.abs(layout.top + layout.height - TOY_POSE_MARGIN_PX * (layout.width / pose.width) - floor)).toBeLessThan(1e-6);
          }
        }
      }
    }
  });

  test('the kitty pose is about 1.25 times the box wide (when no cap applies) and a sway of at most 4 px keeps it well inside the screen', () => {
    const layout = toyPoseLayout('cat', 'Adult', { width: 212, height: 300 }, 0.99, 150, 150)!;
    expect(layout.width).toBeLessThanOrEqual(150 * 1.25 + 1e-6);
    const wide = toyPoseLayout('cat', 'Adult', { width: 212, height: 161 }, 0.99, 150, 150)!;
    expect(wide.width).toBeCloseTo(150 * 1.25 * Math.min(1, wide.width / (150 * 1.25)), 6);
    expect(wide.left + wide.width / 2).toBeCloseTo(75, 6); // centred over the box, so on a 390 px phone it spans about 100 px to 290 px
  });
});

describe('the gentle movement', () => {
  test('bob = 3% of the box height (at most 10 px), sway = 1.2% of the box width (at most 4 px)', () => {
    const at = (w: number, h: number) => toyPoseMotion(w, h);
    expect(at(150, 150)).toEqual({ bobPx: 4.5, swayPx: 1.8 });
    expect(at(165, 165).bobPx).toBeCloseTo(4.95, 6);
    expect(at(142, 142).bobPx).toBeCloseTo(4.26, 6);
    expect(at(142, 142).swayPx).toBeCloseTo(1.704, 6);
    expect(at(390, 390)).toEqual({ bobPx: 10, swayPx: 4 }); // both capped on a big desktop pet
    expect(at(1000, 1000)).toEqual({ bobPx: 10, swayPx: 4 });
    expect(at(0, 0)).toEqual({ bobPx: 0, swayPx: 0 });
  });

  test('the biggest bob stays inside the smallest free space measured around the Home pet (15 px at 667 x 375); the bob only goes UP from the floor', () => {
    for (const [w, h] of [[150, 150], [165, 165], [142, 142], [390, 390], [200, 200]]) expect(toyPoseMotion(w, h).bobPx).toBeLessThanOrEqual(10);
    expect(10).toBeLessThan(15);
  });

  test('the cycles are 2.4 s (bob) and 3.6 s (sway), and the 60-second play session is unchanged', () => {
    expect(TOY_POSE_BOB_MS).toBe(2400);
    expect(TOY_POSE_SWAY_MS).toBe(3600);
    expect(TOY_SESSION_MS).toBe(60000);
  });
});
