import { FINAL_ACCESSORY_PLACEMENTS } from '@/utils/pet-accessory-final-placements';
import type { AccessoryPlacement, AccessorySlot } from '@/utils/pet-accessory-placement';
import type { SpeciesId } from '@/utils/pet-species';

// Where a worn accessory sits on each of the five newer animals, DERIVED from the kitty's finished placements (pet-accessory-placement.ts and the per-item
// overrides in pet-accessories.ts), which are never changed. Every animal is drawn in the same pose as the kitty at each growth stage (Hatchling, Baby, Young,
// Adult; the Egg is shared and wears nothing), so one accessory can be carried over by mapping the kitty's HEAD (hats) or NECK (bows, bandanas) onto the other
// animal's head or neck and scaling by the ratio of the head widths. Rotation, horizontal/vertical stretch and the accessory's own proportions are the kitty's,
// unchanged.
//
// A PROFILE describes ONE picture: its width/height ratio (the picture is drawn `contain`ed in the square pet box) and two anchors as fractions of the picture
// (x from the left, y from the top): the HEAD (centre of the face, and the width of the face from cheek to cheek, ears not counted) and the NECK (just below the
// chin, where a bow or bandana sits). The numbers were measured on the artwork; fix one by editing it here, or tune it live in the development preview.
//
// Anything a profile cannot get right (one hat on one animal at one stage) is fixed with ACCESSORY_PLACEMENT_OVERRIDES below, which replaces the derived placement
// for that single accessory/animal/stage.

export type ProfileStage = 'Hatchling' | 'Baby' | 'Young' | 'Adult';
export const PROFILE_STAGES: readonly ProfileStage[] = ['Hatchling', 'Baby', 'Young', 'Adult'];

export type AccessoryProfile = {
  /** the picture's width divided by its height */
  aspect: number;
  head: { x: number; y: number; w: number };
  neck: { x: number; y: number };
};

type Row = Record<ProfileStage, AccessoryProfile>;
const p = (aspect: number, hx: number, hy: number, hw: number, nx: number, ny: number): AccessoryProfile => ({ aspect, head: { x: hx, y: hy, w: hw }, neck: { x: nx, y: ny } });

export const ACCESSORY_PROFILES: Record<SpeciesId, Row> = {
  // The kitty is the reference. Its pictures are the ones the placements were tuned against (Hatchling shows the former Baby picture and vice versa: see
  // getArtworkStage in pet-stage.ts), listed here by the STAGE they appear at.
  cat: {
    Hatchling: p(540 / 540, 0.52, 0.7, 0.5, 0.5, 0.82),
    Baby: p(429 / 407, 0.48, 0.53, 0.67, 0.48, 0.77),
    Young: p(827 / 752, 0.31, 0.41, 0.54, 0.31, 0.59),
    Adult: p(769 / 780, 0.4, 0.33, 0.55, 0.4, 0.52),
  },
  shiba: {
    Hatchling: p(439 / 349, 0.47, 0.59, 0.64, 0.42, 0.73), // neck: moved left and up after review
    Baby: p(377 / 417, 0.49, 0.5, 0.67, 0.49, 0.68),
    Young: p(533 / 455, 0.31, 0.43, 0.5, 0.32, 0.59),
    Adult: p(487 / 519, 0.43, 0.36, 0.56, 0.43, 0.53),
  },
  turtle: {
    Hatchling: p(445 / 374, 0.44, 0.58, 0.59, 0.38, 0.74), // neck: moved left and up after review
    Baby: p(395 / 474, 0.505, 0.42, 0.675, 0.5, 0.65),
    Young: p(500 / 437, 0.35, 0.33, 0.49, 0.33, 0.6),
    Adult: p(463 / 456, 0.44, 0.32, 0.57, 0.4, 0.53),
  },
  panda: {
    Hatchling: p(394 / 345, 0.44, 0.58, 0.58, 0.44, 0.76),
    Baby: p(377 / 436, 0.48, 0.46, 0.65, 0.48, 0.66),
    Young: p(459 / 391, 0.33, 0.37, 0.48, 0.33, 0.59),
    Adult: p(422 / 414, 0.43, 0.35, 0.56, 0.43, 0.54),
  },
  rat: {
    Hatchling: p(460 / 377, 0.385, 0.59, 0.52, 0.39, 0.77),
    Baby: p(406 / 473, 0.505, 0.43, 0.6, 0.5, 0.6),
    Young: p(564 / 435, 0.25, 0.35, 0.43, 0.28, 0.57),
    Adult: p(473 / 460, 0.42, 0.33, 0.52, 0.42, 0.55),
  },
  duck: {
    Hatchling: p(438 / 396, 0.47, 0.57, 0.67, 0.41, 0.74), // neck: moved left and up after review
    Baby: p(413 / 502, 0.51, 0.45, 0.7, 0.51, 0.66),
    Young: p(507 / 504, 0.35, 0.33, 0.57, 0.33, 0.55),
    Adult: p(469 / 523, 0.43, 0.33, 0.6, 0.43, 0.55),
  },
};

