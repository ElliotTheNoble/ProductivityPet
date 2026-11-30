import * as RNTL from '@testing-library/react-native';

import { EggCarePreview, EggCarePreviewEntry } from '@/components/egg-care-preview';
import { PetPlaceholder } from '@/components/pet-placeholder';
import { translate } from '@/i18n';
import { hasTutorialTarget, resetTutorialTargets, tutorialTarget } from '@/utils/tutorial-targets';

// Phase 13d: while the pet is an egg, Home offers a small "After hatching" entry that opens a faded, NON-interactive picture of the care area (the four bars and Feed / Play / Rest).
// The real bars and buttons stay hidden for an egg, nothing is saved, and every other stage is unchanged.

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});

const ReactNative = require('react-native') as typeof import('react-native');
const fs = require('fs');
const path = require('path');
const read = (rel: string): string => fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
const en = (key: string, params?: Record<string, string | number>) => translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => translate('es', key as never, params as never);
const settle = () => RNTL.act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });

beforeEach(() => {
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
});
afterEach(() => {
  RNTL.cleanup();
  resetTutorialTargets();
  jest.restoreAllMocks();
});

// Does this element, or anything above it, react to a press or click?
function pressableAbove(node: { props: Record<string, unknown>; parent: unknown } | null): boolean {
  let n = node as { props?: Record<string, unknown>; parent?: unknown } | null;
  while (n) {
    const p = n.props ?? {};
    if (typeof p.onPress === 'function' || typeof p.onClick === 'function' || typeof p.onPressIn === 'function' || typeof p.onResponderRelease === 'function') return true;
    n = (n.parent as typeof n) ?? null;
  }
  return false;
}

