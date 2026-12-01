import * as RNTL from '@testing-library/react-native';
import { Animated } from 'react-native';

import { PetPlaceholder, getStageImage } from '@/components/pet-placeholder';
import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';
import { SPECIES_HEALTH_ART } from '@/utils/pet-species-health.generated';
import { TOY_POSES } from '@/utils/toys/toy-art.generated';
import { toyPoseLayout, toyPoseMotion } from '@/utils/toys/toy-pose';

// While a toy session runs, the Home pet is shown PLAYING with that toy (one picture, moved as a whole) instead of its normal picture and instead of a separate toy beside it; the pet's
// ill picture and the other priorities still win; the kitty's hat and bow hide and come back; reduced motion keeps it still. (Pictures are drawn as plain markers carrying their source.)

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style }: { source: unknown; style: unknown }) => <V testID="picture" accessibilityValue={{ text: (source as { testUri?: string })?.testUri ?? String(source) }} style={style} /> };
});
let mockReduced = false;
jest.mock('@/hooks/use-reduced-motion', () => ({ useReducedMotion: () => mockReduced }));

const ReactNative = require('react-native') as typeof import('react-native');
const uri = (source: unknown) => String((source as { testUri?: string })?.testUri ?? source);
const BOX = 150;
const sources = () => RNTL.screen.getAllByTestId('picture').map((p) => p.props.accessibilityValue.text as string);
const collar = Object.keys(PET_ACCESSORY_ART).find((id) => PET_ACCESSORY_ART[id].slot === 'neckCollar')!;

// The first rendered element matching a test (the pet's picture box, whose layout handler gives the pet its size).
type Node = { props: Record<string, unknown>; children?: unknown[] };
function findNode(node: unknown, test: (n: Node) => boolean): Node | null {
  const n = node as Node;
  if (!n || typeof n !== 'object') return null;
  if (test(n)) return n;
  for (const child of n.children ?? []) {
    const found = findNode(child, test);
    if (found) return found;
  }
  return null;
}

let mounted = false;
async function show(props: Partial<React.ComponentProps<typeof PetPlaceholder>>) {
  const element = <PetPlaceholder stage="Adult" hatchedAt="2025-01-01T00:00:00.000Z" {...props} />;
  if (mounted) {
    await RNTL.screen.rerender(element);
    return;
  }
  await RNTL.render(element);
  mounted = true;
  const wrap = findNode(RNTL.screen.root, (n) => n.props.collapsable === false && typeof n.props.onLayout === 'function')!;
  await RNTL.act(async () => {
    (wrap.props.onLayout as (e: unknown) => void)({ nativeEvent: { layout: { x: 0, y: 0, width: BOX, height: BOX } } });
  });
}

beforeEach(() => {
  mockReduced = false;
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
});
afterEach(() => {
  RNTL.cleanup();
  mounted = false;
  jest.restoreAllMocks();
});

describe('the pet playing with its toy', () => {
  test.each([
    ['duck', 'duck-toy-swim-ring', 1],
    ['rat', 'rat-toy-cheese-wedge', 1],
    ['panda', 'panda-toy-bamboo-hoop', 5],
    ['shiba', 'shiba-toy-teddy-bear', 1],
    ['turtle', 'turtle-toy-waterfall', 18],
  ] as const)('a %s with %s shows ITS playing picture, and nothing else beside it (no separate toy, no normal picture)', async (species, toyId, slot) => {
    await show({ species, toyId });
    expect(sources()).toEqual([uri(TOY_POSES[species][slot].source)]); // exactly one picture: the pet playing
    expect(sources()).not.toContain(uri(getStageImage('Adult', false, false, species).source));
  });

  test('the kitty with a kitty toy shows her playing picture (the mouse is slot 1) and nothing else', async () => {
    await show({ toyId: 'cat-toy-mouse' });
    expect(sources()).toEqual([uri(TOY_POSES.cat[1].source)]);
    expect(sources()).not.toContain(uri(getStageImage('Adult').source));
  });

  test('it is sized for the stage and stands on the normal picture\'s floor line (the layout maths, on screen)', async () => {
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', stage: 'Baby' });
    const normal = getStageImage('Baby', false, false, 'duck');
    const pose = TOY_POSES.duck[1];
    const want = toyPoseLayout('duck', 'Baby', pose, normal.aspectRatio, BOX, BOX, 1)!;
    const style = ReactNative.StyleSheet.flatten(RNTL.screen.getAllByLabelText(/out to play/)[0].props.style) as Record<string, number>;
    expect([style.left, style.top, style.width, style.height].map((n) => +n.toFixed(4))).toEqual([want.left, want.top, want.width, want.height].map((n) => +n.toFixed(4)));
    expect(style.position).toBe('absolute');
  });

  test('when the session ends the normal picture comes straight back', async () => {
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring' });
    expect(sources()).toHaveLength(1);
    await show({ species: 'duck' });
    expect(sources()).toEqual([uri(getStageImage('Adult', false, false, 'duck').source)]);
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring' });
    expect(sources()).toEqual([uri(TOY_POSES.duck[1].source)]);
  });
});

