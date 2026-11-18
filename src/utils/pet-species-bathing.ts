import { BATHING_STEP_COUNTS, type BathingStep } from '@/utils/bathing-stage-art';
import { SPECIES_BATHING_ART, SPECIES_BATHING_REFERENCE, type BathingSpeciesId } from '@/utils/pet-species-bathing.generated';
import type { SpeciesId } from '@/utils/pet-species';
import type { RoomPetStage } from '@/utils/room-pet-art';

// Bathing pictures for the five newer animals (Shiba Inu, Turtle, Panda, Rat, Duck). The kitty keeps its own, completely separate bathing art and
// behaviour in @/utils/bathing-stage-art.ts, which this file never changes.
//
// Every phase (Soap, Rinse, Blow Dry) has 5 frames, played 1 to 5: Soap goes from a dirty animal with a little foam to one covered in bubbles; Rinse
// from covered to nearly clean and damp; Dry from wet to fluffy and dry. Frame 5 of Dry is the completed clean look (held for 30 minutes after a bath,
// exactly like the kitty's). The pictures were cut from the delivered sheets by scripts/split-bathing-sheets.js; the four poses on a sheet are, left to
// right, Hatchling, Baby, Young and Adult (the same order as their growth pictures, so no stage swap is needed).

export function hasSpeciesBathingArt(species: SpeciesId): species is BathingSpeciesId {
  return species !== 'cat' && species in SPECIES_BATHING_ART;
}

// How many numbered pictures each phase has for this animal: 5 / 5 / 5 for the newer animals, and the kitty's own 4 / 5 / 5 (its fifth Soap target keeps
// its fourth picture).
export function bathingStepCounts(species: SpeciesId): Record<BathingStep, number> {
  return hasSpeciesBathingArt(species) ? { soap: 5, rinse: 5, dry: 5 } : BATHING_STEP_COUNTS;
}

export type SpeciesBathingFrame = {
  source: number;
  width: number;
  height: number;
  // The animal's largest picture at this stage over all 15 frames (bubbles make it bigger than the pet).
  referenceWidth: number;
  referenceHeight: number;
  // Its clean Dry pose (frame 5) at this stage: just the pet, no bubbles.
  cleanWidth: number;
  cleanHeight: number;
};

export function getSpeciesBathingFrame(species: BathingSpeciesId, step: BathingStep, stepNumber: number, stage: RoomPetStage): SpeciesBathingFrame {
  const frame = Math.min(5, Math.max(1, Math.round(stepNumber)));
  const picture = SPECIES_BATHING_ART[species][step][frame][stage];
  const reference = SPECIES_BATHING_REFERENCE[species][stage];
  const clean = SPECIES_BATHING_ART[species].dry[5][stage];
  return { source: picture.source, width: picture.width, height: picture.height, referenceWidth: reference.width, referenceHeight: reference.height, cleanWidth: clean.width, cleanHeight: clean.height };
}

// ---- size ----
// Every frame of a bath is drawn at ONE scale, so the pet keeps one size from the first Soap frame to the clean pose (only the bubbles grow). That scale is
//   min( allowance x (the scale that fits the biggest frame into the box),  the scale that fits the clean pose into the box ).
// The first term lets the bubbles reach a little PAST the box (the pet itself is then bigger than if the biggest bubble pile had to fit inside it); the
// second never makes the pet bigger than its clean pose would be in a box of that size, so it can't end up bigger than its normal picture.
//
// How far the bubbles may reach past the box is limited by the bathing tool buttons just above it, measured on real screens: about 29-36% of the box is
// free above it on a phone held upright (so 1.2 is safe), only about 7% (12 px) on a short landscape phone (667 x 375, 800 x 360, 915 x 412: 1.02, which keeps about 8-9 px clear of the buttons) and about
// 11% on a larger landscape window (1280 x 720: 1.1). The pet stays anchored at the bottom centre, so extra size only ever grows upward and sideways.
export const BATH_OVERFLOW_PORTRAIT = 1.2;
export const BATH_OVERFLOW_LANDSCAPE = 1.1;
export const BATH_OVERFLOW_SHORT_LANDSCAPE = 1.02;

export function bathOverflowAllowance(windowWidth: number, windowHeight: number): number {
  if (windowWidth <= windowHeight) return BATH_OVERFLOW_PORTRAIT;
  return windowHeight < 560 ? BATH_OVERFLOW_SHORT_LANDSCAPE : BATH_OVERFLOW_LANDSCAPE;
}

// mode 'bath': the scale above (the Bathroom, every frame including the clean pose that follows a bath). mode 'clean': just the clean pose fitted to the
// box, like a normal picture (Home, where there are no tool buttons and no bubbles).
export function speciesBathingScale(frame: SpeciesBathingFrame, boxWidth: number, boxHeight: number, allowance: number, mode: 'bath' | 'clean' = 'bath'): number {
  const cleanFit = Math.min(boxWidth / frame.cleanWidth, boxHeight / frame.cleanHeight);
  if (mode === 'clean') return cleanFit;
  const referenceFit = Math.min(boxWidth / frame.referenceWidth, boxHeight / frame.referenceHeight);
  return Math.min(allowance * referenceFit, cleanFit);
}
