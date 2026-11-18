import * as RNTL from '@testing-library/react-native';

import { RoomPet } from '@/components/room-pet';
import { bathOverflowAllowance, getSpeciesBathingFrame, speciesBathingScale } from '@/utils/pet-species-bathing';
import { SPECIES_BATHING_ART } from '@/utils/pet-species-bathing.generated';

// The Bathroom for the newer animals: the live Soap / Rinse / Blow Dry frame, the clean Dry pose after a bath, one pet size across the frames, and the
// kitty's own bathing pictures being used exactly as before. (Pictures are drawn as plain markers carrying their source and size.)

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style }: { source: unknown; style: unknown }) => <V testID="picture" accessibilityLabel={(source as { testUri?: string })?.testUri ?? String(source)} style={style} /> };
});

const BOX = { width: 300, height: 300 };
// In the test runner a picture file is a small object carrying its path; that path is what tells two pictures apart.
const uri = (source: unknown) => (source as { testUri?: string })?.testUri ?? String(source);

let mounted = false;
// The first call draws the pet and gives its box a size; later calls re-draw the SAME pet with other props (the box keeps its size), like the real screen.
async function show(props: Partial<React.ComponentProps<typeof RoomPet>>) {
  const element = <RoomPet roomSlug="bathroom" stage="Baby" {...props} />;
  if (mounted) {
    await RNTL.screen.rerender(element);
    return;
  }
  await RNTL.render(element);
  mounted = true;
  await RNTL.act(async () => {
    RNTL.screen.root!.props.onLayout({ nativeEvent: { layout: BOX } });
  });
}
const pictureStyle = () => {
  const node = RNTL.screen.getByTestId('picture');
  const flat = require('react-native').StyleSheet.flatten(node.props.style) as { width: number; height: number };
  return { source: node.props.accessibilityLabel as string, width: flat.width, height: flat.height };
};

describe('a newer animal in the Bathroom', () => {
  afterEach(() => {
    RNTL.cleanup();
    mounted = false;
  });

  test('each Soap, Rinse and Blow Dry frame shows that animal\'s own picture for its stage, frame by frame', async () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of ['Hatchling', 'Baby', 'Young', 'Adult'] as const) {
        for (const step of ['soap', 'rinse', 'dry'] as const) {
          for (const stepNumber of [1, 3, 5]) {
            await show({ species, stage, bathingFrame: { step, stepNumber } });
            expect([species, stage, step, stepNumber, pictureStyle().source]).toEqual([species, stage, step, stepNumber, uri(SPECIES_BATHING_ART[species][step][stepNumber][stage].source)]);
          }
        }
      }
    }
  });

  test('the pet keeps one scale from frame to frame (the scale of its stage, in the window it is shown in), is anchored at the bottom centre, and nothing is stretched', async () => {
    const window = require('react-native').Dimensions.get('window') as { width: number; height: number };
    for (const species of ['rat', 'duck', 'shiba'] as const) {
      let scale = 0;
      for (const [step, n] of [['soap', 1], ['soap', 5], ['rinse', 3], ['dry', 1], ['dry', 5]] as const) {
        await show({ species, stage: 'Young', bathingFrame: { step, stepNumber: n } });
        const frame = getSpeciesBathingFrame(species, step, n, 'Young');
        const picture = SPECIES_BATHING_ART[species][step][n].Young;
        const drawn = pictureStyle();
        const expected = speciesBathingScale(frame, BOX.width, BOX.height, bathOverflowAllowance(window.width, window.height));
        expect(drawn.width / picture.width).toBeCloseTo(expected, 5);
        expect(drawn.height / picture.height).toBeCloseTo(expected, 5); // not stretched
        scale = scale || expected;
        expect(drawn.width / picture.width).toBeCloseTo(scale, 5); // the same scale in every frame
        const parent = require('react-native').StyleSheet.flatten(RNTL.screen.getByTestId('picture').parent!.props.style) as { justifyContent: string; alignItems: string };
        expect([parent.justifyContent, parent.alignItems]).toEqual(['flex-end', 'center']); // bottom centre: bubbles grow upward and sideways only
      }
    }
  });

  test('after a bath the clean Dry pose (frame 5) is shown, unless the pet needs a bath again; with no bath going on it is her normal picture', async () => {
    await show({ species: 'rat', stage: 'Adult', isShowingBathDryHold: true, needsBath: false });
    expect(pictureStyle().source).toBe(uri(SPECIES_BATHING_ART.rat.dry[5].Adult.source));
    await show({ species: 'rat', stage: 'Adult', isShowingBathDryHold: true, needsBath: true });
    expect(pictureStyle().source).not.toBe(uri(SPECIES_BATHING_ART.rat.dry[5].Adult.source));
    await show({ species: 'rat', stage: 'Adult' });
    expect(pictureStyle().source).not.toMatch(/bathing/);
  });

  test('an Egg is never bathed, and other rooms are unchanged (the normal picture)', async () => {
    await show({ species: 'duck', stage: 'Egg', bathingFrame: { step: 'soap', stepNumber: 3 } });
    expect(pictureStyle().source).not.toBe(uri(SPECIES_BATHING_ART.duck.soap[3].Hatchling.source));
    await show({ species: 'duck', stage: 'Baby', roomSlug: 'gym', bathingFrame: { step: 'soap', stepNumber: 3 } });
    expect(pictureStyle().source).not.toBe(uri(SPECIES_BATHING_ART.duck.soap[3].Baby.source));
  });
});