describe('what still comes first, and when nothing special happens', () => {
  test('a Sick or Critical pet keeps its own ill picture (the toy waits), a memorial stays a memorial, an Egg never plays', async () => {
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', healthState: 'sick' });
    expect(sources()).toEqual([uri(SPECIES_HEALTH_ART.duck.sick.Adult.source)]);
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', healthState: 'critical' });
    expect(sources()).toEqual([uri(SPECIES_HEALTH_ART.duck.critical.Adult.source)]);
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', healthState: 'healthy' });
    expect(sources()).toEqual([uri(TOY_POSES.duck[1].source)]); // healthy again: playing resumes
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', isMemorial: true });
    expect(sources()).not.toContain(uri(TOY_POSES.duck[1].source));
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', stage: 'Egg' });
    expect(sources()).not.toContain(uri(TOY_POSES.duck[1].source));
  });

  test('a toy of another animal or with no pose yet changes nothing (the normal picture stays)', async () => {
    await show({ species: 'duck', toyId: 'cat-toy-mouse' });
    expect(sources()).toEqual([uri(getStageImage('Adult', false, false, 'duck').source)]);
    await show({ species: 'panda', toyId: 'panda-toy-tire-swing' });
    expect(sources()).toEqual([uri(getStageImage('Adult', false, false, 'panda').source)]);
    await show({ species: 'shiba', toyId: 'shiba-toy-shiba-doll' });
    expect(sources()).toEqual([uri(getStageImage('Adult', false, false, 'shiba').source)]);
  });
});

describe('the toy pose and the 30-minute "just bathed" clean pose', () => {
  const justBathed = (secondsAgo = 20) => new Date(Date.now() - secondsAgo * 1000).toISOString(); // the clean pose lasts 60 seconds

  test.each([['cat', 'cat-toy-mouse'], ['duck', 'duck-toy-swim-ring'], ['shiba', 'shiba-toy-teddy-bear']] as const)(
    '%s: the toy pose temporarily covers the clean pose, and the very same clean pose is back when the toy session ends (its bath time is never touched)',
    async (species, toyId) => {
      const bathedAt = justBathed();
      await show({ species, lastBathCompletedAt: bathedAt });
      const clean = sources();
      expect(clean).toHaveLength(1);
      expect(clean[0]).not.toBe(uri(getStageImage('Adult', false, false, species).source)); // the clean pose, not the normal picture
      await show({ species, lastBathCompletedAt: bathedAt, toyId });
      expect(sources()).toEqual([uri(TOY_POSES[species][1].source)]); // playing
      await show({ species, lastBathCompletedAt: bathedAt }); // the 60 seconds are over: the same bath time is passed, the clean pose is back
      expect(sources()).toEqual(clean);
    },
  );

  test("the clean pose is still ended by its own 30 minutes, whatever the toy did: a bath older than 30 minutes never shows it again", async () => {
    const old = justBathed(61);
    await show({ lastBathCompletedAt: old, toyId: 'cat-toy-mouse' });
    expect(sources()).toEqual([uri(TOY_POSES.cat[1].source)]);
    await show({ lastBathCompletedAt: old });
    expect(sources()).toEqual([uri(getStageImage('Adult').source)]); // the normal picture: the hold had already run out by itself
  });

  test('Sick, Critical and a memorial still beat both the toy pose and the clean pose; the "just hatched" intro and an Egg are protected from the toy pose', async () => {
    const bathedAt = justBathed();
    await show({ species: 'duck', lastBathCompletedAt: bathedAt, toyId: 'duck-toy-swim-ring', healthState: 'sick' });
    expect(sources()).toEqual([uri(SPECIES_HEALTH_ART.duck.sick.Adult.source)]);
    await show({ species: 'duck', lastBathCompletedAt: bathedAt, toyId: 'duck-toy-swim-ring', healthState: 'critical' });
    expect(sources()).toEqual([uri(SPECIES_HEALTH_ART.duck.critical.Adult.source)]);
    await show({ species: 'duck', lastBathCompletedAt: bathedAt, toyId: 'duck-toy-swim-ring', isMemorial: true });
    expect(sources()).not.toContain(uri(TOY_POSES.duck[1].source));
    await show({ species: 'duck', lastBathCompletedAt: bathedAt, toyId: 'duck-toy-swim-ring', stage: 'Egg' });
    expect(sources()).not.toContain(uri(TOY_POSES.duck[1].source));
    // a pet that has just hatched shows its hatch intro for 5 seconds: no toy pose over it
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', stage: 'Hatchling', hatchedAt: new Date().toISOString() });
    expect(sources()).not.toContain(uri(TOY_POSES.duck[1].source));
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring', stage: 'Hatchling', hatchedAt: '2025-01-01T00:00:00.000Z' }); // long hatched: it plays
    expect(sources()).toEqual([uri(TOY_POSES.duck[1].source)]);
  });
});

