import { getCatToyArt, type ToyArt } from './cat-toy-art';
import { CAT_TOYS, type ToyDef } from './cat-toys';
import { getSpeciesToyArt, NEW_TOY_SPECIES_IDS, speciesToyLabel, speciesToys } from './species-toys';
import type { NewToySpeciesId } from './species-toy-data';

export type { ToyArt, ToyDef };

// Toys are grouped by pet species. The Shop and Home Features show only the SELECTED pet's species, and a pet can only buy and play toys of its own species (see pet-family.ts).
// To add another species later: create its art + catalog the same way as species-toy-data.ts and add ONE entry here.
export type ToySpecies = {
  id: string;
  label: string;
  toys: ToyDef[];
  getArt: (artSlot: string) => ToyArt | null;
};

export const TOY_SPECIES: ToySpecies[] = [
  { id: 'cat', label: 'Cat Toys', toys: CAT_TOYS, getArt: getCatToyArt },
  ...NEW_TOY_SPECIES_IDS.map((id: NewToySpeciesId): ToySpecies => ({ id, label: speciesToyLabel(id), toys: speciesToys(id), getArt: (artSlot) => getSpeciesToyArt(id, artSlot) })),
];

export function getToy(toyId: string): ToyDef | undefined {
  for (const s of TOY_SPECIES) {
    const t = s.toys.find((x) => x.id === toyId);
    if (t) return t;
  }
  return undefined;
}

export function getToyArtFor(toy: ToyDef): ToyArt | null {
  return TOY_SPECIES.find((s) => s.id === toy.species)?.getArt(toy.artSlot) ?? null;
}

// A toy marked `noPose` has no pet-playing picture yet: it is not offered anywhere and can neither be bought nor played with.
export function isToyAvailable(toy: ToyDef): boolean {
  return !toy.noPose;
}

// The toy species block for a pet's species (the kitty is 'cat'), or undefined for a species with no toys.
export function getToySpeciesFor(species: string): ToySpecies | undefined {
  return TOY_SPECIES.find((s) => s.id === species);
}

// The toys that are offered (Shop) and listed (Home Features) for a pet of this species: its own species' toys that have a pose.
export function getOfferedToys(species: string): ToyDef[] {
  return (getToySpeciesFor(species)?.toys ?? []).filter(isToyAvailable);
}
