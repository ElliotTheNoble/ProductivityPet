import type { SpeciesId } from '@/utils/pet-species';

// Which Shop tabs the selected pet sees. Only the kitty can wear Pet Accessories, so only she gets that tab and the "Try It On" preview.
// Nothing here touches the saved inventory: bought accessories stay owned and show again whenever the kitty is selected.

export type ShopTabName = 'Pet Accessories' | 'Toys' | 'Pet Care' | 'Backgrounds';

export function shopShowsAccessories(species: SpeciesId | null | undefined): boolean {
  return !species || species === 'cat';
}

// Is this tab shown? A Sick, Critical or deceased pet only shops for toys and care supplies.
export function shopTabVisible(tab: string, species: SpeciesId | null | undefined, unwell: boolean): boolean {
  if (unwell) return tab === 'Toys' || tab === 'Pet Care';
  if (tab === 'Pet Accessories') return shopShowsAccessories(species);
  return true;
}

// The tab actually open. The player's own choice is kept (so switching back to the kitty returns to Pet Accessories), but a tab the pet cannot
// see is replaced for as long as that pet is selected: Toys for an animal without accessories, Pet Care for an unwell pet.
export function shopActiveCategory(selected: ShopTabName, species: SpeciesId | null | undefined, unwell: boolean): ShopTabName {
  if (unwell) return selected === 'Toys' ? 'Toys' : 'Pet Care';
  if (selected === 'Pet Accessories' && !shopShowsAccessories(species)) return 'Toys';
  return selected;
}