describe('the picture itself', () => {
  test('it shows the four bars and the three buttons in Home\'s own order, a title, a note and an "unlocks after hatching" badge', async () => {
    await RNTL.render(<EggCarePreview />);
    for (const label of ['Hunger', 'Cleanliness', 'Happiness', 'Energy']) expect(RNTL.screen.getByText(label, { includeHiddenElements: true })).toBeTruthy();
    for (const label of ['Feed', 'Play', 'Rest']) expect(RNTL.screen.getByText(label, { includeHiddenElements: true })).toBeTruthy();
    expect(RNTL.screen.getByText(en('eggPreviewTitle'), { includeHiddenElements: true })).toBeTruthy();
    expect(RNTL.screen.getByText(en('eggPreviewBadge'), { includeHiddenElements: true })).toBeTruthy();
    expect(RNTL.screen.getByText(en('eggPreviewText'), { includeHiddenElements: true })).toBeTruthy();
    // the bars come first (Hunger, Cleanliness, Happiness, Energy), then the buttons (Feed, Play, Rest)
    const order = JSON.stringify(RNTL.screen.toJSON());
    const at = (needle: string) => order.indexOf(needle);
    expect(at('egg-care-preview-bar-hunger')).toBeLessThan(at('egg-care-preview-bar-cleanliness'));
    expect(at('egg-care-preview-bar-cleanliness')).toBeLessThan(at('egg-care-preview-bar-happiness'));
    expect(at('egg-care-preview-bar-happiness')).toBeLessThan(at('egg-care-preview-bar-energy'));
    expect(at('egg-care-preview-bar-energy')).toBeLessThan(at('egg-care-preview-feed'));
    expect(at('egg-care-preview-feed')).toBeLessThan(at('egg-care-preview-play'));
    expect(at('egg-care-preview-play')).toBeLessThan(at('egg-care-preview-rest'));
  });

  test('screen readers get ONE clear sentence (the pieces of the picture are hidden from them), saying that nothing can be used yet', async () => {
    await RNTL.render(<EggCarePreview />);
    const root = RNTL.screen.getByTestId('egg-care-preview');
    expect(root.props.accessibilityRole).toBe('summary');
    expect(root.props.accessibilityLabel).toContain(en('eggPreviewTitle'));
    expect(root.props.accessibilityLabel).toContain(en('eggPreviewA11y'));
    expect(en('eggPreviewA11y')).toMatch(/cannot be used yet/);
    expect(RNTL.screen.getByTestId('egg-care-preview-picture', { includeHiddenElements: true }).props.accessibilityElementsHidden).toBe(true);
  });

  test('it is NOT interactive: the picture ignores touches, nothing in it (or above it) can be pressed, and it has no callbacks to give', async () => {
    await RNTL.render(<EggCarePreview />);
    const picture = RNTL.screen.getByTestId('egg-care-preview-picture', { includeHiddenElements: true });
    expect(picture.props.pointerEvents).toBe('none');
    for (const label of ['Hunger', 'Cleanliness', 'Happiness', 'Energy', 'Feed', 'Play', 'Rest']) {
      expect([label, pressableAbove(RNTL.screen.getByText(label, { includeHiddenElements: true }))]).toEqual([label, false]);
    }
    expect(RNTL.screen.queryAllByRole('button', { includeHiddenElements: true })).toHaveLength(0);
    // pressing the "buttons" does nothing at all (there is nothing to call)
    await RNTL.fireEvent.press(RNTL.screen.getByText('Feed', { includeHiddenElements: true }));
    await RNTL.fireEvent.press(RNTL.screen.getByText('Rest', { includeHiddenElements: true }));
    const code = read('src/components/egg-care-preview.tsx');
    const pictureOnly = code
      .slice(code.indexOf('export function EggCarePreview('), code.indexOf('export function EggCarePreviewEntry'))
      .replace(/\{\/\*[\s\S]*?\*\/\}/g, '')
      .replace(/\/\/[^\n]*/g, '');
    expect(pictureOnly).not.toMatch(/Pressable|onPress|onClick|TextInput/);
    expect(pictureOnly).toMatch(/pointerEvents="none"/);
  });

  test('it reads and writes nothing: no storage, no pet, needs, timers or tokens (it imports no app data code at all) and its numbers are fixed sample values', async () => {
    const code = read('src/components/egg-care-preview.tsx');
    expect(code).not.toMatch(/AsyncStorage|writeScoped|scopedKey|savePet|usePetFamily|pet-family|pet-profile|pet-needs|pet-feeding|pet-playing|pet-resting|paw-tokens/);
    const imports = [...code.matchAll(/from '(@\/utils\/[^']+)'/g)].map((m) => m[1]);
    expect(imports).toEqual(['@/utils/tutorial-targets']); // only the tutorial's registry of controls (it remembers a node; it reads and writes nothing)
    await RNTL.render(<EggCarePreview />);
    for (const value of ['80%', '70%', '85%', '90%']) expect(RNTL.screen.getByText(value, { includeHiddenElements: true })).toBeTruthy();
  });

  test('English and Spanish: every word of the picture exists in both languages', async () => {
    for (const key of ['eggPreviewEntry', 'eggPreviewHide', 'eggPreviewClose', 'eggPreviewTitle', 'eggPreviewText', 'eggPreviewBadge', 'eggPreviewA11y']) {
      expect([key, es(key) !== en(key), es(key).length > 0]).toEqual([key, true, true]);
    }
    for (const key of ['needHunger', 'needCleanliness', 'needHappiness', 'needEnergy', 'careFeed', 'carePlay', 'careRest']) expect([key, es(key).length > 0]).toEqual([key, true]);
    for (const key of ['eggPreviewEntry', 'eggPreviewHide', 'eggPreviewTitle', 'eggPreviewText', 'eggPreviewBadge']) {
      expect(en(key).length).toBeLessThanOrEqual(80); // short and friendly
      expect(es(key).length).toBeLessThanOrEqual(90);
    }
  });

  test('the main tutorial can use it later: it renders on its own (no pet, no providers) and a host can register it as a tutorial target', async () => {
    await RNTL.render(<EggCarePreview containerRef={tutorialTarget('care-row')} compact />);
    expect(RNTL.screen.getByTestId('egg-care-preview')).toBeTruthy();
    expect(hasTutorialTarget('care-row')).toBe(true);
    await RNTL.render(<EggCarePreview testID="another-preview" />);
    expect(RNTL.screen.getByTestId('another-preview')).toBeTruthy();
  });
});

