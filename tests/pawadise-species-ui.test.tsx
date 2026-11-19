import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { PawadiseFarewell } from '@/components/pawadise-farewell';
import { PostcardViewer } from '@/components/pawadise-postcard-views';
import { translate } from '@/i18n';
import { POSTCARD_DESIGNS_BY_SPECIES } from '@/utils/pawadise-art';
import { getFarewellScenes, FAREWELL_DEPARTURE_HOLD_MS } from '@/utils/pawadise-farewell';

// The farewell and the postcard viewer show the artwork of the pet that RETIRED or SENT the card (never of whichever pet is selected), for the kitty and the five newer animals.
// (Pictures are drawn as plain markers carrying their source.)

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return {
    Image: ({ source, style, accessibilityLabel, contentPosition }: { source: unknown; style: unknown; accessibilityLabel?: string; contentPosition?: unknown }) => (
      <V testID="picture" accessibilityLabel={accessibilityLabel} accessibilityHint={JSON.stringify(contentPosition ?? null)} accessibilityValue={{ text: (source as { testUri?: string })?.testUri ?? String(source) }} style={style} />
    ),
  };
});
jest.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => true }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));

const ReactNative = require('react-native') as typeof import('react-native');
const size = (width: number, height: number) => jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
const en = (key: Parameters<typeof translate>[1]) => translate('en', key);
const uri = (source: unknown) => String((source as { testUri?: string })?.testUri ?? source);
const pictures = () => screen.getAllByTestId('picture').map((p) => ({ source: p.props.accessibilityValue.text as string, label: p.props.accessibilityLabel as string | undefined, style: ReactNative.StyleSheet.flatten(p.props.style as never) as Record<string, number> }));
const press = async (label: string) => {
  await fireEvent.press(screen.getByLabelText(label));
  await act(async () => {
    jest.advanceTimersByTime(400); // past the short lock that stops one press advancing twice
  });
};

beforeEach(() => jest.useFakeTimers());
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

const SPECIES = ['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck'] as const;

describe('the farewell of the pet that was just retired', () => {
  test.each(SPECIES)('%s: her own character stands in front of the entrance, three messages, then her own departure scene for about five seconds, then it ends once', async (species) => {
    size(390, 844);
    const scenes = getFarewellScenes(species)!;
    const onDone = jest.fn();
    await render(<PawadiseFarewell species={species} onDone={onDone} />);

    let shown = pictures();
    expect(shown.map((p) => p.source)).toEqual([uri(scenes.background), uri(scenes.character)]);
    expect(shown[1].label).toBe(species === 'cat' ? en('fwAlt') : en('fwAltPet')); // the kitty keeps her own wording
    await press(en('fwAriaNext'));
    await press(en('fwAriaNext'));
    expect(onDone).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByLabelText(en('fwAriaGoodbye'))); // the third message: on to the departure (the clock is not moved, so the hold is timed from here)

    shown = pictures();
    expect(shown.map((p) => p.source)).toContain(uri(scenes.leaves));
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(FAREWELL_DEPARTURE_HOLD_MS - 100);
    });
    expect(onDone).not.toHaveBeenCalled();
    await act(async () => {
      jest.advanceTimersByTime(200);
    });
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test.each(SPECIES.flatMap((s) => [[s, 390, 844], [s, 915, 412]] as const))('%s at %i x %i: the departure scene shows the shared part of the picture (46% tall, 20% wide), except the Panda on a tall screen (41%)', async (species, width, height) => {
    size(width, height);
    await render(<PawadiseFarewell species={species} onDone={jest.fn()} />);
    await press(en('fwAriaNext'));
    await press(en('fwAriaNext'));
    await fireEvent.press(screen.getByLabelText(en('fwAriaGoodbye')));
    const leaves = screen.getAllByTestId('picture').find((p) => p.props.accessibilityValue.text === uri(getFarewellScenes(species)!.leaves))!;
    const expected = height > width ? (species === 'panda' ? '41%' : '46%') : '20%';
    expect(JSON.parse(leaves.props.accessibilityHint)).toEqual({ left: expected, top: '50%' });
  });

  test.each(SPECIES)('%s: Skip ends the farewell at once, exactly once', async (species) => {
    size(390, 844);
    const onDone = jest.fn();
    await render(<PawadiseFarewell species={species} onDone={onDone} />);
    await fireEvent.press(screen.getByLabelText(en('fwSkipAria')));
    expect(onDone).toHaveBeenCalledTimes(1);
  });

  test.each(SPECIES.flatMap((s) => [[s, 390, 844], [s, 915, 412]] as const))('%s at %i x %i: the whole visible character is on the screen, at her real proportions (never cropped or stretched)', async (species, width, height) => {
    size(width, height);
    const scenes = getFarewellScenes(species)!;
    await render(<PawadiseFarewell species={species} onDone={jest.fn()} />);
    const character = pictures()[1].style;
    expect(character.width / character.height).toBeCloseTo(scenes.characterAspectRatio, 6);
    const vis = scenes.characterVisible;
    expect(character.left + vis.left * character.width).toBeGreaterThanOrEqual(-0.5);
    expect(character.left + vis.right * character.width).toBeLessThanOrEqual(width + 0.5);
    const top = height - character.bottom - character.height + vis.top * character.height;
    expect(top).toBeGreaterThanOrEqual(-0.5);
    expect(height - character.bottom - (1 - vis.bottom) * character.height).toBeLessThanOrEqual(height + 0.5);
  });

  test('a species with no farewell shows nothing and ends at once; and the screen reads the retiring pet\'s species, never the selected pet', async () => {
    size(390, 844);
    const onDone = jest.fn();
    await render(<PawadiseFarewell species="dragon" onDone={onDone} />);
    expect(onDone).toHaveBeenCalledTimes(1);
    expect(screen.queryAllByTestId('picture')).toHaveLength(0);

    const fs = require('fs');
    const section = fs.readFileSync('src/components/pawadise-section.tsx', 'utf8') as string;
    expect(section).toContain('getFarewellScenes(pending.entry.species)'); // the pet that was just retired
    expect(section).toContain('setFarewell(pending.entry.species)');
    expect(section).toContain('<PawadiseFarewell species={farewell}');
    expect(section).not.toMatch(/useSelectedSpecies|usePassiveSelectedSpecies|getSelectedPet/); // the selected pet plays no part
  });
});

