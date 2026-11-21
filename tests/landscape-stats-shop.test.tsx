import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { translate } from '@/i18n';

// Landscape-only Stats / Shop layout. Portrait must stay exactly as it was (these tests pin both sides), and the Shop's preview button is
// renamed to "Pet Preview" (English and Spanish).

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/stats',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));

// `import * as` would give a copy of the module, so the spy goes on the real one.
const ReactNative = require('react-native') as typeof import('react-native');
const size = (width: number, height: number) =>
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const flat = (node: { props: { style?: unknown } }) => ReactNative.StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;
const en = (key: Parameters<typeof translate>[1]) => translate('en', key);
const es = (key: Parameters<typeof translate>[1]) => translate('es', key);

afterEach(() => {
  jest.restoreAllMocks();
});

async function renderStats() {
  const { StatsHubScreen } = require('@/components/stats-screen') as typeof import('@/components/stats-screen');
  await render(<StatsHubScreen />);
  await act(async () => {
    await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
  // Ancestors of the "Pet Progress" title: [Text, card, petColumn, topRow, ...]
  let node: any = screen.getByText(en('statsPetProgress'));
  const chain: any[] = [];
  while (node) {
    chain.push(node);
    node = node.parent;
  }
  const column = chain.find((n) => (flat(n).width === '100%' || flat(n).alignSelf === 'flex-start') && n.parent && flat(n.parent).gap === 16)!;
  const card = chain.find((n) => flat(n).borderWidth === 2 && flat(n).padding !== undefined)!;
  return { card, column, topRow: column.parent };
}

describe('Stats', () => {
  test('portrait phone: Pet Progress and Lifetime Stats stack, stretched cards, no following', async () => {
    size(390, 844);
    const { card, column, topRow } = await renderStats();
    expect(flat(topRow).flexDirection).toBeUndefined();
    expect(flat(topRow).alignItems).toBeUndefined();
    expect(flat(column).alignSelf).toBeUndefined();
    expect(flat(column).position).toBeUndefined();
    expect(flat(card)).toMatchObject({ flexGrow: 1, padding: 24 });
  });

  test('portrait tablet (>= 760 wide) keeps its side-by-side, stretched layout', async () => {
    size(800, 1280);
    const { card, column, topRow } = await renderStats();
    expect(flat(topRow)).toMatchObject({ flexDirection: 'row', alignItems: 'stretch' });
    expect(flat(column).alignSelf).toBeUndefined();
    expect(flat(card)).toMatchObject({ flexGrow: 1, padding: 24 });
  });

  test('a mid-size portrait window (600 wide) still stacks', async () => {
    size(600, 900);
    const { topRow } = await renderStats();
    expect(flat(topRow).flexDirection).toBeUndefined();
  });

  test.each([
    [667, 375],
    [800, 360],
    [915, 412],
    [1024, 600],
  ])('landscape %i x %i: side by side, the compact Pet Progress card follows the scroll', async (w, h) => {
    size(w, h);
    const { card, column, topRow } = await renderStats();
    expect(flat(topRow)).toMatchObject({ flexDirection: 'row', alignItems: 'flex-start' });
    expect(flat(column).alignSelf).toBe('flex-start');
    expect(flat(card)).toMatchObject({ flexGrow: 0, padding: 12 }); // compact: smaller padding, no stretching
  });

  test('landscape desktop height (1280 x 720): side by side, not compact (bigger pet with the details underneath)', async () => {
    size(1280, 720);
    const { card, topRow } = await renderStats();
    expect(flat(topRow)).toMatchObject({ flexDirection: 'row', alignItems: 'flex-start' });
    expect(flat(card)).toMatchObject({ flexGrow: 0, padding: 24 });
  });

  test('tablet landscape (1024 x 600): the Pet Progress card is stretched toward the bottom of the visible page; phone heights are not', async () => {
    size(1024, 600);
    await renderStats();
    const scroller = findHost((n) => n.props?.showsVerticalScrollIndicator === false && typeof n.props?.onLayout === 'function');
    await act(async () => {
      scroller.props.onLayout({ nativeEvent: { layout: { height: 512 } } });
    });
    const after = await renderedCardStyle();
    expect(after.minHeight).toBe(512 - 16);
    // stacked: the pet is on top, big (slot capped at viewport - 250), and the details sit underneath (the side-by-side info style is gone)
    const all = allStylesOf();
    expect(all.some((st) => st.width === '84%' && st.maxWidth === 512 - 250)).toBe(true);
    expect(all.some((st) => st.flex === 1 && st.alignItems === 'flex-start' && st.width === undefined)).toBe(false);
  });

  test.each([
    [667, 375],
    [800, 360],
    [915, 412],
    [1280, 720],
  ])('%i x %i: no stretched card (unchanged)', async (w, h) => {
    size(w, h);
    await renderStats();
    const scroller = findHost((n) => n.props?.showsVerticalScrollIndicator === false);
    expect(scroller.props.onLayout).toBeUndefined();
  });
});

// (helpers for the tablet test)
function findHost(match: (n: any) => boolean): any {
  let found: any = null;
  const walk = (n: any) => {
    if (!n || typeof n === 'string' || found) return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (match(n)) found = n;
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return found;
}
function allStylesOf(): Record<string, unknown>[] {
  const out: Record<string, unknown>[] = [];
  const walk = (n: any) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    if (n.props?.style) out.push(ReactNative.StyleSheet.flatten(n.props.style as never) as Record<string, unknown>);
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return out;
}
async function renderedCardStyle() {
  const title = findHost((n) => n.children?.includes?.(en('statsPetProgress')));
  void title;
  let best: Record<string, unknown> = {};
  const walk = (n: any) => {
    if (!n || typeof n === 'string') return;
    if (Array.isArray(n)) return n.forEach(walk);
    const st = n.props?.style ? (ReactNative.StyleSheet.flatten(n.props.style as never) as Record<string, unknown>) : {};
    if (st.borderWidth === 2 && st.padding !== undefined && st.minHeight !== undefined) best = st;
    (n.children ?? []).forEach(walk);
  };
  walk(screen.toJSON());
  return best;
}

describe('Shop preview button', () => {
  test('is called Pet Preview in English and Spanish (no more Kitty)', () => {
    expect(en('shopKittyPreview')).toBe('🐾 Pet Preview');
    expect(es('shopKittyPreview')).toBe('🐾 Vista previa de la mascota');
    expect(en('shopKittyPreview')).not.toMatch(/kitty/i);
    expect(es('shopKittyPreview')).not.toMatch(/gatito/i);
  });

  // Every rendered host node's flattened style (walks the rendered tree).
  function allStyles(): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    const walk = (n: any) => {
      if (!n || typeof n === 'string') return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (n.props?.style) out.push(ReactNative.StyleSheet.flatten(n.props.style as never) as Record<string, unknown>);
      (n.children ?? []).forEach(walk);
    };
    walk(screen.toJSON());
    return out;
  }

  async function renderShop(w: number, h: number) {
    size(w, h);
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    await render(<ShopScreen />);
    await act(async () => {
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
    });
  }

  test('portrait: the preview button is in a fixed strip above the page and the preview opens as a floating panel under it', async () => {
    await renderShop(390, 844);
    await fireEvent.press(screen.getByText(/Pet Preview/));
    expect(screen.getByText(/Pet Preview ▾/)).toBeTruthy();
    expect(allStyles().filter((st) => st.position === 'absolute' && st.top === '100%').length).toBeGreaterThan(0);
  });

  test('landscape phone (667 x 375): the preview opens as a floating panel under the button', async () => {
    await renderShop(667, 375);
    await fireEvent.press(screen.getByText(/Pet Preview/));
    expect(screen.getByText(/Pet Preview ▾/)).toBeTruthy();
    expect(allStyles().filter((st) => st.position === 'absolute' && st.top === '100%').length).toBeGreaterThan(0);
  });

  test('short landscape (915 x 412, 1024 x 600): the pet has her own fixed column and there is no collapsible button', async () => {
    await renderShop(915, 412);
    expect(screen.queryByText(/Pet Preview/)).toBeNull();
    const columns = allStyles().filter((st) => st.justifyContent === 'flex-end' && st.alignItems === 'center' && typeof st.width === 'number');
    expect(columns.length).toBeGreaterThan(0);
  });
});

describe('Shop compact desktop landscape (1280 x 720)', () => {
  function styles2(): Record<string, unknown>[] {
    const out: Record<string, unknown>[] = [];
    const walk = (n: any) => {
      if (!n || typeof n === 'string') return;
      if (Array.isArray(n)) return n.forEach(walk);
      if (n.props?.style) out.push(ReactNative.StyleSheet.flatten(n.props.style as never) as Record<string, unknown>);
      (n.children ?? []).forEach(walk);
    };
    walk(screen.toJSON());
    return out;
  }
  async function shopAt(w: number, h: number) {
    size(w, h);
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    await render(<ShopScreen />);
    await act(async () => {
      await new Promise<void>((resolve) => setImmediate(() => resolve()));
    });
  }
  const tabPadding = () => styles2().filter((st) => st.borderRadius === 24 && typeof st.paddingVertical === 'number' && st.gap === 8 && st.justifyContent === 'center').map((st) => st.paddingVertical);

  test('1280 x 720: original-size banner, slimmer category tabs, the pet in a fixed column of her own', async () => {
    await shopAt(1280, 720);
    expect(styles2().some((st) => st.maxWidth === 560)).toBe(false); // the banner keeps its original size
    // the product grid leaves room (340 + 24) for the pet column that floats over the right side
    expect(styles2().some((st) => st.marginRight === 340 + 24)).toBe(true);
    expect(tabPadding()).toEqual([8, 8, 8]);
    expect(styles2().some((st) => st.justifyContent === 'flex-end' && st.paddingRight === 24 && st.paddingBottom === 48 && st.width === 340 && st.position === 'absolute')).toBe(true);
  });

  test('a taller desktop window (1280 x 900) keeps the original banner and tabs', async () => {
    await shopAt(1280, 900);
    expect(styles2().some((st) => st.maxWidth === 560)).toBe(false);
    expect(styles2().some((st) => st.marginRight === 340 + 24)).toBe(false);
    expect(tabPadding()).toEqual([16, 16, 16]);
  });

  test('portrait (390 x 844): the category buttons are slimmer (padding 6 instead of 16), the page is otherwise as before', async () => {
    await shopAt(390, 844);
    expect(styles2().some((st) => st.maxWidth === 560)).toBe(false);
    expect(styles2().filter((st) => st.borderRadius === 16 && st.paddingVertical === 6 && st.justifyContent === 'center').length).toBe(3); // the three category buttons (Toys, Pet Care, Pet Accessories)
    expect(tabPadding()).toEqual([]); // none keeps the old 16 px tabs
  });
});
