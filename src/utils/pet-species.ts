import { NEW_SPECIES_ART } from '@/utils/pet-species-art.generated';
import { SPECIES_DIRTY_ART } from '@/utils/pet-species-dirty.generated';
import { SPECIES_ACTIVITY_ART, type ActivityId } from '@/utils/pet-species-activities.generated';
import { SPECIES_HEALTH_ART } from '@/utils/pet-species-health.generated';
import type { PetStage } from '@/utils/pet-stage';
import type { StringKey } from '@/i18n';

// The animals a player can adopt. The kitty ('cat') is the original pet and keeps ALL of its existing artwork and behaviour; the five newer animals
// each have four growth pictures (left to right on their sheet = Hatchling, Baby, Young, Adult, see scripts/split-pet-sheets.js) and share the kitty's
// Egg picture. The growth stages and their requirements are the same for every animal.
//
// A pet's species is the optional `species` field of its record (@/utils/pet-lifecycle-core.ts). A missing or unknown value ALWAYS means the kitty, so
// every pet saved so far is unchanged and a record from a newer version can never crash an older one.
//
// What a newer animal does NOT have yet (later phases): species-specific accessories, room activity
// pictures, a Shop banner and Pawadise art. Until then those places show its normal picture (or nothing), never the kitty's.

export type SpeciesId = 'cat' | 'shiba' | 'turtle' | 'panda' | 'rat' | 'duck';

// The order they are offered in when adopting.
export const SPECIES_IDS: readonly SpeciesId[] = ['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck'];

export const DEFAULT_SPECIES: SpeciesId = 'cat';

export function isSpeciesId(value: unknown): value is SpeciesId {
  return typeof value === 'string' && (SPECIES_IDS as readonly string[]).includes(value);
}

// The species of a pet record (or of a bare species value); anything unknown is the kitty.
export function speciesOf(pet: { species?: string | null } | string | null | undefined): SpeciesId {
  const value = typeof pet === 'string' ? pet : pet?.species;
  return isSpeciesId(value) ? value : DEFAULT_SPECIES;
}

export const SPECIES_NAME_KEYS: Record<SpeciesId, StringKey> = {
  cat: 'speciesNameCat',
  shiba: 'speciesNameShiba',
  turtle: 'speciesNameTurtle',
  panda: 'speciesNamePanda',
  rat: 'speciesNameRat',
  duck: 'speciesNameDuck',
};

// The default name of an unnamed pet: "Kitty 1", "Shiba 1", ... ({n} counts the pets of the SAME species, oldest first, so adopting another animal
// never renumbers an existing kitty).
export const SPECIES_LABEL_KEYS: Record<SpeciesId, StringKey> = {
  cat: 'petLabelKitty',
  shiba: 'petLabelShiba',
  turtle: 'petLabelTurtle',
  panda: 'petLabelPanda',
  rat: 'petLabelRat',
  duck: 'petLabelDuck',
};

type StageKey = 'Hatchling' | 'Baby' | 'Young' | 'Adult';

// The Dirty picture of a NEWER animal at a stage (cut by scripts/split-dirty-sheets.js from its own Dirty sheet), or null for the kitty (its own Dirty
// pictures are used) and for the Egg (never dirty).
export function getSpeciesDirtyPicture(species: SpeciesId, stage: PetStage): { source: number; aspectRatio: number } | null {
  if (species === 'cat' || stage === 'Egg') return null;
  const picture = SPECIES_DIRTY_ART[species][stage as StageKey];
  return { source: picture.source, aspectRatio: picture.width / picture.height };
}

