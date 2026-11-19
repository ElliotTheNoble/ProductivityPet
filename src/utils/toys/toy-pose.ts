import type { SpeciesId } from '@/utils/pet-species';
import { TOY_POSES, type ToyArtSpeciesId, type ToyPoseArt } from './toy-art.generated';
import { getToy, isToyAvailable } from './toy-catalog';
import type { ToyDef } from './cat-toys';

// While a toy session runs (see @/utils/pet-toy-session.ts) Home shows the PET PLAYING WITH THAT TOY: one picture per toy (lossless WebP, cut from the species' *_playing.png sheet
// by scripts/split-toy-sheets.js) that replaces the pet's normal picture for the session, sized for the pet's growth stage, standing on the same floor line as its normal picture
// and moving gently (bob + sway). This file is the maths: which picture, how big, where, and how far it moves. Nothing here is saved.

// Each pose picture has this many empty pixels around its art (the script's margin).
export const TOY_POSE_MARGIN_PX = 4;

// The pose is first fitted (contain) into the pet's box like a normal picture, then multiplied by this animal's fill factor and by the stage's scale below. The poses show the pet with
// its toy in a small picture, so some animals look smaller in them than in their normal picture; the factor brings each close to its normal size (tuned from Chrome screenshots).
export const TOY_POSE_FILL: Record<SpeciesId, number> = { cat: 1.25, rat: 1.2, shiba: 1.2, panda: 1.1, turtle: 1.1, duck: 1 };

// A bigger pose must still stay clear of the greeting bubble above the pet. The smallest gap measured on Home (between the top of the pet's box and the bubble's bottom) is 12% of the box
// height (915 x 412 and 667 x 375); the pose may rise above the box top by that much, less the bob's rise and this margin. If it would go higher it is made smaller (feet stay put).
export const TOY_POSE_HEADROOM = 0.12;
export const TOY_POSE_HEADROOM_MARGIN_PX = 3;

export type PoseStage = 'Hatchling' | 'Baby' | 'Young' | 'Adult';

// How big the pet looks on screen at each stage relative to its Adult, measured from the pictures the Home shows (visible height as drawn in the box, so the way each picture is
// fitted is included; the kitty's Young also includes her own 1.21 enlargement). The playing picture is scaled by the same ratio, so a Baby does not suddenly look Adult-sized.
export const TOY_POSE_STAGE_SCALE: Record<SpeciesId, Record<PoseStage, number>> = {
  cat: { Hatchling: 0.94, Baby: 0.72, Young: 1.1, Adult: 1 },
  shiba: { Hatchling: 0.79, Baby: 1, Young: 0.85, Adult: 1 },
  turtle: { Hatchling: 0.85, Baby: 1.02, Young: 0.89, Adult: 1 },
  panda: { Hatchling: 0.89, Baby: 1.02, Young: 0.87, Adult: 1 },
  rat: { Hatchling: 0.84, Baby: 1.03, Young: 0.79, Adult: 1 },
  duck: { Hatchling: 0.9, Baby: 1, Young: 0.99, Adult: 1 },
};

// The toy's slot on its species' sheets (1-based, sheet order): the kitty's "r<row>c<col>" (6 columns), the others' plain number.
export function toySlot(toy: ToyDef): number {
  const cat = /^r(\d+)c(\d+)$/.exec(toy.artSlot);
  return cat ? (Number(cat[1]) - 1) * 6 + Number(cat[2]) : Number(toy.artSlot);
}

// The picture of a pet of `species` playing with this toy, or null (unknown toy, a toy of another species, or one with no pose yet).
export function getToyPose(toyId: string, species: string): (ToyPoseArt & { toy: ToyDef }) | null {
  const toy = getToy(toyId);
  if (!toy || toy.species !== species || !isToyAvailable(toy)) return null;
  const pose = TOY_POSES[toy.species as ToyArtSpeciesId]?.[toySlot(toy)];
  return pose ? { ...pose, toy } : null;
}

export type PoseLayout = { width: number; height: number; left: number; top: number };

// Where the pose goes inside the pet's box (boxWidth x boxHeight): fitted, scaled for the stage, centred across, and standing on the floor line of the pet's normal picture. That
// picture is fitted (contain) and centred in the same box, so its floor is at (box height + its drawn height) / 2; `normalScale` is the scale the normal picture is drawn with
// (the kitty's Young 1.21, otherwise 1), which moves that floor about the box's centre. The pose's own bottom margin is taken off so its feet, not its edge, are on the floor.
export function toyPoseLayout(species: SpeciesId, stage: PoseStage, pose: { width: number; height: number }, normalAspectRatio: number, boxWidth: number, boxHeight: number, normalScale = 1): PoseLayout | null {
  if (!(boxWidth > 0) || !(boxHeight > 0) || !(normalAspectRatio > 0) || !(pose.width > 0) || !(pose.height > 0)) return null;
  const aspect = pose.width / pose.height;
  const fitted = Math.min(boxWidth, boxHeight * aspect) * (TOY_POSE_FILL[species] ?? 1);
  let width = fitted * (TOY_POSE_STAGE_SCALE[species]?.[stage] ?? 1);
  let height = width / aspect;
  const normalHeight = Math.min(boxHeight, boxWidth / normalAspectRatio);
  const floor = boxHeight / 2 + ((boxHeight + normalHeight) / 2 - boxHeight / 2) * normalScale;
  // headroom: the pose (with its bob) never rises into the greeting bubble; if it would, scale it down about its feet
  const minTop = -TOY_POSE_HEADROOM * boxHeight + toyPoseMotion(boxWidth, boxHeight).bobPx + TOY_POSE_HEADROOM_MARGIN_PX;
  const marginRatio = TOY_POSE_MARGIN_PX / pose.width; // the pose's empty bottom margin, per px of width
  const topNow = floor + marginRatio * width - height;
  if (topNow < minTop) {
    const k = (floor - minTop) / (height - marginRatio * width);
    width *= k;
    height *= k;
  }
  return { width, height, left: (boxWidth - width) / 2, top: floor + marginRatio * width - height };
}

// The gentle movement. The picture rises from the floor by BOB (3% of the box height, at most 10 px) and comes back down, and sways side to side by SWAY (1.2% of the box width, at most
// 4 px). It never goes below the floor, and the biggest move (10 px) stays inside the smallest free space around the Home pet measured (15 px at 667 x 375).
export const TOY_POSE_BOB_MS = 2400;
export const TOY_POSE_SWAY_MS = 3600;
export function toyPoseMotion(boxWidth: number, boxHeight: number): { bobPx: number; swayPx: number } {
  return { bobPx: Math.min(10, Math.max(0, 0.03 * boxHeight)), swayPx: Math.min(4, Math.max(0, 0.012 * boxWidth)) };
}
