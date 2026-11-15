import * as RNTL from '@testing-library/react-native';

// Android correction pass: the `transform` crash, full-screen mini-games, the room task controls and the notification channel sound.

const ReactNative = require('react-native') as typeof import('react-native');
const size = (width: number, height: number) =>
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });

const mockRouter = { push: jest.fn(), replace: jest.fn() };
let mockPath = '/mini-games';
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => mockPath, Slot: () => null }));

afterEach(() => {
  jest.restoreAllMocks();
  RNTL.cleanup();
});

describe('a style never loses its transform between renders (Android "Cannot read property forEach of null")', () => {
  // React Native's attribute diff turns a removed `transform` into null and its dev validation then calls null.forEach. So every placement keeps an
  // array, even when the offset is zero, and a rotation (portrait <-> landscape) only ever changes the numbers inside it.
  const { resolveRoomPetPlacement } = require('@/utils/room-pet-placement') as typeof import('@/utils/room-pet-placement');
  const rooms = ['study-room', 'gym', 'bedroom', 'kitchen', 'bathroom'] as const;
  const stages = ['Egg', 'Hatchling', 'Baby', 'Young', 'Adult'] as const;
  const windows: [number, number][] = [
    [390, 844], [844, 390], [667, 375], [800, 360], [915, 412], [1024, 600], [1280, 720], [1536, 730], [1920, 1080], [360, 740], [412, 915],
  ];

  test('every room, stage and window size reports a transform array', () => {
    for (const room of rooms)
      for (const stage of stages)
        for (const [w, h] of windows) {
          const placement = resolveRoomPetPlacement(room, stage, w, h);
          expect(Array.isArray(placement.boxStyle.transform)).toBe(true);
        }
    // and without a window height too (the older callers)
    for (const room of rooms) expect(Array.isArray(resolveRoomPetPlacement(room, 'Egg', 800).boxStyle.transform)).toBe(true);
  });

  test('a zero offset is a zero translate, not a missing transform', () => {
    const placement = resolveRoomPetPlacement('study-room', 'Adult', 390, 844);
    expect(placement.boxStyle.transform).toEqual([{ translateY: expect.any(Number) }]);
  });

  test('the Kitchen and Bathroom keep an array when the window turns', () => {
    for (const room of ['kitchen', 'bathroom'] as const) {
      const portrait = resolveRoomPetPlacement(room, 'Egg', 412, 915);
      const landscape = resolveRoomPetPlacement(room, 'Egg', 915, 412);
      expect(Array.isArray(portrait.boxStyle.transform) && Array.isArray(landscape.boxStyle.transform)).toBe(true);
    }
  });

  test('no component sets a transform to null or undefined', () => {
    const files = [
      'src/utils/room-pet-placement.ts',
      'src/components/room-pet.tsx',
      'src/components/pet-avatar.tsx',
      'src/components/pet-placeholder.tsx',
      'src/components/stats-screen.tsx',
      'src/components/app-header.tsx',
      'src/app/index.tsx',
    ];
    for (const file of files) {
      const text = require('fs').readFileSync(require('path').resolve(file), 'utf8') as string;
      expect({ file, hit: /transform:\s*[^\n]*\?[^\n]*:\s*(undefined|null)\b/.test(text) }).toEqual({ file, hit: false });
    }
  });
});

describe('mini-games take the whole screen', () => {
  test('the flag turns on and off, and tells every listener', async () => {
    const store = require('@/utils/game-fullscreen') as typeof import('@/utils/game-fullscreen');
    const seen: boolean[] = [];
    function Probe() {
      seen.push(store.useGameFullscreen());
      return null;
    }
    await RNTL.render(<Probe />);
    await RNTL.act(async () => store.setGameFullscreen(true));
    await RNTL.act(async () => store.setGameFullscreen(false));
    expect(seen[0]).toBe(false);
    expect(seen).toContain(true);
    expect(seen[seen.length - 1]).toBe(false);
  });

  test('the app header (logo, tabs, Paw Tokens, bell) is not drawn while a game is open, and comes back after', async () => {
    size(844, 390);
    const store = require('@/utils/game-fullscreen') as typeof import('@/utils/game-fullscreen');
    const { AppHeader } = require('@/components/app-header') as typeof import('@/components/app-header');
    await RNTL.render(<AppHeader />);
    expect(RNTL.screen.queryByText('Productivity Pet')).toBeTruthy();
    await RNTL.act(async () => store.setGameFullscreen(true));
    expect(RNTL.screen.queryByText('Productivity Pet')).toBeNull();
    expect(RNTL.screen.queryByText('Home')).toBeNull();
    await RNTL.act(async () => store.setGameFullscreen(false));
    expect(RNTL.screen.queryByText('Productivity Pet')).toBeTruthy();
    expect(RNTL.screen.queryByText('Home')).toBeTruthy();
  });
});

