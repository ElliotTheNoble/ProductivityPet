import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { en, es } from '@/i18n';
import { SPECIES_NAME_KEYS } from '@/utils/pet-species';
import { SHOP_TAB_ORDER, shopAccessoriesComingSoon, shopActiveCategory, shopDefaultTab, shopShowsAccessories, shopTabVisible } from '@/utils/shop-tabs';

// Phase 13a: the Shop has the tabs Toys, Pet Care and Pet Accessories for EVERY animal. Only the kitty has accessories to wear, so another animal's Pet Accessories tab shows a
// friendly "coming soon" message (no items, nothing to buy, no Pet Preview). Backgrounds is not in the navigation any more.

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/shop',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ style }: { style: unknown }) => <V testID="picture" style={style} /> };
});

let mockSpecies = 'cat';
jest.mock('@/hooks/use-pet-family', () => ({
  ...jest.requireActual('@/hooks/use-pet-family'),
  useSelectedSpecies: () => mockSpecies,
}));

const ReactNative = require('react-native') as typeof import('react-native');
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });
const NEW_SPECIES = ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const;
const ALL_SPECIES = ['cat', ...NEW_SPECIES] as const;
const ALL_TABS = ['Pet Accessories', 'Toys', 'Pet Care', 'Backgrounds'];

describe('the tab rules', () => {
  test('the navigation is Toys, Pet Care, Pet Accessories, in that order; Backgrounds is not in it', () => {
    expect(SHOP_TAB_ORDER).toEqual(['Toys', 'Pet Care', 'Pet Accessories']);
    expect((SHOP_TAB_ORDER as readonly string[]).includes('Backgrounds')).toBe(false);
  });

  test('only the kitty (or a pet with no species yet) can wear the accessories', () => {
    expect(shopShowsAccessories('cat')).toBe(true);
    expect(shopShowsAccessories(undefined)).toBe(true);
    expect(shopShowsAccessories(null)).toBe(true);
    for (const s of NEW_SPECIES) expect(shopShowsAccessories(s)).toBe(false);
  });

  test('all six animals see exactly Toys, Pet Care and Pet Accessories; Backgrounds is hidden for everyone', () => {
    for (const s of ALL_SPECIES) {
      expect([s, ALL_TABS.filter((t) => shopTabVisible(t, s, false))]).toEqual([s, ['Pet Accessories', 'Toys', 'Pet Care']]);
      expect([s, shopTabVisible('Backgrounds', s, false)]).toEqual([s, false]);
    }
    expect(ALL_TABS.filter((t) => shopTabVisible(t, undefined, false))).toEqual(['Pet Accessories', 'Toys', 'Pet Care']);
  });

  test('an unwell pet (Sick, Critical or deceased) still sees only Toys and Pet Care, whatever the animal', () => {
    for (const s of ALL_SPECIES) {
      expect(ALL_TABS.filter((t) => shopTabVisible(t, s, true))).toEqual(['Toys', 'Pet Care']);
      expect(shopActiveCategory('Pet Accessories', s, true)).toBe('Pet Care');
      expect(shopActiveCategory(null, s, true)).toBe('Pet Care');
      expect(shopActiveCategory('Backgrounds', s, true)).toBe('Pet Care');
      expect(shopActiveCategory('Toys', s, true)).toBe('Toys');
      expect(shopAccessoriesComingSoon('Pet Accessories', s, true)).toBe(false); // the rest notice covers it
    }
  });

  test('the kitty opens on Pet Accessories as before; every newer animal opens on Toys', () => {
    expect(shopDefaultTab('cat')).toBe('Pet Accessories');
    expect(shopDefaultTab(undefined)).toBe('Pet Accessories');
    for (const s of NEW_SPECIES) expect(shopDefaultTab(s)).toBe('Toys');
    expect(shopActiveCategory(null, 'cat', false)).toBe('Pet Accessories');
    for (const s of NEW_SPECIES) expect(shopActiveCategory(null, s, false)).toBe('Toys');
  });

  test("a player's own choice of Toys, Pet Care or Pet Accessories is kept for every animal (the newer ones then see the message), and Backgrounds is replaced by the default", () => {
    for (const s of ALL_SPECIES) {
      for (const tab of ['Toys', 'Pet Care', 'Pet Accessories'] as const) expect(shopActiveCategory(tab, s, false)).toBe(tab);
      expect(shopActiveCategory('Backgrounds', s, false)).toBe(shopDefaultTab(s));
    }
  });

  test('the coming-soon message is for the open Pet Accessories tab of the five newer animals only', () => {
    for (const s of NEW_SPECIES) {
      expect(shopAccessoriesComingSoon('Pet Accessories', s, false)).toBe(true);
      expect(shopAccessoriesComingSoon('Toys', s, false)).toBe(false);
      expect(shopAccessoriesComingSoon('Pet Care', s, false)).toBe(false);
    }
    expect(shopAccessoriesComingSoon('Pet Accessories', 'cat', false)).toBe(false);
    expect(shopAccessoriesComingSoon('Pet Accessories', undefined, false)).toBe(false);
  });
});

