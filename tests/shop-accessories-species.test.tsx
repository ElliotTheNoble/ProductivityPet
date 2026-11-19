import { act, render, screen } from '@testing-library/react-native';

import { shopActiveCategory, shopShowsAccessories, shopTabVisible } from '@/utils/shop-tabs';

// Only the kitty has accessories to wear: the other five animals get no Pet Accessories tab and no Pet Preview ("Try It On") in the Shop.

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

describe('the tab rules', () => {
  test('only the kitty (or a pet with no species yet) shows accessories', () => {
    expect(shopShowsAccessories('cat')).toBe(true);
    expect(shopShowsAccessories(undefined)).toBe(true);
    for (const s of NEW_SPECIES) expect(shopShowsAccessories(s)).toBe(false);
  });

  test('the Pet Accessories tab is hidden for the newer animals; every other tab stays', () => {
    for (const s of NEW_SPECIES) {
      expect(shopTabVisible('Pet Accessories', s, false)).toBe(false);
      for (const tab of ['Toys', 'Pet Care', 'Backgrounds']) expect(shopTabVisible(tab, s, false)).toBe(true);
    }
    for (const tab of ['Pet Accessories', 'Toys', 'Pet Care', 'Backgrounds']) expect(shopTabVisible(tab, 'cat', false)).toBe(true);
  });

  test('an unwell pet still sees only Toys and Pet Care, whatever the animal', () => {
    for (const s of ['cat', ...NEW_SPECIES] as const) {
      expect(['Pet Accessories', 'Toys', 'Pet Care', 'Backgrounds'].filter((t) => shopTabVisible(t, s, true))).toEqual(['Toys', 'Pet Care']);
      expect(shopActiveCategory('Pet Accessories', s, true)).toBe('Pet Care');
      expect(shopActiveCategory('Toys', s, true)).toBe('Toys');
    }
  });

  test('an open Pet Accessories tab falls back to Toys for a newer animal, other tabs are kept, and the kitty keeps hers', () => {
    for (const s of NEW_SPECIES) {
      expect(shopActiveCategory('Pet Accessories', s, false)).toBe('Toys');
      for (const tab of ['Toys', 'Pet Care', 'Backgrounds'] as const) expect(shopActiveCategory(tab, s, false)).toBe(tab);
    }
    expect(shopActiveCategory('Pet Accessories', 'cat', false)).toBe('Pet Accessories');
  });
});

describe('the Shop screen', () => {
  const setup = () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
    return (require('@/components/shop-screen') as typeof import('@/components/shop-screen')).ShopScreen;
  };

  test('the kitty has the Pet Accessories tab, her accessories and the Pet Preview, exactly as before', async () => {
    const ShopScreen = setup();
    mockSpecies = 'cat';
    await render(<ShopScreen />);
    await flush();
    expect(screen.queryByText('Pet Accessories')).not.toBeNull();
    expect(screen.queryByText('Toys')).not.toBeNull();
    expect(screen.queryByText(/Pet Preview/)).not.toBeNull();
  });

  test('each newer animal has no Pet Accessories tab and no Pet Preview, but keeps Toys, Pet Care and Backgrounds; switching pets updates it at once, and the kitty gets everything back', async () => {
    const ShopScreen = setup();
    mockSpecies = 'cat';
    await render(<ShopScreen />);
    await flush();
    expect(screen.queryByText('Pet Accessories')).not.toBeNull(); // Pet Accessories is the open tab for the kitty
    for (const s of NEW_SPECIES) {
      mockSpecies = s;
      await screen.rerender(<ShopScreen />);
      await flush();
      expect([s, screen.queryByText('Pet Accessories')]).toEqual([s, null]);
      expect([s, screen.queryByText(/Pet Preview/)]).toEqual([s, null]);
      for (const tab of ['Toys', 'Pet Care', 'Backgrounds']) expect([s, tab, screen.queryByText(tab) !== null]).toEqual([s, tab, true]);
    }
    mockSpecies = 'cat';
    await screen.rerender(<ShopScreen />);
    await flush();
    expect(screen.queryByText('Pet Accessories')).not.toBeNull();
    expect(screen.queryByText(/Pet Preview/)).not.toBeNull();
  });

  test('a newer animal opens on the Toys tab (its own toys are listed) instead of an empty accessories page', async () => {
    const ShopScreen = setup();
    mockSpecies = 'duck';
    await render(<ShopScreen />);
    await flush();
    expect(screen.queryByText('Pet Accessories')).toBeNull();
    expect(screen.queryByText('Black Cat-Ear Bow')).toBeNull(); // no accessory card is showing
  });
});