/** The final, hand-tuned placements (pet-accessory-final-placements.ts): each replaces the derived placement of ONE accessory on ONE animal at ONE stage, exactly as written. */
export const ACCESSORY_PLACEMENT_OVERRIDES = FINAL_ACCESSORY_PLACEMENTS as Partial<Record<SpeciesId, Partial<Record<ProfileStage, Record<string, AccessoryPlacement>>>>>;

/** Live tuning for the development preview (fractions of the picture; `w` multiplies the head width). Never used outside the preview. */
export type ProfileTuning = { hx?: number; hy?: number; nx?: number; ny?: number; w?: number };

export const tunedProfile = (profile: AccessoryProfile, t?: ProfileTuning): AccessoryProfile =>
  t
    ? { aspect: profile.aspect, head: { x: profile.head.x + (t.hx ?? 0), y: profile.head.y + (t.hy ?? 0), w: profile.head.w * (t.w ?? 1) }, neck: { x: profile.neck.x + (t.nx ?? 0), y: profile.neck.y + (t.ny ?? 0) } }
    : profile;

// ----------------------------------------------------------------------------------------------------------------------------------------------- the mapping

const toNumber = (percent: string | undefined): number => (percent === undefined ? 0 : parseFloat(percent) / 100);
const round = (n: number) => Math.round(n * 10000) / 10000;
const asPercent = (n: number): `${number}%` => `${round(n * 100)}%`;

/** where a point of a picture (fractions of the picture) lands in the square pet box (box width = 1). `scale` is the extra body scale about the box centre (the kitty's Young). */
export function pictureToBox(profile: AccessoryProfile, u: number, v: number, scale: number): { x: number; y: number } {
  const dispW = Math.min(1, profile.aspect);
  const dispH = Math.min(1, 1 / profile.aspect);
  const x = (1 - dispW) / 2 + u * dispW;
  const y = (1 - dispH) / 2 + v * dispH;
  return { x: 0.5 + (x - 0.5) * scale, y: 0.5 + (y - 0.5) * scale };
}

/** the head's width in the pet box (box width = 1) */
export const headWidthInBox = (profile: AccessoryProfile, scale: number): number => profile.head.w * Math.min(1, profile.aspect) * scale;

/**
 * Carries one kitty placement over to another animal. `from` is the kitty's profile at the same stage (and its body scale, 1.21 for Young), `to` the animal's.
 * Hats follow the head, bows and bandanas follow the neck; the size follows the head widths. The accessory's centre keeps its offset from the anchor (in head
 * widths), so a hat tilted and pushed to one side on the kitty is tilted and pushed to the same side of the other animal's head.
 *
 * A placement is a width, a top margin and a left margin in percent of the box width, and the frame is centred in the box with its left margin counted in the
 * centring (so the margin moves the frame by half of it): the centre of the frame is at x = 0.5 + marginLeft / 2, the top at marginTop.
 */
export function adaptPlacement(
  placement: AccessoryPlacement,
  slot: AccessorySlot,
  aspect: number,
  from: { profile: AccessoryProfile; scale: number },
  to: { profile: AccessoryProfile; scale: number }
): AccessoryPlacement {
  const useHead = slot === 'headHat';
  const a = useHead ? from.profile.head : from.profile.neck;
  const b = useHead ? to.profile.head : to.profile.neck;
  const fromAnchor = pictureToBox(from.profile, a.x, a.y, from.scale);
  const toAnchor = pictureToBox(to.profile, b.x, b.y, to.scale);
  const ratio = headWidthInBox(to.profile, to.scale) / headWidthInBox(from.profile, from.scale);
  const width = toNumber(placement.width);
  const height = width / aspect;
  const cx = 0.5 + toNumber(placement.marginLeft) / 2;
  const cy = toNumber(placement.marginTop) + height / 2;
  const width2 = width * ratio;
  const height2 = width2 / aspect;
  const cx2 = toAnchor.x + (cx - fromAnchor.x) * ratio;
  const cy2 = toAnchor.y + (cy - fromAnchor.y) * ratio;
  const out: AccessoryPlacement = { width: asPercent(width2), marginTop: asPercent(cy2 - height2 / 2) };
  const marginLeft = (cx2 - 0.5) * 2;
  if (Math.abs(marginLeft) > 0.00005) out.marginLeft = asPercent(marginLeft);
  if (placement.rotate) out.rotate = placement.rotate;
  if (placement.scaleX !== undefined) out.scaleX = placement.scaleX;
  if (placement.scaleY !== undefined) out.scaleY = placement.scaleY;
  return out;
}
