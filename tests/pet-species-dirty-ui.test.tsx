import * as RNTL from '@testing-library/react-native';

import { RoomPet } from '@/components/room-pet';
import { getStageImage } from '@/components/pet-placeholder';
import { getSpeciesBathingFrame } from '@/utils/pet-species-bathing';
import { SPECIES_ACTIVITY_ART } from '@/utils/pet-species-activities.generated';
import { SPECIES_DIRTY_ART } from '@/utils/pet-species-dirty.generated';

// A dirty newer animal in the Bathroom: its own Dirty picture, with the live bath frames and the 30-minute clean pose still taking priority, and the kitty
// unchanged. (Pictures are drawn as plain markers carrying their source.)

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style }: { source: unknown; style: unknown }) => <V testID="picture" accessibilityLabel={(source as { testUri?: string })?.testUri ?? String(source)} style={style} /> };
});

const BOX = { width: 300, height: 300 };
const uri = (source: unknown) => (source as { testUri?: string })?.testUri ?? String(source);

let mounted = false;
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
const shown = () => RNTL.screen.getByTestId('picture').props.accessibilityLabel as string;

afterEach(() => {
  RNTL.cleanup();
  mounted = false;
});

describe('a dirty newer animal in the Bathroom', () => {
  test('shows its own Dirty picture for each animal and stage, and its normal picture when clean', async () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const stage of ['Hatchling', 'Baby', 'Young', 'Adult'] as const) {
        await show({ species, stage, isDirty: true, needsBath: true });
        expect([species, stage, shown()]).toEqual([species, stage, uri(SPECIES_DIRTY_ART[species][stage].source)]);
        await show({ species, stage, isDirty: false });
        expect([species, stage, shown()]).toEqual([species, stage, uri(getStageImage(stage, false, false, species).source)]);
      }
    }
  });

  test('other rooms never show the Dirty picture (the kitty is the same), and an Egg is never dirty', async () => {
    await show({ species: 'duck', stage: 'Baby', roomSlug: 'gym', isDirty: true });
    // (the Gym shows the Duck's own gym picture since the room-activity phase: still never the Dirty one)
    expect(shown()).not.toBe(uri(SPECIES_DIRTY_ART.duck.Baby.source));
    expect(shown()).toBe(uri(SPECIES_ACTIVITY_ART.duck.gym.Baby.source));
    await show({ species: 'duck', stage: 'Egg', isDirty: true });
    expect(shown()).toBe(uri(getStageImage('Egg').source));
  });

  test('a live bath frame wins over the Dirty picture, and so does the clean pose held for 30 minutes after a bath (unless the pet needs a bath again)', async () => {
    await show({ species: 'rat', stage: 'Adult', isDirty: true, needsBath: true, bathingFrame: { step: 'soap', stepNumber: 2 } });
    expect(shown()).toBe(uri(getSpeciesBathingFrame('rat', 'soap', 2, 'Adult').source));
    await show({ species: 'rat', stage: 'Adult', isDirty: true, needsBath: false, isShowingBathDryHold: true });
    expect(shown()).toBe(uri(getSpeciesBathingFrame('rat', 'dry', 5, 'Adult').source));
    await show({ species: 'rat', stage: 'Adult', isDirty: true, needsBath: true, isShowingBathDryHold: true });
    expect(shown()).toBe(uri(SPECIES_DIRTY_ART.rat.Adult.source));
  });
});

describe('the kitty in the Bathroom', () => {
  test('still shows its own Dirty picture when dirty (never a newer animal\'s)', async () => {
    await show({ stage: 'Adult', isDirty: true });
    expect(shown()).toBe(uri(getStageImage('Adult', true).source));
    expect(shown()).not.toMatch(/species/);
    await show({ stage: 'Adult', isDirty: false });
    expect(shown()).toBe(uri(getStageImage('Adult', false).source));
  });
});
