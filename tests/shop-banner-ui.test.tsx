import { act, render, screen } from '@testing-library/react-native';

import { SPECIES_SHOP_BANNER } from '@/utils/shop-banner-art.generated';

// The Shop shows the selected pet's own banner (kitty: Shop_Banner.png with its original crop), follows a change of pet at once, and keeps the same trimmed box height
// whatever banner is inside. (Pictures are drawn as plain markers carrying their source.)

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/shop',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style }: { source: unknown; style: unknown }) => <V testID="picture" accessibilityLabel={(source as { testUri?: string })?.testUri ?? String(source)} style={style} /> };
});

let mockSpecies = 'cat';
jest.mock('@/hooks/use-pet-family', () => ({
  ...jest.requireActual('@/hooks/use-pet-family'),
  useSelectedSpecies: () => mockSpecies,
}));

const ReactNative = require('react-native') as typeof import('react-native');
const uri = (source: unknown) => (source as { testUri?: string })?.testUri ?? String(source);

const pictures = () => screen.getAllByTestId('picture').map((p) => p.props.accessibilityLabel as string);
// the banner's own wrapper: the only box with a fixed aspect ratio AND a negative percent top margin
function bannerWrap() {
  const found: Record<string, unknown>[] = [];
  const walk = (n: any) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.props?.style) {
      const st = ReactNative.StyleSheet.flatten(n.props.style as never) as Record<string, unknown>;
      if (typeof st.marginTop === 'string' && st.marginTop.startsWith('-') && typeof st.aspectRatio === 'number') found.push(st);
    }
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return found;
}
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });

const kittyBanner = uri(require('@/assets/images/shop/Shop_Banner.png'));

describe('the Shop banner follows the selected pet', () => {
  test('the kitty keeps Shop_Banner.png and the original crop; each newer animal shows its own banner with its own trim, and switching pets updates it at once', async () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    mockSpecies = 'cat';
    await render(<ShopScreen />);
    await flush();
    expect(pictures()).toContain(kittyBanner);
    const kitty = bannerWrap();
    expect(kitty).toHaveLength(1);
    expect(kitty[0].aspectRatio).toBeCloseTo(2170 / 725, 10);
    expect(kitty[0].marginTop).toBe(`-${(725 / 2170) * 0.21 * 100}%`);

    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      mockSpecies = species;
      await screen.rerender(<ShopScreen />); // a different pet is selected: the banner changes on the next render, no reload
      await flush();
      expect(pictures()).toContain(uri(SPECIES_SHOP_BANNER[species].source));
      expect(pictures()).not.toContain(kittyBanner);
      const wrap = bannerWrap();
      expect(wrap).toHaveLength(1);
      expect(wrap[0].aspectRatio).toBeCloseTo(SPECIES_SHOP_BANNER[species].width / SPECIES_SHOP_BANNER[species].height, 10);
      const { getSpeciesShopBanner } = require('@/utils/shop-banner') as typeof import('@/utils/shop-banner');
      expect(wrap[0].marginTop).toBe(getSpeciesShopBanner(species)!.topTrimPercent);
    }

    mockSpecies = 'cat'; // and back to the kitty: her banner and crop exactly as before
    await screen.rerender(<ShopScreen />);
    await flush();
    expect(pictures()).toContain(kittyBanner);
    expect(bannerWrap()[0].marginTop).toBe(kitty[0].marginTop);
    expect(bannerWrap()[0].aspectRatio).toBe(kitty[0].aspectRatio);
  }, 90000); // every animal now renders its accessories too, so six pets take longer

  test('the trimmed box around the banner (its height) is the same for every animal, so the Shop layout does not move when the pet changes', async () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    const boxStyle = () => {
      let found: Record<string, unknown> | null = null;
      const walk = (n: any) => {
        if (!n || typeof n === 'string' || found) return;
        if (Array.isArray(n)) return n.forEach(walk);
        if (n.props?.style) {
          const st = ReactNative.StyleSheet.flatten(n.props.style as never) as Record<string, unknown>;
          if (st.overflow === 'hidden' && typeof st.aspectRatio === 'number' && st.width === '100%') found = st;
        }
        (n.children ?? []).forEach(walk);
      };
      walk(screen.toJSON());
      return found as Record<string, unknown> | null;
    };
    mockSpecies = 'cat';
    await render(<ShopScreen />);
    await flush();
    const kittyBox = boxStyle()!;
    expect(kittyBox.aspectRatio).toBeCloseTo(2170 / 725 / 0.61, 10);
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      mockSpecies = species;
      await screen.rerender(<ShopScreen />);
      await flush();
      expect(boxStyle()!.aspectRatio).toBe(kittyBox.aspectRatio);
    }
  });
});
