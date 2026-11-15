import * as RNTL from '@testing-library/react-native';

// Large desktop windows (landscape, >= 1440 wide): the header pills are a step bigger; the approved sizes (<= 1280 wide) keep the regular size.

const ReactNative = require('react-native') as typeof import('react-native');
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }), usePathname: () => '/', Slot: () => null }));

const size = (width: number, height: number) =>
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const fontOf = (label: string) => (ReactNative.StyleSheet.flatten(RNTL.screen.getByText(label).props.style as never) as Record<string, unknown>).fontSize;

afterEach(() => jest.restoreAllMocks());

async function renderHeader() {
  const { AppHeader } = require('@/components/app-header') as typeof import('@/components/app-header');
  await RNTL.render(<AppHeader />);
}

test('1920 x 1080: bigger tabs', async () => {
  size(1920, 1080);
  await renderHeader();
  expect(fontOf('Tasks')).toBe(21);
});

test('1280 x 720: the middle step (17), between the phone sizes and the large window', async () => {
  size(1280, 720);
  await renderHeader();
  expect(fontOf('Tasks')).toBe(17);
});

test.each([[1024, 600], [915, 412], [800, 360], [667, 375], [390, 844]])('%i x %i: the regular tab size (14)', async (w, h) => {
  size(w, h);
  await renderHeader();
  expect(fontOf('Tasks')).toBe(14);
});

test('"large" is only true for landscape windows 1440 wide or more', () => {
  const { landscapeLayoutFor } = require('@/hooks/use-landscape-layout') as typeof import('@/hooks/use-landscape-layout');
  expect(landscapeLayoutFor(1920, 1080).large).toBe(true);
  expect(landscapeLayoutFor(1536, 730).large).toBe(true);
  for (const [w, h] of [[667, 375], [800, 360], [915, 412], [1024, 600], [1280, 720], [1440, 1920], [1920, 1920]]) {
    expect(landscapeLayoutFor(w, h).large).toBe(false);
  }
});

test('the large-window zoom helper: only on the web and only for large windows', () => {
  const layout = require('@/hooks/use-landscape-layout') as typeof import('@/hooks/use-landscape-layout');
  const web = jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
  expect(layout.largeZoomStyle(true, 1.35)).toEqual({ zoom: 1.35 });
  expect(layout.largeZoomStyle(false, 1.35)).toBeUndefined();
  web.restore();
  expect(layout.largeZoomStyle(true, 1.35)).toBeUndefined(); // native: no CSS zoom
});