describe('Kitty Catch sizes follow the play field', () => {
  test('the kitty never goes below 36 or above 72 px, the falling thing keeps its proportion, and touches pass through both', () => {
    const text = require('fs').readFileSync(require('path').resolve('src/components/mini-games/kitty-catch-game.tsx'), 'utf8') as string;
    expect(text).toMatch(/Math\.min\(72, Math\.max\(36,/);
    expect(text.match(/pointerEvents: 'none'/g)?.length).toBe(2); // the kitty and the falling thing
    expect(text).toMatch(/AREA_BORDER \* 2/); // the border is taken off the measured field, so the kitty is not drawn below its floor
  });
});

describe('notification channels', () => {
  test("no channel passes a sound string (on a channel it is a file name; 'default' logged \"Custom sound 'default' not found\")", () => {
    const text = require('fs').readFileSync(require('path').resolve('src/utils/pet-alerts.ts'), 'utf8') as string;
    const channelCalls = text.match(/setNotificationChannelAsync\([^)]*\{[\s\S]*?\n    \}\);/g) ?? [];
    expect(channelCalls.length).toBeGreaterThanOrEqual(3);
    for (const call of channelCalls) expect(call).not.toMatch(/^\s*sound:/m);
  });
});

describe('Memory Match in landscape', () => {
  const { computeMemoryMatchGridLayout } = require('@/utils/memory-match') as typeof import('@/utils/memory-match');
  // [window width, height] of a few real phones held sideways; the board is what is left under the score bar and the system bars.
  const boards: [number, number][] = [[667 - 100, 375 - 130], [800 - 100, 360 - 120], [915 - 100, 412 - 130], [844 - 100, 390 - 130]];

  test('every difficulty fits completely inside the board, with no overlap, using more columns than rows', () => {
    for (const cards of [16, 24, 32, 48])
      for (const [w, h] of boards) {
        const layout = computeMemoryMatchGridLayout(cards, w, h, 8)!;
        expect(layout.rows * layout.cardHeight + (layout.rows - 1) * 8).toBeLessThanOrEqual(h + 0.5);
        expect(layout.columns * layout.cardWidth + (layout.columns - 1) * 8).toBeLessThanOrEqual(w + 0.5);
        expect(layout.columns).toBeGreaterThanOrEqual(layout.rows);
        expect(layout.rows * layout.columns).toBeGreaterThanOrEqual(cards); // every card has a place
      }
  });

  test('the game only forces four Easy columns in portrait', () => {
    const text = require('fs').readFileSync(require('path').resolve('src/components/mini-games/memory-match-game.tsx'), 'utf8') as string;
    expect(text).toMatch(/portraitEasy = difficulty === 'easy' && !landscape/);
    expect(text).toMatch(/portraitEasy \? EASY_FORCED_COLUMNS : undefined/);
  });
});

describe('Shop on a phone held upright', () => {
  test('three accessory columns, slimmer category buttons, and a Pet Preview button that follows the scroll', () => {
    const text = require('fs').readFileSync(require('path').resolve('src/components/shop-screen.tsx'), 'utf8') as string;
    expect(text).toMatch(/const gridColumns = isShortLandscape \? sceneColumns : portraitPhone \? 3 : 4/);
    expect(text).toMatch(/const portraitCardWidth = Math\.floor\(\(Math\.min\(width, SHOP_MAX_WIDTH\) - Spacing\.two \* 4\) \/ 3\)/);
    expect(text).toMatch(/portraitPhone && !petUnwell \? \(\s*<View style=\{styles\.portraitPreviewBar\}>/); // a fixed strip above the scrolling page
    expect(text).toMatch(/!isDesktopPreview && !portraitPhone && !petUnwell/); // and no second copy inside the scroll in portrait
    expect(text).toMatch(/categoryTabPortrait: \{ paddingVertical: Spacing\.one \+ 2/);
  });

  test('three cards of that width fit a Samsung portrait width without overlap', () => {
    for (const width of [360, 384, 412, 430]) {
      const card = Math.floor((width - 8 * 4) / 3);
      expect(card * 3 + 8 * 2).toBeLessThanOrEqual(width - 16 + 1);
      expect(card).toBeGreaterThanOrEqual(100); // room for the name, price and a Buy button
    }
  });
});