describe('the postcard viewer shows the design the card was saved with', () => {
  const card = (key: string) => ({ id: `card-${key}`, petId: 'pet-away', image: key, title: 'Greetings from Pawadise!', message: '', receivedAt: '2026-03-10T15:00:00.000Z' });

  test.each([['cat', 1], ['cat', 10], ['shiba', 1], ['shiba', 15], ['turtle', 7], ['panda', 5], ['rat', 1], ['rat', 13], ['duck', 4]] as const)(
    '%s postcard %i: the front crops its own picture to the FRONT region, flipping shows the BACK region of the same picture and flips back',
    async (species, number) => {
      size(390, 844);
      const design = POSTCARD_DESIGNS_BY_SPECIES[species][number - 1];
      await render(<PostcardViewer card={card(design.key)} petLabel="Pet" onClose={jest.fn()} />);
      const region = (r: { x: number; y: number; width: number; height: number }) => {
        const [picture] = pictures();
        expect(picture.source).toBe(uri(design.source));
        const scale = picture.style.width / design.sheetWidth;
        expect(picture.style.height / design.sheetHeight).toBeCloseTo(scale, 6); // the sheet is never stretched
        expect(picture.style.left).toBeCloseTo(-r.x * scale, 6);
        expect(picture.style.top).toBeCloseTo(-r.y * scale, 6);
      };
      region(design.front);
      await press(en('pcFlipToBack'));
      region(design.back);
      await press(en('pcFlipToFront'));
      region(design.front);
    }
  );

  test('at 915 x 412 (the compact layout) the same crops are used and the card fits its box', async () => {
    size(915, 412);
    const design = POSTCARD_DESIGNS_BY_SPECIES.rat[12];
    await render(<PostcardViewer card={card(design.key)} petLabel="Pet" onClose={jest.fn()} />);
    const [picture] = pictures();
    const scale = picture.style.width / design.sheetWidth;
    expect(picture.style.left).toBeCloseTo(-design.front.x * scale, 6);
    expect(design.front.width * scale).toBeLessThanOrEqual(620 + 0.5); // never wider than the viewer's own maximum
    expect(design.front.height * scale).toBeLessThanOrEqual(412);
  });
});
