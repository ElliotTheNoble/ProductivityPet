import * as RNTL from '@testing-library/react-native';

import { RoomPet } from '@/components/room-pet';
import { getStageImage } from '@/components/pet-placeholder';
import { getHealthArt } from '@/utils/pet-health-art';
import { getRoomPetArt } from '@/utils/room-pet-art';
import { SPECIES_ACTIVITY_ART } from '@/utils/pet-species-activities.generated';
import { SPECIES_HEALTH_ART } from '@/utils/pet-species-health.generated';

// A newer animal in Study Room, Gym, Bedroom and Kitchen: its own activity picture for its stage, standing on the normal picture's floor line, with Sick / Critical winning, an Egg
// staying the shared Egg, and the kitty still cropped from its own sheets. (Pictures are drawn as plain markers carrying their source.)

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style }: { source: unknown; style: unknown }) => <V testID="picture" accessibilityLabel={(source as { testUri?: string })?.testUri ?? String(source)} style={style} /> };
});

const BOX = { width: 300, height: 300 };
const uri = (source: unknown) => (source as { testUri?: string })?.testUri ?? String(source);
const ROOMS = { 'study-room': 'study', gym: 'gym', bedroom: 'sleeping', kitchen: 'cleaning' } as const;
const STAGES = ['Hatchling', 'Baby', 'Young', 'Adult'] as const;

let mounted = false;
async function show(props: Partial<React.ComponentProps<typeof RoomPet>>) {
  const element = <RoomPet roomSlug="gym" stage="Baby" {...props} />;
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

describe('a newer animal in a room', () => {
  test('shows its own activity picture for each animal, room and stage', async () => {
    for (const species of ['shiba', 'turtle', 'panda', 'rat', 'duck'] as const) {
      for (const [room, activity] of Object.entries(ROOMS) as [keyof typeof ROOMS, (typeof ROOMS)[keyof typeof ROOMS]][]) {
        for (const stage of STAGES) {
          await show({ species, roomSlug: room, stage });
          expect([species, room, stage, shown()]).toEqual([species, room, stage, uri(SPECIES_ACTIVITY_ART[species][activity][stage].source)]);
        }
      }
    }
  });

  test('Sick / Critical wins over the activity picture in every room, and the picture is placed inside its box on the normal picture\'s floor line', async () => {
    for (const room of Object.keys(ROOMS) as (keyof typeof ROOMS)[]) {
      await show({ species: 'rat', roomSlug: room, stage: 'Adult', healthState: 'sick' });
      expect([room, shown()]).toEqual([room, uri(SPECIES_HEALTH_ART.rat.sick.Adult.source)]);
      await show({ species: 'rat', roomSlug: room, stage: 'Adult', healthState: 'critical' });
      expect([room, shown()]).toEqual([room, uri(SPECIES_HEALTH_ART.rat.critical.Adult.source)]);
      await show({ species: 'rat', roomSlug: room, stage: 'Adult', healthState: 'healthy' });
      expect([room, shown()]).toEqual([room, uri(SPECIES_ACTIVITY_ART.rat[ROOMS[room]].Adult.source)]);
    }
    for (const room of Object.keys(ROOMS) as (keyof typeof ROOMS)[]) {
      await show({ species: 'duck', roomSlug: room, stage: 'Hatchling' });
      const style = require('react-native').StyleSheet.flatten(RNTL.screen.getByTestId('picture').props.style) as { height: number; transform: { translateY: number }[] };
      const top = (BOX.height - style.height) / 2 + style.transform[0].translateY;
      expect(top).toBeGreaterThanOrEqual(-1e-6); // never above its box
      expect(top + style.height).toBeLessThanOrEqual(BOX.height + 1e-6); // never below it
    }
  });

  test('an Egg stays the shared Egg picture, and the Living Room and Bathroom keep what they showed (normal / Dirty)', async () => {
    await show({ species: 'panda', roomSlug: 'gym', stage: 'Egg' });
    expect(shown()).toBe(uri(getStageImage('Egg').source));
    await show({ species: 'panda', roomSlug: 'bathroom', stage: 'Young' });
    expect(shown()).toBe(uri(getStageImage('Young', false, false, 'panda').source));
    await show({ species: 'panda', roomSlug: 'bathroom', stage: 'Young', isDirty: true, needsBath: true });
    expect(shown()).not.toBe(uri(getStageImage('Young', false, false, 'panda').source));
  });
});

describe('the Kitchen landscape lift', () => {
  const translate = () => {
    const style = require('react-native').StyleSheet.flatten(RNTL.screen.getByTestId('picture').props.style) as { transform: { translateY: number }[] };
    return style.transform[0].translateY;
  };
  const withWindow = (width: number, height: number) => jest.spyOn(require('react-native'), 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
  const floorShift = (species: 'duck', room: keyof typeof ROOMS, stage: 'Baby' | 'Young') => {
    const { speciesFloorShift } = require('@/utils/pet-species') as typeof import('@/utils/pet-species');
    const art = SPECIES_ACTIVITY_ART[species][ROOMS[room]][stage];
    return speciesFloorShift(species, stage, art.width / art.height, BOX.width, BOX.height);
  };
  afterEach(() => jest.restoreAllMocks());

  test('in landscape (915 x 412) the Baby cleaning picture is drawn 30 px higher than its floor line', async () => {
    withWindow(915, 412);
    await show({ species: 'duck', roomSlug: 'kitchen', stage: 'Baby' });
    expect(translate()).toBeCloseTo(floorShift('duck', 'kitchen', 'Baby') - 30, 6);
  });

  test('in portrait the same picture is not lifted', async () => {
    withWindow(390, 844);
    await show({ species: 'duck', roomSlug: 'kitchen', stage: 'Baby' });
    expect(translate()).toBeCloseTo(floorShift('duck', 'kitchen', 'Baby'), 6);
  });

  test('in landscape neither Young in the Kitchen nor the Baby in the Gym is lifted', async () => {
    withWindow(915, 412);
    await show({ species: 'duck', roomSlug: 'kitchen', stage: 'Young' });
    expect(translate()).toBeCloseTo(floorShift('duck', 'kitchen', 'Young'), 6);
    await show({ species: 'duck', roomSlug: 'gym', stage: 'Baby' });
    expect(translate()).toBeCloseTo(floorShift('duck', 'gym', 'Baby'), 6);
  });
});

describe('the kitty in a room', () => {
  test('is still cropped from its own room sheet (one big picture drawn and cropped by its frame), never a newer animal\'s', async () => {
    for (const room of Object.keys(ROOMS) as (keyof typeof ROOMS)[]) {
      await show({ roomSlug: room, stage: 'Adult' });
      const art = getRoomPetArt(room, 'Adult');
      expect([room, shown()]).toEqual([room, uri(art.source)]);
      expect(shown()).not.toMatch(/species/);
    }
    await show({ roomSlug: 'gym', stage: 'Adult', healthState: 'sick' });
    expect(shown()).toBe(uri((getHealthArt('Adult', 'sick') as { source: unknown }).source));
  });
});
