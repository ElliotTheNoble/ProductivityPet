import * as RNTL from '@testing-library/react-native';

import { en, es } from '@/i18n';
import { ROOM_PREVIEW_ART, type RoomPreviewSlot, type RoomPreviewSpecies } from '@/utils/room-preview-art.generated';
import { SPECIES_IDS } from '@/utils/pet-species';
import { getRoomPreviews, ROOMS, useRoomPreviews } from '@/components/rooms-card';
import { ASSIGNABLE_ROOMS } from '@/utils/assigned-task-room';
import { ROOMS as ROOM_DATA, TASK_ROOM_LABELS, isRoomSlug, roomNameLabel, roomTasksTitle } from '@/utils/rooms';

// Phase 13e: each animal's own six room cards (Living Room, Study Room, Gym, Bedroom, Bathroom, Cleaning) are shown for the selected pet, and the room that used to be called Kitchen is shown as
// "Cleaning" / "Limpieza" while its internal name, route, saved data and background stay exactly as they were.

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source }: { source: unknown }) => <V testID="picture" accessibilityLabel={String(source)} /> };
});
jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }), usePathname: () => '/rooms', useLocalSearchParams: () => ({}), Link: 'Link' }));
let mockSpecies: string = 'cat';
// the pet data: not loaded yet (null) or a family whose one selected pet is the mocked animal; the cards are drawn without pictures until it has loaded
let mockLoaded: boolean = true;
const mockFamily = () => ({ version: 1, selectedPetId: 'p', pets: [{ id: 'p', ...(mockSpecies === 'cat' ? {} : { species: mockSpecies }) }], wallet: { pawTokens: 0 } });
const mockListeners: ((family: unknown) => void)[] = [];
// selecting another pet: the family changes and everyone listening is told
const selectPet = (species: string) => RNTL.act(async () => { mockSpecies = species; mockListeners.forEach((listener) => listener(mockFamily())); });
jest.mock('@/utils/pet-family', () => ({
  ...jest.requireActual('@/utils/pet-family'),
  peekFamily: () => (mockLoaded ? mockFamily() : null),
  subscribeToFamily: (listener: (family: unknown) => void) => {
    mockListeners.push(listener);
    return () => {
      const at = mockListeners.indexOf(listener);
      if (at >= 0) mockListeners.splice(at, 1);
    };
  },
}));

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const ROOT = process.cwd();
const read = (rel: string): string => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sha = (b: any) => crypto.createHash('sha256').update(b).digest('hex');
const SLOTS: RoomPreviewSlot[] = ['living', 'study', 'gym', 'bedroom', 'bathroom', 'cleaning'];
const SPECIES = SPECIES_IDS as readonly RoomPreviewSpecies[];
const NAMES = ['Living Room', 'Study Room', 'Gym', 'Bedroom', 'Bathroom', 'Kitchen'];

