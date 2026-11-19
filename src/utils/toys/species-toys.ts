import type { ToyArt } from './cat-toy-art';
import type { ToyDef } from './cat-toys';
import { SPECIES_TOY_DATA, SPECIES_TOY_LABELS, SPECIES_TOY_PRICING, toyIdFor, type NewToySpeciesId } from './species-toy-data';
import { TOY_SPRITES } from './toy-art.generated';

// The toy catalogs of the five newer animals, built from species-toy-data.ts. A toy's `artSlot` is its 1-based slot number on its species' toys sheet (as text), which is also
// its pose number (see toy-pose.ts). Toys marked `noPose` keep their slot but are not offered (see isToyAvailable in toy-catalog.ts).
export const NEW_TOY_SPECIES_IDS: NewToySpeciesId[] = ['duck', 'rat', 'panda', 'shiba', 'turtle'];

export function speciesToys(species: NewToySpeciesId): ToyDef[] {
  return SPECIES_TOY_DATA[species].map((row, index) => {
    const id = toyIdFor(species, row.slug);
    const pricing = SPECIES_TOY_PRICING[id];
    return { id, name: row.name, species, artSlot: String(index + 1), price: pricing.price, happiness: pricing.happiness, ...(row.noPose ? { noPose: true as const } : {}) };
  });
}

export const speciesToyLabel = (species: NewToySpeciesId) => SPECIES_TOY_LABELS[species];

// The picture of one toy (what the Shop card and Home Features draw), or null for an unknown slot. Each toy is its own small picture, so it is drawn as a whole-picture "crop".
export function getSpeciesToyArt(species: NewToySpeciesId, artSlot: string): ToyArt | null {
  const sprite = TOY_SPRITES[species][Number(artSlot)];
  if (!sprite) return null;
  return { source: sprite.source, sheetWidth: sprite.width, sheetHeight: sprite.height, cropX: 0, cropY: 0, cropWidth: sprite.width, cropHeight: sprite.height };
}