describe('how big the pet is while bathing (capped compromise)', () => {
  const ANIMALS = ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const;
  const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;

  test('the allowance is generous upright (the tool buttons are far above) and tight on a short landscape phone', () => {
    expect(bathOverflowAllowance(390, 844)).toBe(1.2);
    expect(bathOverflowAllowance(412, 915)).toBe(1.2);
    for (const [w, h] of [[667, 375], [800, 360], [915, 412]]) expect(bathOverflowAllowance(w, h)).toBe(1.02);
    expect(bathOverflowAllowance(1280, 720)).toBe(1.1);
  });

  test('upright: the biggest bubble frame reaches at most 20% past the box (the free space above it is 29-36%), the pet is bigger than before and never bigger than its clean pose in the box', () => {
    for (const species of ANIMALS) {
      for (const stage of STAGES) {
        const frame = getSpeciesBathingFrame(species, 'soap', 3, stage);
        const box = 244; // the Bathroom box on a 390 x 844 phone
        const scale = speciesBathingScale(frame, box, box, 1.2);
        const referenceFit = Math.min(box / frame.referenceWidth, box / frame.referenceHeight);
        const cleanFit = Math.min(box / frame.cleanWidth, box / frame.cleanHeight);
        expect(scale).toBeGreaterThanOrEqual(referenceFit - 1e-9); // never smaller than the old sizing
        expect(scale).toBeLessThanOrEqual(cleanFit + 1e-9); // never bigger than the clean pose fitted to the box
        expect(frame.referenceWidth * scale).toBeLessThanOrEqual(box * 1.2 + 0.5);
        expect(frame.referenceHeight * scale).toBeLessThanOrEqual(box * 1.2 + 0.5); // bubbles never reach more than 20% past the box
      }
    }
  });

  test('the Rat and the Duck (the smallest before) grow by at least 15% upright, and every animal gains', () => {
    for (const species of ['rat', 'duck'] as const) {
      for (const stage of STAGES) {
        const frame = getSpeciesBathingFrame(species, 'dry', 5, stage);
        const box = 244;
        const before = Math.min(box / frame.referenceWidth, box / frame.referenceHeight);
        expect([species, stage, speciesBathingScale(frame, box, box, 1.2) / before >= 1.15]).toEqual([species, stage, true]);
      }
    }
    for (const species of ANIMALS) for (const stage of STAGES) {
      const frame = getSpeciesBathingFrame(species, 'dry', 5, stage);
      const before = Math.min(244 / frame.referenceWidth, 244 / frame.referenceHeight);
      expect(speciesBathingScale(frame, 244, 244, 1.2)).toBeGreaterThanOrEqual(before - 1e-9);
    }
  });

  test('on a short landscape phone the bubbles reach at most 2% past the box (the tool buttons are about 7% away, so 8 px or more stay clear), so the pet is nearly as before', () => {
    for (const species of ANIMALS) {
      for (const stage of STAGES) {
        const frame = getSpeciesBathingFrame(species, 'rinse', 2, stage);
        const box = 175; // the Bathroom box at 915 x 412
        const scale = speciesBathingScale(frame, box, box, bathOverflowAllowance(915, 412));
        expect(frame.referenceWidth * scale).toBeLessThanOrEqual(box * 1.02 + 0.5);
        expect(frame.referenceHeight * scale).toBeLessThanOrEqual(box * 1.02 + 0.5);
      }
    }
  });

  test("Home's clean pose is fitted to its box like a normal picture (no bubbles, no tool buttons there)", () => {
    const frame = getSpeciesBathingFrame('rat', 'dry', 5, 'Adult');
    expect(speciesBathingScale(frame, 260, 260, 1.2, 'clean')).toBeCloseTo(Math.min(260 / frame.cleanWidth, 260 / frame.cleanHeight), 9);
  });
});

describe('the kitty in the Bathroom', () => {
  afterEach(() => {
    RNTL.cleanup();
    mounted = false;
  });

  test('still uses its own bathing sheets (cropped on screen), never the new pictures', async () => {
    const { getBathingStepArt } = require('@/utils/bathing-stage-art') as typeof import('@/utils/bathing-stage-art');
    await show({ stage: 'Adult', bathingFrame: { step: 'soap', stepNumber: 2 } });
    const expected = getBathingStepArt('soap', 2, 'Adult');
    expect(pictureStyle().source).toBe(uri(expected.source));
    expect(pictureStyle().width).toBeGreaterThan(BOX.width); // the whole sheet is drawn, then cropped by its frame
    await show({ species: 'cat', stage: 'Baby', isShowingBathDryHold: true, needsBath: false });
    expect(pictureStyle().source).toBe(uri(getBathingStepArt('dry', 5, 'Baby').source));
  });
});