function webpSize(file: any): { width: number; height: number } {
  let at = 12;
  while (at + 8 <= file.length) {
    const kind = file.toString('ascii', at, at + 4);
    const size = file.readUInt32LE(at + 4);
    if (kind === 'VP8X') return { width: 1 + file.readUIntLE(at + 12, 3), height: 1 + file.readUIntLE(at + 15, 3) };
    if (kind === 'VP8L') {
      const bits = file.readUInt32LE(at + 9);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    if (kind === 'VP8 ') return { width: file.readUInt16LE(at + 14) & 0x3fff, height: file.readUInt16LE(at + 16) & 0x3fff };
    at += 8 + size + (size % 2);
  }
  throw new Error('not a WebP picture');
}

type Pieces = { quality: number; species: Record<string, { sheet: string; sheetSha256: string; cards: Record<string, { left: number; top: number; width: number; height: number; rgbaSha256: string; webpBytes: number; psnrDb: number }> }> };
const pieces = JSON.parse(read('assets/images/rooms/previews/pieces.json')) as Pieces;

afterEach(() => {
  RNTL.cleanup();
  mockSpecies = 'cat';
  mockLoaded = true;
  mockListeners.length = 0;
});

describe('the artwork: six cards for each of the six animals', () => {
  test('every animal has all six cards (36 pictures), every picture is its own file, and the table matches the files on disk', () => {
    const sources = new Set<number>();
    for (const species of SPECIES) {
      for (const slot of SLOTS) {
        const art = ROOM_PREVIEW_ART[species][slot];
        sources.add(art.source);
        const file = fs.readFileSync(path.join(ROOT, `assets/images/rooms/previews/${species}/${slot}.webp`));
        expect([species, slot, webpSize(file)]).toEqual([species, slot, { width: art.width, height: art.height }]);
        expect(art.width).toBeGreaterThan(470);
        expect(art.height).toBeGreaterThan(470);
        expect(file.length).toBe(pieces.species[species].cards[slot].webpBytes);
      }
    }
    expect(sources.size).toBe(36);
  });

  test('each animal uses ITS OWN sheet (the right file for the right animal) and every sheet is unchanged since it was cut', () => {
    const expected: Record<string, string> = { cat: 'kitty_room_preview.png', shiba: 'shiba_room_preview.png', turtle: 'trutle_room_preview.png', panda: 'panda_room_preview.png', rat: 'rat_room_preview.png', duck: 'duck_room_preview.png' };
    for (const species of SPECIES) {
      const info = pieces.species[species];
      expect([species, info.sheet]).toEqual([species, `assets/images/rooms/backgrounds/species_preview_room/${expected[species]}`]);
      expect([species, sha(fs.readFileSync(path.join(ROOT, info.sheet)))]).toEqual([species, info.sheetSha256]);
    }
  });

  test('each card is exactly the right crop of the right sheet: the six cards read left to right, top row then bottom row (Living Room, Study Room, Gym, Bedroom, Bathroom, Cleaning), with the original pixels', () => {
    const { PNG } = require('pngjs');
    for (const species of SPECIES) {
      const png = PNG.sync.read(fs.readFileSync(path.join(ROOT, pieces.species[species].sheet)));
      expect([png.width, png.height]).toEqual([1536, 1024]);
      let previous: { left: number; top: number } | null = null;
      for (const [i, slot] of SLOTS.entries()) {
        const box = pieces.species[species].cards[slot];
        // the grid: three cards across the top half, three across the bottom half, in reading order
        expect([species, slot, box.top + box.height / 2 < png.height / 2]).toEqual([species, slot, i < 3]);
        if (previous && i !== 3) expect(box.left).toBeGreaterThan(previous.left);
        previous = box;
        const rgba = (globalThis as any).Buffer.alloc(box.width * box.height * 4);
        for (let y = 0; y < box.height; y += 1) {
          const from = ((box.top + y) * png.width + box.left) * 4;
          png.data.copy(rgba, y * box.width * 4, from, from + box.width * 4);
        }
        expect([species, slot, sha(rgba)]).toEqual([species, slot, box.rgbaSha256]);
        expect(box.psnrDb).toBeGreaterThan(30); // the saved picture looks like the card
      }
    }
  });

  test('the whole set weighs about 3 MB (lossy quality 95, transparency kept exact), not the 16 MB of the six sheets', () => {
    let total = 0;
    for (const species of SPECIES) for (const slot of SLOTS) total += fs.statSync(path.join(ROOT, `assets/images/rooms/previews/${species}/${slot}.webp`)).size;
    expect(pieces.quality).toBe(95);
    expect(total).toBeLessThan(3.5 * 1024 * 1024);
    for (const species of SPECIES) for (const slot of SLOTS) expect(fs.statSync(path.join(ROOT, `assets/images/rooms/previews/${species}/${slot}.webp`)).size).toBeLessThan(130 * 1024);
  });

  test('the sheets are never loaded by the app (only the cut pictures are) and are left out of uploads; the older kitty cards are still on disk, untouched', () => {
    for (const file of ['src/components/rooms-card.tsx', 'src/components/room-hub-screen.tsx', 'src/app/_layout.tsx', 'src/utils/room-preview-art.generated.ts']) {
      expect(read(file)).not.toMatch(/require\([^)]*species_preview_room/);
    }
    expect(read('.easignore').split(String.fromCharCode(13)).join('')).toMatch(/^\/assets\/images\/rooms\/backgrounds\/species_preview_room\/$/m);
    for (const old of ['room_preview_living.png', 'room_preview_study.png', 'room_preview_gym.png', 'room_preview_bedroom.png', 'room_preview_bathroom.png', 'room_preview_kitchen.png', 'room_previews.png']) {
      expect([old, fs.existsSync(path.join(ROOT, 'assets/images/rooms', old))]).toEqual([old, true]);
    }
    expect(read('src/components/rooms-card.tsx')).not.toMatch(/room_preview_/);
  });
});

describe('the cards follow the selected animal', () => {
  test('getRoomPreviews gives six cards in the right order with the animal\'s own pictures; no animal ever shows another\'s card', () => {
    const seen = new Map<number, string>();
    for (const species of SPECIES) {
      const rooms = getRoomPreviews(species);
      expect(rooms.map((r) => r.name)).toEqual(NAMES);
      expect(rooms.map((r) => r.slug)).toEqual([null, 'study-room', 'gym', 'bedroom', 'bathroom', 'kitchen']);
      for (const [i, room] of rooms.entries()) {
        expect([species, room.name, room.source]).toEqual([species, room.name, ROOM_PREVIEW_ART[species][SLOTS[i]].source]);
        expect([species, room.name, seen.get(room.source as number) ?? species]).toEqual([species, room.name, species]); // this picture belongs to no other animal
        seen.set(room.source as number, species);
      }
    }
    expect(seen.size).toBe(36);
    expect(ROOMS.map((r) => r.source)).toEqual(getRoomPreviews('cat').map((r) => r.source)); // the exported list is the kitty's
    expect(getRoomPreviews('unknown' as never).map((r) => r.source)).toEqual(getRoomPreviews('cat').map((r) => r.source)); // an unknown animal is the kitty, as everywhere
    expect(getRoomPreviews(null).map((r) => r.name)).toEqual(NAMES); // the pet data is not known yet: the same six cards ...
    expect(getRoomPreviews(null).every((r) => r.source === null)).toBe(true); // ... with no picture, so a wrong animal's card is never drawn
  });

  test('until the pet data has loaded no picture is drawn (not even the kitty card); once it has, the six cards of the selected animal appear (a cold start straight into Rooms never flashes the wrong animal)', async () => {
    const { RoomsCard } = require('@/components/rooms-card') as typeof import('@/components/rooms-card');
    mockLoaded = false;
    mockSpecies = 'duck';
    await RNTL.render(<RoomsCard />);
    // the picture component is given no source at all (so nothing is drawn): its label is "null" in this stand-in
    expect(RNTL.screen.queryAllByTestId('picture').map((p) => p.props.accessibilityLabel as string).filter((label) => label !== 'null')).toEqual([]);
    expect(RNTL.screen.getAllByRole('button')).toHaveLength(6); // the six cards are there, only their pictures wait
    mockLoaded = true;
    await RNTL.act(async () => {
      mockListeners.forEach((listener) => listener(mockFamily()));
    });
    expect(RNTL.screen.getAllByTestId('picture').map((p) => p.props.accessibilityLabel as string)).toEqual(getRoomPreviews('duck').map((r) => String(r.source)));
  });

  test('the Rooms screen draws the selected pet\'s six cards and changes at once when another pet is selected (all six animals, and back)', async () => {
    const { RoomsCard } = require('@/components/rooms-card') as typeof import('@/components/rooms-card');
    mockSpecies = 'cat';
    await RNTL.render(<RoomsCard />);
    const shown = () => RNTL.screen.getAllByTestId('picture').map((p) => p.props.accessibilityLabel as string);
    expect(shown()).toEqual(getRoomPreviews('cat').map((r) => String(r.source)));
    for (const species of [...SPECIES, 'cat'] as const) {
      await selectPet(species);
      expect([species, shown()]).toEqual([species, getRoomPreviews(species).map((r) => String(r.source))]);
      expect(shown()).toHaveLength(6);
    }
  });

  test('each card has a spoken name in the app\'s language (the pictures carry their own English name plate)', async () => {
    const { RoomsCard } = require('@/components/rooms-card') as typeof import('@/components/rooms-card');
    await RNTL.render(<RoomsCard />);
    const labels = RNTL.screen.getAllByRole('button').map((b) => b.props.accessibilityLabel as string);
    expect(labels).toEqual(['Living Room', 'Study Room', 'Gym', 'Bedroom', 'Bathroom', 'Cleaning'].map((name) => en.hubEnterLabel.replace('{room}', name)));
  });

  test('the cards depend on the ANIMAL only: the hook reads the selected pet without writing anything, and ignores the stage (an Egg and an Adult of one animal share the six cards)', () => {
    const code = read('src/components/rooms-card.tsx')
      .split('\n')
      .filter((line: string) => !line.trim().startsWith('//'))
      .join('\n');
    expect(code).toContain('peekFamily');
    expect(code).toContain('subscribeToFamily');
    expect(code).toContain('getSelectedPet(family)');
    expect(code).not.toMatch(/stage|Stage|Egg|Hatchling|usePetFamily\b|savePet|writeScoped/);
    expect(typeof useRoomPreviews).toBe('function');
    expect(getRoomPreviews.length).toBe(1); // only the species goes in
  });

  test('the Rooms hub and the image prefetch use the selected pet\'s cards, not a fixed list', () => {
    expect(read('src/components/room-hub-screen.tsx')).toContain('const ROOM_PREVIEWS = useRoomPreviews();');
    expect(read('src/app/_layout.tsx')).toContain('const ROOM_PREVIEWS = family ? getRoomPreviews(speciesOf(getSelectedPet(family))) : [];');
    // the list is empty until the pet data is known and then follows the loaded selected pet directly (no kitty cards are fetched first for another animal)
    expect(read('src/components/room-hub-screen.tsx')).not.toMatch(/ROOMS as ROOM_PREVIEWS/);
  });
});

describe('"Kitchen" is shown as "Cleaning" (English) and "Limpieza" (Spanish)', () => {
  test('the room name, its tasks title and its description say Cleaning / Limpieza, and the card name shown by the hub, the task lists and the parent screens follow', () => {
    expect(en.roomKitchen).toBe('Cleaning');
    expect(es.roomKitchen).toBe('Limpieza');
    expect(en.roomTasksKitchen).toBe('Cleaning Tasks');
    expect(es.roomTasksKitchen).toBe('Tareas de limpieza');
    expect(en.roomDescKitchen).not.toMatch(/delicious|whisk|kitchen|🍳/i);
    expect(es.roomDescKitchen).not.toMatch(/delicioso|cocina|🍳/i);
    // what the screens read
    expect(roomNameLabel('Kitchen')).toBe('Cleaning');
    expect(roomTasksTitle('kitchen')).toBe('Cleaning Tasks');
    expect(TASK_ROOM_LABELS.kitchen).toBe('Cleaning');
    expect(ROOM_DATA.kitchen.name).toBe('Cleaning');
    expect(ROOM_DATA.kitchen.description).toBe(en.roomDescKitchen);
    // the five other rooms are named as before
    expect([ROOM_DATA['study-room'].name, ROOM_DATA.gym.name, ROOM_DATA.bedroom.name, ROOM_DATA.bathroom.name]).toEqual(['Study Room', 'Gym', 'Bedroom', 'Bathroom']);
  });

  test('no player-facing text in either language still says Kitchen / Cocina for the room', () => {
    const files = fs.readdirSync(path.join(ROOT, 'src/i18n')).filter((f: string) => f.endsWith('.ts'));
    const hits: string[] = [];
    for (const file of files) {
      const lines = read(`src/i18n/${file}`).split('\n');
      lines.forEach((line: string, i: number) => {
        if (/^\s*\/\//.test(line)) return;
        if (/\bkitchen\b/i.test(line) || /\bcocina\b/i.test(line)) hits.push(`${file}:${i + 1}`);
      });
    }
    expect(hits).toEqual([]);
  });

  test('the parent dashboard and the task room pickers show the new name', () => {
    const labels = ASSIGNABLE_ROOMS.map((slug) => ROOM_DATA[slug].name);
    expect(labels).toContain('Cleaning');
    expect(labels).not.toContain('Kitchen');
  });

  test('the internal names are unchanged: the room is still `kitchen` (identifier, route, assignable rooms, saved tasks), its background picture is the same file, and its code still reads Kitchen_Room.png', () => {
    expect(isRoomSlug('kitchen')).toBe(true);
    expect(isRoomSlug('cleaning')).toBe(false);
    expect(ROOM_DATA.kitchen.slug).toBe('kitchen');
    expect(ASSIGNABLE_ROOMS).toContain('kitchen');
    expect(read('src/utils/rooms.ts')).toContain("require('@/assets/images/rooms/backgrounds/Kitchen_Room.png')");
    const background = fs.readFileSync(path.join(ROOT, 'assets/images/rooms/backgrounds/Kitchen_Room.png'));
    expect(sha(background)).toBe('4f8e1b12fcac24775e34cd7f8099d48126a6fc6e8981c93144889a78fc428768');
    expect(read('src/utils/room-pet-art.ts')).toContain("kitchen: {");
    expect(read('src/utils/rooms.ts')).toContain("kitchen: 'roomTasksKitchen'");
    expect(read('src/utils/rooms.ts')).toContain("Kitchen: 'roomKitchen'");
    // the preview list keeps `Kitchen` as its internal key and points the sixth card at the "cleaning" picture
    expect(read('src/components/rooms-card.tsx')).toContain("{ name: 'Kitchen', slug: 'kitchen', slot: 'cleaning' }");
  });
});