// The Sick or Critical picture of a NEWER animal at a stage (cut by scripts/split-health-sheets.js, with its swirl, motion marks and squiggles), or null for the
// kitty (its own pictures in @/utils/pet-health-art.ts are used), for the Egg (it cannot get sick) and for any other state.
export function getSpeciesHealthPicture(
  species: SpeciesId,
  stage: PetStage,
  healthState: 'healthy' | 'sick' | 'critical' | 'deceased' | undefined
): { source: number; aspectRatio: number } | null {
  if (species === 'cat' || stage === 'Egg' || (healthState !== 'sick' && healthState !== 'critical')) return null;
  const picture = SPECIES_HEALTH_ART[species][healthState][stage as StageKey];
  return { source: picture.source, aspectRatio: picture.width / picture.height };
}

// Which room shows which activity (the kitty's rooms use the same pairing in @/utils/room-pet-art.ts): Study Room studies, Gym works out, Bedroom sleeps, Kitchen cleans.
const ROOM_ACTIVITY: Record<string, ActivityId | undefined> = { 'study-room': 'study', gym: 'gym', bedroom: 'sleeping', kitchen: 'cleaning' };

// The room-activity picture of a NEWER animal at a stage (cut by scripts/split-activity-sheets.js from its own activity sheets), or null for the kitty (its own crops in
// @/utils/room-pet-art.ts are used), for the Egg (shared picture), and for the Living Room / Bathroom (no activity picture: they keep what they show).
export function getSpeciesActivityPicture(species: SpeciesId, roomSlug: string, stage: PetStage): { source: number; aspectRatio: number } | null {
  const activity = ROOM_ACTIVITY[roomSlug];
  if (species === 'cat' || stage === 'Egg' || !activity) return null;
  const picture = SPECIES_ACTIVITY_ART[species][activity][stage as StageKey];
  return { source: picture.source, aspectRatio: picture.width / picture.height };
}

// The sweeping Baby picture is tall (the broom reaches down to the floor), and the Kitchen's pet box sits low on a phone held sideways: without a lift its broom head and dust
// clouds ran about 25 px past the bottom of a 915 x 412 screen. So in landscape only, and only for the newer animals' Baby picture in the Kitchen, it is drawn this many
// pixels higher. Portrait, the kitty, the other stages and the other rooms are not moved. (Measured in Chrome: bottom at +28 px before, so about 2 px above the screen after.)
export const KITCHEN_BABY_LANDSCAPE_LIFT_PX = 30;
export function speciesActivityLiftPx(species: SpeciesId, roomSlug: string, stage: PetStage, isLandscape: boolean): number {
  return species !== 'cat' && isLandscape && roomSlug === 'kitchen' && stage === 'Baby' ? KITCHEN_BABY_LANDSCAPE_LIFT_PX : 0;
}

// How many pixels to move a Sick / Critical or room-activity picture DOWN (negative = up) so that it stands on the same floor line as the animal's normal picture. Both are
// fitted into the same box and centred, so a lying-down Critical animal would otherwise float above the floor. The result is limited so the picture never
// leaves its box (nothing is cut off).
export function speciesFloorShift(species: SpeciesId, stage: PetStage, healthAspectRatio: number, boxWidth: number, boxHeight: number): number {
  const normal = getSpeciesStagePicture(species, stage);
  if (!normal || !(boxWidth > 0) || !(boxHeight > 0) || !(healthAspectRatio > 0)) return 0;
  const normalHeight = Math.min(boxHeight, boxWidth / normal.aspectRatio);
  const healthHeight = Math.min(boxHeight, boxWidth / healthAspectRatio);
  const room = (boxHeight - healthHeight) / 2;
  return Math.max(-room, Math.min(room, (normalHeight - healthHeight) / 2));
}

// The picture of a NEWER animal at a stage, or null for the kitty (its own art tables are used) and for the Egg (shared by everyone).
export function getSpeciesStagePicture(species: SpeciesId, stage: PetStage): { source: number; aspectRatio: number } | null {
  if (species === 'cat' || stage === 'Egg') return null;
  const picture = NEW_SPECIES_ART[species][stage as StageKey];
  return { source: picture.source, aspectRatio: picture.width / picture.height };
}
