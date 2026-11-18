import * as RNTL from '@testing-library/react-native';

import { PetAvatar } from '@/components/pet-avatar';
import { RoomPet } from '@/components/room-pet';
import { getStageImage } from '@/components/pet-placeholder';
import { getSpeciesBathingFrame } from '@/utils/pet-species-bathing';
import { SPECIES_DIRTY_ART } from '@/utils/pet-species-dirty.generated';
import { SPECIES_HEALTH_ART } from '@/utils/pet-species-health.generated';
import { getHealthArt } from '@/utils/pet-health-art';

// A Sick / Critical newer animal: its own picture in the Bathroom, the other rooms and the small avatars, winning over a live bath frame, the 30-minute clean pose
// and Dirty (priority: Deceased, Critical / Sick, bathing, clean pose, Dirty, normal); the kitty unchanged. (Pictures are drawn as plain markers carrying their source.)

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

const ANIMALS = ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const;
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;

describe('a Sick or Critical newer animal in a room', () => {
  test('shows its own Sick / Critical picture for each animal and stage in the Bathroom and in another room', async () => {
    for (const species of ANIMALS) {
      for (const stage of STAGES) {
        for (const state of ['sick', 'critical'] as const) {
          for (const roomSlug of ['bathroom', 'gym'] as const) {
            await show({ species, stage, roomSlug, healthState: state });
            expect([species, stage, state, roomSlug, shown()]).toEqual([species, stage, state, roomSlug, uri(SPECIES_HEALTH_ART[species][state][stage].source)]);
          }
        }
        await show({ species, stage, healthState: 'healthy' });
        expect([species, stage, shown()]).toEqual([species, stage, uri(getStageImage(stage, false, false, species).source)]);
      }
    }
  });

  test('Sick / Critical wins over Dirty, over a live bath frame and over the clean pose held after a bath', async () => {
    await show({ species: 'rat', stage: 'Adult', healthState: 'sick', isDirty: true, needsBath: true });
    expect(shown()).toBe(uri(SPECIES_HEALTH_ART.rat.sick.Adult.source));
    await show({ species: 'rat', stage: 'Adult', healthState: 'critical', bathingFrame: { step: 'soap', stepNumber: 2 } });
    expect(shown()).toBe(uri(SPECIES_HEALTH_ART.rat.critical.Adult.source));
    await show({ species: 'rat', stage: 'Adult', healthState: 'sick', isShowingBathDryHold: true, needsBath: false });
    expect(shown()).toBe(uri(SPECIES_HEALTH_ART.rat.sick.Adult.source));
  });

  test('once healthy again the rest of the order applies: bath frame, then the clean pose, then Dirty, then normal; a Deceased pet is the memorial', async () => {
    await show({ species: 'duck', stage: 'Young', healthState: 'healthy', bathingFrame: { step: 'rinse', stepNumber: 3 } });
    expect(shown()).toBe(uri(getSpeciesBathingFrame('duck', 'rinse', 3, 'Young').source));
    await show({ species: 'duck', stage: 'Young', healthState: 'healthy', isShowingBathDryHold: true, needsBath: false });
    expect(shown()).toBe(uri(getSpeciesBathingFrame('duck', 'dry', 5, 'Young').source));
    await show({ species: 'duck', stage: 'Young', healthState: 'healthy', isDirty: true, needsBath: true });
    expect(shown()).toBe(uri(SPECIES_DIRTY_ART.duck.Young.source));
    await show({ species: 'duck', stage: 'Young', healthState: 'healthy' });
    expect(shown()).toBe(uri(getStageImage('Young', false, false, 'duck').source));
    await show({ species: 'duck', stage: 'Young', healthState: 'deceased', isDirty: true });
    expect(shown()).not.toMatch(/species\/duck/);
  });

  test('an Egg is never sick, and the picture sits on the normal picture\'s floor line inside its box', async () => {
    await show({ species: 'panda', stage: 'Egg', healthState: 'critical' });
    expect(shown()).toBe(uri(getStageImage('Egg').source));
    await show({ species: 'panda', stage: 'Adult', healthState: 'critical' });
    const style = require('react-native').StyleSheet.flatten(RNTL.screen.getByTestId('picture').props.style) as { width: number; height: number; transform: { translateY: number }[] };
    const shift = style.transform[0].translateY;
    expect((BOX.height - style.height) / 2 + shift + style.height).toBeLessThanOrEqual(BOX.height + 1e-6); // never below its box
    expect((BOX.height - style.height) / 2 + shift).toBeGreaterThanOrEqual(-1e-6); // never above it
  });
});

describe('the kitty', () => {
  test('still shows its own Sick / Critical picture in the Bathroom, never a newer animal\'s', async () => {
    for (const state of ['sick', 'critical'] as const) {
      await show({ stage: 'Adult', healthState: state });
      expect(shown()).toBe(uri((getHealthArt('Adult', state) as { source: unknown }).source));
      expect(shown()).not.toMatch(/species/);
    }
  });
});

describe('the small avatars', () => {
  // (each avatar is drawn by re-rendering the same tree with other props, like the real screens)
  async function avatar(props: Partial<React.ComponentProps<typeof PetAvatar>>) {
    const element = <PetAvatar stage="Young" size={64} {...props} />;
    if (mounted) await RNTL.screen.rerender(element);
    else {
      await RNTL.render(element);
      mounted = true;
    }
  }

  test('a newer animal shows its Sick / Critical picture, a healthy one its normal picture, and the kitty is unchanged', async () => {
    for (const species of ANIMALS) {
      for (const state of ['sick', 'critical'] as const) {
        await avatar({ species, healthState: state });
        expect([species, state, shown()]).toEqual([species, state, uri(SPECIES_HEALTH_ART[species][state].Young.source)]);
      }
      await avatar({ species, healthState: 'healthy' });
      expect([species, shown()]).toEqual([species, uri(getStageImage('Young', false, false, species).source)]);
    }
    await avatar({ species: 'cat', healthState: 'sick' });
    expect(shown()).toBe(uri((getHealthArt('Young', 'sick') as { source: unknown }).source));
  });
});
