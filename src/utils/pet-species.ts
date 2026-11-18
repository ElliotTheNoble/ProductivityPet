import { NEW_SPECIES_ART } from '@/utils/pet-species-art.generated';
import { SPECIES_DIRTY_ART } from '@/utils/pet-species-dirty.generated';
import type { PetStage } from '@/utils/pet-stage';
import type { StringKey } from '@/i18n';

// The animals a player can adopt. The kitty ('cat') is the original pet and keeps ALL of its existing artwork and behaviour; the five newer animals
// each have four growth pictures (left to right on their sheet = Hatchling, Baby, Young, Adult, see scripts/split-pet-sheets.js) and share the kitty's
// Egg picture. The growth stages and their requirements are the same for every animal.
//
// A pet's species is the optional `species` field of its record (@/utils/pet-lifecycle-core.ts). A missing or unknown value ALWAYS means the kitty, so
// every pet saved so far is unchanged and a record from a newer version can never crash an older one.
//
// What a newer animal does NOT have yet (later phases): species-specific accessories, Sick / Critical pictures, room activity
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

// The picture of a NEWER animal at a stage, or null for the kitty (its own art tables are used) and for the Egg (shared by everyone).
export function getSpeciesStagePicture(species: SpeciesId, stage: PetStage): { source: number; aspectRatio: number } | null {
  if (species === 'cat' || stage === 'Egg') return null;
  const picture = NEW_SPECIES_ART[species][stage as StageKey];
  return { source: picture.source, aspectRatio: picture.width / picture.height };
}