describe('the "After hatching" entry', () => {
  test('it starts closed: only a small labelled button, none of the bars or buttons are shown, and it can be opened and closed again', async () => {
    await RNTL.render(<EggCarePreviewEntry />);
    const toggle = RNTL.screen.getByTestId('egg-care-preview-toggle');
    expect(toggle.props.accessibilityRole).toBe('button');
    expect(toggle.props.accessibilityLabel).toBe(en('eggPreviewEntry'));
    expect(toggle.props.accessibilityState.expanded).toBe(false);
    expect(RNTL.screen.queryByTestId('egg-care-preview')).toBeNull();
    expect(RNTL.screen.queryByText('Feed')).toBeNull();
    await RNTL.fireEvent.press(toggle);
    expect(RNTL.screen.getByTestId('egg-care-preview')).toBeTruthy();
    expect(RNTL.screen.getByTestId('egg-care-preview-toggle').props.accessibilityState.expanded).toBe(true);
    expect(RNTL.screen.getByTestId('egg-care-preview-toggle').props.accessibilityLabel).toBe(en('eggPreviewHide'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-toggle'));
    expect(RNTL.screen.queryByTestId('egg-care-preview')).toBeNull();
  });

  test('opening and closing it writes nothing to storage', async () => {
    const storage = require('@react-native-async-storage/async-storage');
    const AsyncStorage = storage.default ?? storage;
    const set = jest.spyOn(AsyncStorage, 'setItem');
    const multiSet = jest.spyOn(AsyncStorage, 'multiSet');
    await RNTL.render(<EggCarePreviewEntry />);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-toggle'));
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-toggle'));
    await settle();
    expect(set).not.toHaveBeenCalled();
    expect(multiSet).not.toHaveBeenCalled();
  });

  test('on a short window (a phone held sideways, a small phone) it opens as a sheet over Home instead, in its compact sizes, closed by "Got it" or the backdrop', async () => {
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 915, height: 412, scale: 1, fontScale: 1 });
    await RNTL.render(<EggCarePreviewEntry />);
    const toggle = RNTL.screen.getByTestId('egg-care-preview-toggle');
    expect(RNTL.screen.queryByTestId('egg-care-preview')).toBeNull();
    await RNTL.fireEvent.press(toggle);
    expect(RNTL.screen.getByTestId('egg-care-preview')).toBeTruthy();
    expect(RNTL.screen.getByTestId('egg-care-preview-toggle').props.accessibilityState.expanded).toBe(true);
    expect(RNTL.screen.getByTestId('egg-care-preview-toggle').props.accessibilityLabel).toBe(en('eggPreviewEntry')); // the entry keeps its name; the sheet has its own close button
    const feed = RNTL.screen.getByText('Feed', { includeHiddenElements: true });
    expect((ReactNative.StyleSheet.flatten(feed.props.style) as { fontSize: number }).fontSize).toBe(14);
    expect(RNTL.screen.getByLabelText(en('eggPreviewClose'))).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-close'));
    expect(RNTL.screen.queryByTestId('egg-care-preview')).toBeNull();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-toggle')); // open again and close with the backdrop
    expect(RNTL.screen.getByTestId('egg-care-preview')).toBeTruthy();
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-backdrop'));
    expect(RNTL.screen.queryByTestId('egg-care-preview')).toBeNull();
  });

  test('the entry button is at least 44 px tall, and a short window uses the sheet so Home\'s own layout (egg, bubble, buttons) is never resized by the picture', () => {
    const code = read('src/components/egg-care-preview.tsx');
    expect(Number(/entryButton: \{[^}]*minHeight: (\d+)/.exec(code)![1])).toBeGreaterThanOrEqual(44);
    expect(code).toContain('const sheet = height < SHEET_BELOW_HEIGHT;');
    expect(Number(/const SHEET_BELOW_HEIGHT = (\d+)/.exec(code)![1])).toBeGreaterThan(720); // every phone, in either orientation, and short desktop windows
    expect(code).toContain('{open && !sheet ? <EggCarePreview /> : null}');
  });
});

