import { SPECIES_SHOP_BANNER } from '@/utils/shop-banner-art.generated';
import type { SpeciesId } from '@/utils/pet-species';

// The Shop banner of the selected pet. The kitty keeps its own banner (Shop_Banner.png) and the constants below, which the Shop screen has always used; each newer
// animal has its own banner picture of almost the same size, shown in the same trimmed box. The box (its height) is the same for every animal so the Shop layout
// never moves when the pet changes; only the picture's own top offset inside it is set per animal, so the hanging plants and decorations at the very top are never cut.

// The kitty banner (assets/images/shop/Shop_Banner.png) and how the Shop trims its empty top and bottom (fractions of the picture's height).
export const KITTY_BANNER_ASPECT_RATIO = 2170 / 725;
export const KITTY_BANNER_TOP_TRIM_FRACTION = 0.21;
export const KITTY_BANNER_BOTTOM_TRIM_FRACTION = 0.18;

// Empty rows kept above the first visible row of a newer animal's banner.
export const SHOP_BANNER_TOP_MARGIN_PX = 3;

export type SpeciesShopBanner = {
  source: number;
  aspectRatio: number;
  /** How much of the picture's height is trimmed off its top (a fraction), set from the picture's first visible row. */
  topTrimFraction: number;
  /** The same offset as a negative margin (percent of the box's WIDTH, which is how percent margins resolve). */
  topTrimPercent: `${number}%`;
};

// The banner picture for a pet of this species, or null for the kitty (and any unknown species): the Shop then uses its own kitty banner and constants.
export function getSpeciesShopBanner(species: SpeciesId): SpeciesShopBanner | null {
  if (species === 'cat') return null;
  const art = SPECIES_SHOP_BANNER[species as keyof typeof SPECIES_SHOP_BANNER];
  if (!art) return null;
  const aspectRatio = art.width / art.height;
  const topTrimFraction = Math.min(KITTY_BANNER_TOP_TRIM_FRACTION, Math.max(0, (art.visibleTop - SHOP_BANNER_TOP_MARGIN_PX) / art.height));
  return { source: art.source, aspectRatio, topTrimFraction, topTrimPercent: `-${(1 / aspectRatio) * topTrimFraction * 100}%` as `${number}%` };
}
