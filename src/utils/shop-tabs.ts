import type { SpeciesId } from '@/utils/pet-species';

// Which Shop tabs the selected pet sees. The tabs are Toys, Pet Care and Pet Accessories, for EVERY animal, and every animal can now wear the accessories (and see
// the "Try It On" preview): a newer animal's placement is carried over from the kitty's (see @/utils/pet-accessory-resolve.ts).
// 'Backgrounds' is no longer in the navigation. Its placeholder items and artwork stay in the code, and nothing here touches saved data: bought accessories
// stay owned and show again whenever the kitty is selected.

export type ShopTabName = 'Pet Accessories' | 'Toys' | 'Pet Care' | 'Backgrounds';

// The tabs in the order they are shown.
export const SHOP_TAB_ORDER: readonly ShopTabName[] = ['Toys', 'Pet Care', 'Pet Accessories'];

// Can this pet wear the accessories in the Shop? Every animal can. Used for the accessory items, buying/equipping them and the "Try It On" preview.
export function shopShowsAccessories(_species: SpeciesId | null | undefined): boolean {
  return true;
}

// Is this tab shown? A Sick, Critical or deceased pet only shops for toys and care supplies.
export function shopTabVisible(tab: string, _species: SpeciesId | null | undefined, unwell: boolean): boolean {
  if (unwell) return tab === 'Toys' || tab === 'Pet Care';
  return (SHOP_TAB_ORDER as readonly string[]).includes(tab);
}

// The tab a player sees first (before choosing one): the kitty keeps opening on its accessories, as before; another animal opens on Toys.
export function shopDefaultTab(species: SpeciesId | null | undefined): ShopTabName {
  return shopShowsAccessories(species) ? 'Pet Accessories' : 'Toys';
}

// The tab actually open. The player's own choice is kept, except that a tab that is not in the navigation (Backgrounds) is replaced by the default, and
// a Sick, Critical or deceased pet only ever sees Toys or Pet Care.
export function shopActiveCategory(selected: ShopTabName | null, species: SpeciesId | null | undefined, unwell: boolean): ShopTabName {
  if (unwell) return selected === 'Toys' ? 'Toys' : 'Pet Care';
  if (selected && (SHOP_TAB_ORDER as readonly string[]).includes(selected)) return selected;
  return shopDefaultTab(species);
}

// True when the open tab is Pet Accessories but this animal has none yet: the "coming soon" message is shown, with no items and nothing to buy. (No animal is in
// that state any more; the function stays so the Shop's message code needs no change.)
export function shopAccessoriesComingSoon(active: ShopTabName, species: SpeciesId | null | undefined, unwell: boolean): boolean {
  return !unwell && active === 'Pet Accessories' && !shopShowsAccessories(species);
}
