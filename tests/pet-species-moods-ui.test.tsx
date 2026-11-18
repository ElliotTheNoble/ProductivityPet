import * as RNTL from '@testing-library/react-native';
import { StyleSheet } from 'react-native';

import { MoodIcon } from '@/components/mood-icon';
import { MOODS } from '@/utils/mood';
import { MOOD_CARD_ART } from '@/utils/pet-species-moods.generated';

// The mood picture follows the currently selected pet's animal: its own card (drawn as tall as the kitty's, bottom corners rounded, the Happy card's heart beside it), and the
// kitty's own sheet exactly as before. (Pictures are drawn as plain markers carrying their source and size.)

let mockSpecies = 'cat';
jest.mock('@/hooks/use-pet-family', () => ({ usePassiveSelectedSpecies: () => mockSpecies }));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style }: { source: unknown; style: unknown }) => <V testID="picture" accessibilityLabel={(source as { testUri?: string })?.testUri ?? String(source)} style={style} /> };
});

const uri = (source: unknown) => (source as { testUri?: string })?.testUri ?? String(source);
const pictures = () => RNTL.screen.getAllByTestId('picture');
const styleOf = (node: { props: Record<string, any> }) => StyleSheet.flatten(node.props.style) as Record<string, number>;

let mounted = false;
// The first call draws the icon; later calls re-draw the SAME tree with other props, like the real screens.
async function show(species: string, mood: (typeof MOODS)[number], size: number) {
  mockSpecies = species;
  const element = <MoodIcon mood={mood} size={size} />;
  if (mounted) {
    await RNTL.screen.rerender(element);
    return;
  }
  await RNTL.render(element);
  mounted = true;
}

afterEach(() => {
  RNTL.cleanup();
  mounted = false;
});

describe('the mood picture of the selected pet', () => {
  test('the kitty uses its own mood sheet, cropped as before (one picture, the whole sheet drawn and cropped by its frame)', async () => {
    await show('cat', 'Calm', 64);
    expect(pictures()).toHaveLength(1);
    expect(uri(pictures()[0].props.accessibilityLabel)).toMatch(/pet_moods/);
    const style = styleOf(pictures()[0]);
    expect(style.width).toBeCloseTo((1945 * 64) / 320, 5);
    expect(style.height).toBeCloseTo((809 * 64) / 320, 5);
  });

  test.each(['shiba', 'turtle', 'panda', 'rat', 'duck'])('%s: each of the six moods shows that animal\'s own card, as tall as the kitty\'s, with rounded bottom corners', async (species) => {
    for (const mood of MOODS) {
      await show(species, mood, 72);
      const art = MOOD_CARD_ART[species as keyof typeof MOOD_CARD_ART][mood];
      const first = pictures()[0];
      expect([species, mood, first.props.accessibilityLabel]).toEqual([species, mood, uri(art.source)]);
      const style = styleOf(first);
      const kittyHeight = (380 * 72) / 320;
      expect(style.height).toBeCloseTo(kittyHeight, 5); // the same height as the kitty's card, so rows and pickers keep their height
      expect(style.width / style.height).toBeCloseTo(art.width / art.height, 5); // never stretched
      // its frame is the card itself, with the bottom corners rounded (the English label that used to hide them is never shown)
      const frame = styleOf(first.parent as any);
      expect(frame.borderBottomLeftRadius).toBeGreaterThan(0);
      expect(frame.borderBottomRightRadius).toBeGreaterThan(0);
      expect(frame.borderBottomLeftRadius).toBeCloseTo((32 * kittyHeight) / art.height, 5);
      expect(frame.width).toBeCloseTo((art.cardWidth * kittyHeight) / art.height, 5);
      expect(Math.abs(styleOf(first).left + (art.cardLeft * kittyHeight) / art.height)).toBeLessThan(1e-6);
      // only the Happy card has the heart beside it, drawn whole in its own unclipped strip
      expect(pictures()).toHaveLength(mood === 'Happy' ? 2 : 1);
    }
  });

  test('the Happy heart is drawn beside the card, not inside the rounded frame (so nothing is cut), at the same picture scale', async () => {
    await show('duck', 'Happy', 72);
    const [main, side] = pictures();
    const art = MOOD_CARD_ART.duck.Happy;
    const scale = styleOf(main).height / art.height;
    const strip = styleOf(side.parent as any);
    expect(strip.left).toBeCloseTo(art.cardWidth * scale, 5); // starts exactly where the card ends
    expect(strip.width).toBeCloseTo((art.width - art.cardLeft - art.cardWidth) * scale, 5);
    expect(styleOf(side).width).toBeCloseTo(styleOf(main).width, 5); // the same picture, shifted to show only the strip
    expect(styleOf(side).left).toBeCloseTo(-(art.cardLeft + art.cardWidth) * scale, 5);
    expect(strip.borderBottomLeftRadius ?? 0).toBe(0);
  });

  test('switching the selected pet changes the artwork on the next draw, and the mood value shown is the same', async () => {
    await show('panda', 'Tired', 56);
    expect(pictures()[0].props.accessibilityLabel).toBe(uri(MOOD_CARD_ART.panda.Tired.source));
    await show('rat', 'Tired', 56);
    expect(pictures()[0].props.accessibilityLabel).toBe(uri(MOOD_CARD_ART.rat.Tired.source));
    await show('cat', 'Tired', 56);
    expect(pictures()[0].props.accessibilityLabel).toMatch(/pet_moods/);
  });
});