describe('the kitty\'s hat and bow', () => {
  test('hidden while the playing picture shows, and back by themselves when it ends (nothing saved is touched)', async () => {
    await show({ equippedAccessoryIds: [collar] });
    expect(sources()).toHaveLength(2); // her picture and her collar
    await show({ equippedAccessoryIds: [collar], toyId: 'cat-toy-mouse' });
    expect(sources()).toEqual([uri(TOY_POSES.cat[1].source)]); // the playing picture only
    await show({ equippedAccessoryIds: [collar] });
    expect(sources()).toHaveLength(2);
    expect(sources()[0]).toBe(uri(getStageImage('Adult').source));
  });
});

describe('worn accessories and the "just bathed" clean pose', () => {
  const justBathed = (secondsAgo = 20) => new Date(Date.now() - secondsAgo * 1000).toISOString(); // the clean pose lasts 60 seconds
  const species = ['cat', 'duck', 'shiba', 'panda', 'rat', 'turtle'] as const;

  test.each(species.flatMap((s) => (['Baby', 'Adult'] as const).map((stage) => [s, stage] as const)))(
    '%s %s: the hat and bow are not drawn over the clean pose and come back by themselves when its 30 minutes are over (nothing is unequipped)',
    async (animal, stage) => {
      const worn = [collar];
      await show({ species: animal, stage, equippedAccessoryIds: worn });
      const normal = sources();
      await show({ species: animal, stage, equippedAccessoryIds: worn, lastBathCompletedAt: justBathed() });
      const clean = sources();
      expect(clean).toHaveLength(1); // the clean picture only, no accessory on it
      expect(clean[0]).not.toBe(normal[0]);
      expect(worn).toEqual([collar]); // the saved choice is never touched
      await show({ species: animal, stage, equippedAccessoryIds: worn, lastBathCompletedAt: justBathed(61) }); // the hold has run out by itself
      expect(sources()).toEqual(normal);
    },
  );

  test('a bath that needs doing again, and a refresh in the middle of the post-bath time, behave the same: accessories only follow the picture being shown', async () => {
    const bathedAt = justBathed();
    await show({ equippedAccessoryIds: [collar], lastBathCompletedAt: bathedAt, needsBath: true }); // needs a new bath: the normal picture, so the collar is back
    expect(sources()).toHaveLength(2);
    await show({ equippedAccessoryIds: [collar], lastBathCompletedAt: bathedAt, needsBath: false });
    expect(sources()).toHaveLength(1);
  });
});

describe('the gentle movement', () => {
  // Animated is spied on so the timings can be read: the bob (2.4 s: 1.2 up, 1.2 down) and the sway (3.6 s: 1.8 each way), eased, on the native driver, looping.
  const poseTimings = (spy: jest.SpyInstance) => spy.mock.calls.filter(([, config]) => [1200, 1800].includes(config.duration)).map(([, config]) => config);

  test('a bob of 2.4 s and a sway of 3.6 s, smooth easing, native driver, looping', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    const loop = jest.spyOn(Animated, 'loop');
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring' });
    const timings = poseTimings(timing);
    expect(timings.map((c) => [c.duration, c.toValue])).toEqual([[1200, 1], [1200, 0], [1800, 1], [1800, -1]]);
    for (const c of timings) {
      expect(c.useNativeDriver).toBe(true);
      expect(typeof c.easing).toBe('function');
      expect(c.easing(0.5)).toBeCloseTo(0.5, 6); // in-out sine: even at the middle, slow at both ends
      expect(c.easing(0.1)).toBeLessThan(0.1);
    }
    expect(loop.mock.calls.length).toBeGreaterThanOrEqual(2); // both movements loop for as long as the picture shows
  });

  test('the distances are 3% of the box height up and 1.2% of its width sideways (capped at 10 and 4 px); it starts on the floor', async () => {
    const interpolate = jest.spyOn(Animated.Value.prototype, 'interpolate');
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring' });
    const { bobPx, swayPx } = toyPoseMotion(BOX, BOX);
    expect(bobPx).toBe(4.5);
    expect(swayPx).toBe(1.8);
    const ranges = interpolate.mock.calls.map(([config]) => config.outputRange);
    expect(ranges).toEqual([[0, -bobPx], [-swayPx, swayPx]]); // up from the floor (never below it), and a little each way
    const transform = ReactNative.StyleSheet.flatten(RNTL.screen.getAllByLabelText(/out to play/)[0].props.style).transform as Record<string, number>[];
    expect(transform[0].translateY).toBe(0); // starts on the floor line
    expect(transform[1].translateX).toBeCloseTo(-swayPx, 6);
  });

  test('with reduced motion on, the picture stays still: no movement is started', async () => {
    mockReduced = true;
    const timing = jest.spyOn(Animated, 'timing');
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring' });
    expect(sources()).toEqual([uri(TOY_POSES.duck[1].source)]); // still shown
    expect(poseTimings(timing)).toHaveLength(0);
  });

  test('the movement stops when the picture goes away', async () => {
    const timing = jest.spyOn(Animated, 'timing');
    await show({ species: 'duck', toyId: 'duck-toy-swim-ring' });
    const before = poseTimings(timing).length;
    await show({ species: 'duck' }); // session over: the picture unmounts (its loops are stopped by its cleanup)
    await RNTL.act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    expect(poseTimings(timing).length).toBe(before); // nothing new is started
  });
});