describe('on Home: an egg shows only the entry; every other stage is unchanged', () => {
  const show = async (props: Partial<React.ComponentProps<typeof PetPlaceholder>>) => {
    await RNTL.render(<PetPlaceholder stage="Egg" {...props} />);
    await settle();
  };

  test('an egg with the entry on: the small button is there, and NO real bar or Feed / Play / Rest button is (they stay hidden, exactly as before)', async () => {
    await show({ eggCarePreview: true });
    expect(RNTL.screen.getByTestId('egg-care-preview-toggle')).toBeTruthy();
    for (const label of ['Hunger', 'Cleanliness', 'Happiness', 'Energy', 'Feed', 'Play', 'Rest']) expect([label, RNTL.screen.queryByText(label)]).toEqual([label, null]);
    expect(RNTL.screen.queryAllByRole('button').filter((b) => /Feed|Play|Rest/.test(String(b.props.accessibilityLabel ?? '')))).toHaveLength(0);
  });

  test('opened, the picture appears but is still not usable: no care callback exists for an egg, and pressing the picture\'s Feed / Play / Rest does nothing', async () => {
    const onFeed = jest.fn();
    const onPlay = jest.fn();
    const onRest = jest.fn();
    // Home passes NO care props for an egg (see hideCare in @/app/index.tsx): the same here
    await show({ eggCarePreview: true });
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('egg-care-preview-toggle'));
    for (const label of ['Feed', 'Play', 'Rest']) {
      const node = RNTL.screen.getByText(label, { includeHiddenElements: true });
      expect([label, pressableAbove(node)]).toEqual([label, false]);
      await RNTL.fireEvent.press(node);
    }
    expect(onFeed).not.toHaveBeenCalled();
    expect(onPlay).not.toHaveBeenCalled();
    expect(onRest).not.toHaveBeenCalled();
    expect(RNTL.screen.queryAllByRole('button').map((b) => b.props.accessibilityLabel)).toEqual([en('eggPreviewHide')]); // the only button is the entry's own toggle
  });

  test('without the flag (rooms, or any caller that does not ask) an egg shows nothing extra', async () => {
    await show({});
    expect(RNTL.screen.queryByTestId('egg-care-preview-toggle')).toBeNull();
    await RNTL.cleanup();
    await show({ eggCarePreview: false });
    expect(RNTL.screen.queryByTestId('egg-care-preview-toggle')).toBeNull();
  });

  test('a hatched pet never shows it, even if the flag were passed by mistake: the real bars and buttons are used instead', async () => {
    for (const stage of ['Hatchling', 'Baby', 'Young', 'Adult'] as const) {
      await RNTL.render(
        <PetPlaceholder stage={stage} hatchedAt="2025-01-01T00:00:00.000Z" eggCarePreview hunger={60} cleanliness={70} happiness={80} energy={90} onFeed={() => undefined} onPlay={() => undefined} onRest={() => undefined} />
      );
      await settle();
      expect([stage, RNTL.screen.queryByTestId('egg-care-preview-toggle')]).toEqual([stage, null]);
      expect([stage, RNTL.screen.queryByText('Hunger') !== null, RNTL.screen.queryByText('Feed') !== null]).toEqual([stage, true, true]);
      await RNTL.cleanup();
    }
  });

  test('Home passes the flag only for the egg shown (and never for a deceased pet), and every real care prop is still withheld from an egg', () => {
    const home = read('src/app/index.tsx');
    expect(home).toContain('eggCarePreview={isDisplayedEgg && !isDeceased}');
    expect(home).toContain('const hideCare = isDisplayedEgg || isDeceased;');
    for (const line of [
      'hunger={hideCare ? undefined : petProfile?.hunger}',
      'cleanliness={hideCare ? undefined : petProfile?.cleanliness}',
      'happiness={hideCare ? undefined : petProfile?.happiness}',
      'energy={hideCare ? undefined : petProfile?.energy}',
      'onFeed={hideCare ? undefined : handleFeed}',
      'onPlay={hideCare ? undefined : handlePlay}',
      'onRest={hideCare ? undefined : handleRest}',
    ]) expect(home).toContain(line);
    const room = read('src/components/pet-room.tsx');
    expect(room).toContain('eggCarePreview={eggCarePreview}');
  });

  test('the tutorial (Phase 13f-3) reuses THIS component for an Egg\'s Care step and draws nothing of its own: one flagged step, no copy of the bars or buttons', () => {
    // (this used to assert the tutorial did not mention the preview yet; 13f-3 is the phase that integrates it)
    expect(read('src/utils/tutorial-steps.ts')).toMatch(/eggPreview: true/);
    expect((read('src/utils/tutorial-steps.ts').match(/eggPreview: true/g) ?? []).length).toBe(1);
    const overlay = read('src/components/tutorial-overlay.tsx');
    expect(overlay).toMatch(/import \{ EggCarePreview \} from '@\/components\/egg-care-preview';/);
    expect(overlay).not.toMatch(/EggCarePreviewEntry|egg-care-preview-bar|needHunger|careFeed/);
  });
});
