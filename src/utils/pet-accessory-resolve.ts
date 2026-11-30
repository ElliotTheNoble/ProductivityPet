import { DEV_ALLOW_UNOWNED_ACCESSORY_EQUIP, DEV_UNTUNED_HEADHAT_FALLBACK_PLACEMENT } from '@/utils/dev-flags';
import { PET_ACCESSORY_ART, type AccessoryArt } from '@/utils/pet-accessories';
import { getAccessoryPlacement, getPlacementStageForArtwork, type AccessoryPlacement } from '@/utils/pet-accessory-placement';
import { ACCESSORY_PLACEMENT_OVERRIDES, ACCESSORY_PROFILES, adaptPlacement, tunedProfile, type ProfileStage, type ProfileTuning } from '@/utils/pet-accessory-profiles';
import type { PetStage } from '@/utils/pet-stage';
import { DEFAULT_SPECIES, type SpeciesId } from '@/utils/pet-species';

// THE one place that decides where a worn accessory is drawn, for every animal, on every screen (Home and the rooms: pet-placeholder.tsx; Stats, the Shop's
// "Try It On", the album, Pawadise, the family bar: pet-avatar.tsx). Both read this, so an accessory can never sit differently on two screens.
//
//  - The KITTY keeps exactly the placements it always had (the per-item overrides, else the shared bow placement, else the development fallback for an untuned hat).
//  - The five newer animals get the kitty's placement for the same accessory and stage carried over by their head/neck profile (pet-accessory-profiles.ts), unless
//    ACCESSORY_PLACEMENT_OVERRIDES has an individual fix for that accessory/animal/stage.
//  - The Egg wears nothing on a newer animal (it is shared and has no head).
//  - Bandanas are not part of the game: they have no placement anywhere, so a bandana id (an old saved one) simply draws nothing.

/** the extra body scale the kitty's Young picture is drawn with on Home and in the portraits (YOUNG_SCALE in pet-placeholder.tsx; a test keeps them equal) */
export const KITTY_YOUNG_SCALE = 1.21;

/** what the KITTY shows for an accessory at a stage (the placement stage already follows the Hatchling/Baby artwork swap), or undefined when it shows nothing */
export function kittyPlacement(art: AccessoryArt, stage: PetStage): AccessoryPlacement | undefined {
  const placementStage = getPlacementStageForArtwork(stage);
  const own = art.placementOverrides?.home?.[placementStage];
  if (own) return own;
  if (art.slot === 'neckCollar') return getAccessoryPlacement('home', art.slot, placementStage);
  if (art.slot === 'neckBandana') return undefined;
  return DEV_ALLOW_UNOWNED_ACCESSORY_EQUIP && art.slot === 'headHat' ? DEV_UNTUNED_HEADHAT_FALLBACK_PLACEMENT : undefined;
}

/** where to draw this accessory on this animal at this stage, or undefined to draw nothing (unknown accessory, the Egg on a newer animal, nothing tuned yet) */
export function resolveAccessoryPlacement(
  species: SpeciesId | undefined,
  stage: PetStage,
  accessoryId: string,
  tuning?: ProfileTuning
): { art: AccessoryArt; placement: AccessoryPlacement } | undefined {
  const art = PET_ACCESSORY_ART[accessoryId];
  if (!art) return undefined;
  const kitty = kittyPlacement(art, stage);
  const animal = species ?? DEFAULT_SPECIES;
  if (animal === DEFAULT_SPECIES) return kitty ? { art, placement: kitty } : undefined;
  if (stage === 'Egg') return undefined;
  const profileStage = stage as ProfileStage;
  const fix = ACCESSORY_PLACEMENT_OVERRIDES[animal]?.[profileStage]?.[accessoryId];
  if (fix) return { art, placement: fix };
  if (!kitty) return undefined;
  const from = { profile: ACCESSORY_PROFILES.cat[profileStage], scale: stage === 'Young' ? KITTY_YOUNG_SCALE : 1 };
  const to = { profile: tunedProfile(ACCESSORY_PROFILES[animal][profileStage], tuning), scale: 1 };
  return { art, placement: adaptPlacement(kitty, art.slot, art.cropWidth / art.cropHeight, from, to) };
}
