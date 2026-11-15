import * as RNTL from '@testing-library/react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

// Landscape-only header layout: the tabs sit beside the logo and the header clears the system bars, while PORTRAIT keeps exactly the
// layout it always had (a regression guard: the portrait styles are compared value by value).

// `import * as` would hand back a copy of the module, so the spy must go on the real one.
const ReactNative = require('react-native') as typeof import('react-native');

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockPath = '/';
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath, Slot: () => null }));

const size = (width: number, height: number) =>
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });

const flat = (node: { props: { style?: unknown } }) => ReactNative.StyleSheet.flatten(node.props.style as never) as Record<string, unknown>;

async function header(insets?: { top: number; bottom: number; left: number; right: number }) {
  const { AppHeader } = require('@/components/app-header') as typeof import('@/components/app-header');
  const tree = insets ? (
    <SafeAreaInsetsContext.Provider value={insets}>
      <AppHeader />
    </SafeAreaInsetsContext.Provider>
  ) : (
    <AppHeader />
  );
  await RNTL.render(tree);
  // Walk up to the header container (the first ancestor with a top padding): on Home in a short landscape window the logo shares a column with the
  // pet selector, which adds one level.
  let container = RNTL.screen.getByText('Productivity Pet').parent!;
  while (flat(container).paddingTop === undefined) container = container.parent!;
  return { container, inner: container.children[0] as never as { props: { style?: unknown } } };
}

afterEach(() => {
  jest.restoreAllMocks();
  RNTL.cleanup();
});

describe('landscapeLayoutFor', () => {
  const { landscapeLayoutFor } = require('@/hooks/use-landscape-layout') as typeof import('@/hooks/use-landscape-layout');
  const insets = { top: 24, bottom: 16, left: 30, right: 30 };

  test('portrait (and a square window) is never landscape, and ignores the insets', () => {
    expect(landscapeLayoutFor(390, 844, insets)).toEqual({ isLandscape: false, compact: false, large: false, medium: false, insets: { top: 0, bottom: 0, left: 0, right: 0 } });
    expect(landscapeLayoutFor(500, 500, insets).isLandscape).toBe(false);
  });

  test('a phone held sideways is landscape and compact; a desktop window is landscape but not compact', () => {
    expect(landscapeLayoutFor(800, 360, insets)).toEqual({ isLandscape: true, compact: true, large: false, medium: false, insets });
    expect(landscapeLayoutFor(667, 375).compact).toBe(true);
    expect(landscapeLayoutFor(1280, 720).compact).toBe(false);
  });
});

describe('AppHeader orientation', () => {
  test('portrait keeps its layout: wrapping row, space-between, tagline shown, original padding, insets ignored', async () => {
    size(390, 844);
    const { container, inner } = await header({ top: 40, bottom: 20, left: 30, right: 30 });
    expect(flat(container)).toMatchObject({ paddingRight: 16, paddingTop: 24 });
    expect(flat(container).paddingLeft).toBeUndefined();
    expect(flat(inner)).toMatchObject({ flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' });
    expect(RNTL.screen.getByText('Small steps. A happier you.')).toBeTruthy();
    expect(RNTL.screen.queryAllByText('Home').length).toBeGreaterThan(0);
  });

  test('landscape puts the tabs beside the logo on one row and clears a side notch', async () => {
    size(1024, 600);
    const { container, inner } = await header({ top: 0, bottom: 0, left: 44, right: 44 });
    expect(flat(inner)).toMatchObject({ flexWrap: 'nowrap', justifyContent: 'flex-start' });
    expect(flat(container)).toMatchObject({ paddingLeft: 44, paddingRight: 16 + 44 });
  });

  test('a short landscape window drops the tagline and trims the header height; every tab is still there', async () => {
    size(800, 360);
    const { container } = await header({ top: 24, bottom: 0, left: 0, right: 0 });
    expect(flat(container).paddingTop).toBe(24); // never less than the status bar
    expect(RNTL.screen.queryByText('Small steps. A happier you.')).toBeNull();
    for (const label of ['Home', 'Tasks', 'Rooms', 'Shop', 'Stats']) expect(RNTL.screen.getByText(label)).toBeTruthy();
    expect(RNTL.screen.getByRole('button', { name: /alerts/i })).toBeTruthy();
  });

  test('without a safe-area provider (the web) landscape still renders, with zero insets', async () => {
    size(800, 360);
    const { container } = await header();
    expect(flat(container)).toMatchObject({ paddingLeft: 0 });
  });

  test('tapping a tab still navigates in landscape and in portrait', async () => {
    size(800, 360);
    await header();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Tasks'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/tasks');
    RNTL.cleanup();
    mockRouter.replace.mockClear();
    size(390, 844);
    await header();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Shop'));
    expect(mockRouter.replace).toHaveBeenCalledWith('/shop');
  });
});

describe('large desktop windows (>= 1440 wide, landscape)', () => {
  const { landscapeLayoutFor } = require('@/hooks/use-landscape-layout') as typeof import('@/hooks/use-landscape-layout');

  test('only landscape windows 1440 wide or more are "large"; every approved size and every portrait window is not', () => {
    expect(landscapeLayoutFor(1920, 1080).large).toBe(true);
    expect(landscapeLayoutFor(1536, 730).large).toBe(true);
    for (const [w, h] of [[667, 375], [800, 360], [915, 412], [1024, 600], [1280, 720], [1440, 1920], [1920, 1920]]) {
      expect(landscapeLayoutFor(w, h).large).toBe(false);
    }
  });
});