describe('the words', () => {
  test('the coming-soon text exists in English and Spanish and names the animal', () => {
    for (const [lang, strings] of [['en', en], ['es', es]] as const) {
      expect([lang, typeof strings.shopAccSoonTitle, strings.shopAccSoonTitle.length > 0]).toEqual([lang, 'string', true]);
      expect([lang, strings.shopAccSoonText.includes('{species}')]).toEqual([lang, true]);
    }
    expect(es.shopAccSoonTitle).not.toBe(en.shopAccSoonTitle);
    expect(es.shopAccSoonText).not.toBe(en.shopAccSoonText);
  });
});

describe('the Shop screen', () => {
  const setup = () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
    return (require('@/components/shop-screen') as typeof import('@/components/shop-screen')).ShopScreen;
  };

  test('the kitty opens on Pet Accessories with her accessories and the Pet Preview, exactly as before, and has all three tabs', async () => {
    const ShopScreen = setup();
    mockSpecies = 'cat';
    await render(<ShopScreen />);
    await flush();
    for (const tab of ['Toys', 'Pet Care', 'Pet Accessories']) expect([tab, screen.queryAllByText(tab).length > 0]).toEqual([tab, true]);
    expect(screen.queryByText('Backgrounds')).toBeNull();
    expect(screen.queryByText('Pink Bow')).not.toBeNull();
    expect(screen.queryByTestId('shop-accessories-soon')).toBeNull();
    expect(screen.queryByText(/Pet Preview/)).not.toBeNull();
  });

  test('each newer animal opens on Toys with all three tabs and no Backgrounds; its Pet Accessories tab shows the coming-soon message with no kitty item, nothing to buy and no Pet Preview', async () => {
    const ShopScreen = setup();
    for (const s of NEW_SPECIES) {
      mockSpecies = s;
      await render(<ShopScreen />);
      await flush();
      for (const tab of ['Toys', 'Pet Care', 'Pet Accessories']) expect([s, tab, screen.queryAllByText(tab).length > 0]).toEqual([s, tab, true]);
      expect([s, screen.queryByText('Backgrounds')]).toEqual([s, null]);
      expect([s, screen.queryByTestId('shop-accessories-soon')]).toEqual([s, null]); // Toys is open first
      expect([s, screen.queryByText(/Pet Preview/)]).toEqual([s, null]);

      await fireEvent.press(screen.getByText('Pet Accessories'));
      await flush();
      expect([s, screen.queryByTestId('shop-accessories-soon') !== null]).toEqual([s, true]);
      expect(screen.queryByText(en.shopAccSoonTitle)).not.toBeNull();
      expect([s, screen.queryByText(en.shopAccSoonText.replace('{species}', (en[SPECIES_NAME_KEYS[s]] as string).toLowerCase())) !== null]).toEqual([s, true]);
      for (const kittyItem of ['Pink Bow', 'Black Cat-Ear Bow']) expect([s, kittyItem, screen.queryByText(kittyItem)]).toEqual([s, kittyItem, null]);
      expect([s, screen.queryAllByText('Buy').length]).toEqual([s, 0]);
      expect([s, screen.queryAllByText(/Equip/).length]).toEqual([s, 0]);
      expect([s, screen.queryByText(/Pet Preview/)]).toEqual([s, null]);

      await fireEvent.press(screen.getByText('Toys'));
      await flush();
      expect([s, screen.queryByTestId('shop-accessories-soon')]).toEqual([s, null]);
      await screen.unmount();
    }
  });

  test('switching pets updates the Shop at once: the message follows an animal and the kitty gets her accessories and the Pet Preview back', async () => {
    const ShopScreen = setup();
    mockSpecies = 'duck';
    await render(<ShopScreen />);
    await flush();
    await fireEvent.press(screen.getByText('Pet Accessories'));
    await flush();
    expect(screen.queryByTestId('shop-accessories-soon')).not.toBeNull();
    mockSpecies = 'cat';
    await screen.rerender(<ShopScreen />);
    await flush();
    expect(screen.queryByTestId('shop-accessories-soon')).toBeNull();
    expect(screen.queryByText('Pink Bow')).not.toBeNull();
    expect(screen.queryByText(/Pet Preview/)).not.toBeNull();
    mockSpecies = 'panda';
    await screen.rerender(<ShopScreen />);
    await flush();
    expect(screen.queryByTestId('shop-accessories-soon')).not.toBeNull();
    expect(screen.queryByText('Pink Bow')).toBeNull();
  });
});
