import { useContext } from 'react';
import { Platform, useWindowDimensions, type ViewStyle } from 'react-native';
import { SafeAreaInsetsContext } from 'react-native-safe-area-context';

// Landscape-only layout facts for the headers. Portrait (height >= width) always reports `isLandscape: false`, so every portrait
// layout keeps its exact existing styles: callers add landscape styles ON TOP only when `isLandscape` is true.
//
// `compact` = a phone held sideways (short window): the header trims its vertical padding and drops the tagline so the page keeps
// most of the screen.
// `insets` = the system bars / notch (Android edge-to-edge, iOS notch). Read from the context with a zero fallback (a bare `useSafeAreaInsets`
// throws without a provider, and the web has no insets, so zeros are right there).
//
// `large` = a big desktop window in landscape (1440 wide or more): the header controls and the side tabs get a step up in size so they stay
// comfortable to read and click on a large screen. Every approved size (up to 1280 wide) and every portrait window reports `false`.
export const LARGE_DESKTOP_MIN_WIDTH = 1440;

export type LandscapeLayout = {
  isLandscape: boolean;
  compact: boolean;
  large: boolean;
  // A normal landscape desktop window (1100 to 1439 wide, 650+ tall, e.g. 1280 x 720): the navigation is a step bigger than the phone sizes.
  medium: boolean;
  insets: { top: number; bottom: number; left: number; right: number };
};

const ZERO = { top: 0, bottom: 0, left: 0, right: 0 };

export function landscapeLayoutFor(width: number, height: number, insets = ZERO): LandscapeLayout {
  const isLandscape = width > height;
  return { isLandscape, compact: isLandscape && height < 560, large: isLandscape && width >= LARGE_DESKTOP_MIN_WIDTH, medium: isLandscape && width >= 1100 && width < LARGE_DESKTOP_MIN_WIDTH && height >= 650, insets: isLandscape ? insets : ZERO };
}

export function useLandscapeLayout(): LandscapeLayout {
  const { width, height } = useWindowDimensions();
  const insets = useContext(SafeAreaInsetsContext) ?? ZERO;
  return landscapeLayoutFor(width, height, insets);
}

// Large desktop windows (landscape, >= 1440 wide) on the web: the CSS `zoom` property magnifies a whole screen's content (text, icons, paddings,
// panels) by one factor, so every size on that screen grows together and proportions stay exactly as designed. Native has no CSS zoom, and every
// other window gets `undefined` (no style at all), so nothing changes there.
export const LARGE_ZOOM = {
  tasks: 1.6,
  roomPanel: 1.7,
  alerts: 1.65,
  home: 1.5,
  homePanels: 1.5,
  familyBar: 1.7,
  rooms: 1.5,
  statsDetail: 1.5,
  statsMain: 1.5,
} as const;

export function largeZoomStyle(large: boolean, factor: number): ViewStyle | undefined {
  return Platform.OS === 'web' && large ? ({ zoom: factor } as ViewStyle) : undefined;
}
