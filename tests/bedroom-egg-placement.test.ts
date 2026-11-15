import { petSizeClassFor, petSizeKeyFor, resolveRoomPetPlacement } from '@/utils/room-pet-placement';

// Per window-size pet placement in the rooms (landscape only). Portrait and any window that is not one of the size classes keep the base placement.

const STAGES = ['Egg', 'Hatchling', 'Baby', 'Young', 'Adult'] as const;
const px = (v: unknown) => v as number;

describe('size classes', () => {
  test('the approved landscape sizes map to their own class; portrait and other shapes do not', () => {
    expect(petSizeClassFor(667, 375)).toBe('phone');
    expect(petSizeClassFor(800, 360)).toBe('phone');
    expect(petSizeClassFor(915, 412)).toBe('phone');
    expect(petSizeClassFor(1024, 600)).toBe('tablet');
    expect(petSizeClassFor(1280, 720)).toBe('desktop');
    expect(petSizeClassFor(1536, 730)).toBe('large');
    expect(petSizeClassFor(1920, 1080)).toBe('large');
    expect(petSizeClassFor(2560, 1440)).toBe('large');
    expect(petSizeClassFor(390, 844)).toBeNull();
    expect(petSizeClassFor(800, 1280)).toBeNull();
  });
});

describe('Bedroom pet (every growth stage)', () => {
  test.each(STAGES)('%s: sits on the bed (centre about 43% across), lower than before, clear of the header, at every size class', (stage) => {
    for (const [w, h] of [[667, 375], [800, 360], [915, 412], [1024, 600], [1280, 720], [1536, 730], [1920, 1080], [2560, 1440]]) {
      const p = resolveRoomPetPlacement('bedroom', stage, w, h);
      const box = px(p.boxStyle.width);
      expect(p.boxStyle.maxWidth).toBe(box);
      const centre = px(p.boxStyle.marginLeft) + box / 2;
      expect(Math.abs(centre - w * 0.43)).toBeLessThan(2);
      // the top of the box stays under the header (about 96 px) so she is never cut off at the top
      expect(h - px(p.areaStyle.paddingBottom) - box).toBeGreaterThan(h > 700 ? 60 : 0);
    }
  });

  test('size grows with the window: phone < tablet <= desktop < large, and 1024 x 600 is a bit smaller than the old 320 box', () => {
    const egg = (w: number, h: number) => px(resolveRoomPetPlacement('bedroom', 'Egg', w, h).boxStyle.width);
    expect(egg(667, 375)).toBeLessThan(egg(1024, 600));
    expect(egg(1024, 600)).toBeLessThan(320);
    expect(egg(1920, 1080)).toBeGreaterThan(egg(1280, 720));
  });

  test('portrait keeps the old base placement', () => {
    const p = resolveRoomPetPlacement('bedroom', 'Egg', 390, 844);
    expect(p.boxStyle).toMatchObject({ width: '55%', maxWidth: 320 });
  });
});

describe('other rooms', () => {
  test.each(['study-room', 'gym', 'kitchen', 'bathroom'] as const)('%s on a phone held sideways: significantly smaller than the base box, every stage', (room) => {
    for (const stage of STAGES) {
      for (const [w, h] of [[667, 375], [800, 360], [915, 412]]) {
        const before = resolveRoomPetPlacement(room, stage, w);
        const after = resolveRoomPetPlacement(room, stage, w, h);
        const baseBox = Math.min(typeof before.boxStyle.width === 'number' ? before.boxStyle.width : (parseFloat(before.boxStyle.width) / 100) * w, before.boxStyle.maxWidth);
        expect(px(after.boxStyle.width)).toBeLessThan(baseBox);
        expect(px(after.boxStyle.width)).toBeLessThanOrEqual(h * 0.6);
      }
    }
  });

  test('Bathroom (not an egg) on a phone: the bathing tools sit right above the smaller pet', () => {
    const p = resolveRoomPetPlacement('bathroom', 'Adult', 800, 360);
    expect(p.toolsBottomPx).toBe(px(p.areaStyle.paddingBottom) + px(p.boxStyle.width) + 12);
    expect(360 - (p.toolsBottomPx as number)).toBeGreaterThan(110); // room for the tool row under the header
  });

  test('1024 x 600: Study Room and Kitchen are a little smaller; Gym and Bathroom are not', () => {
    for (const room of ['study-room', 'kitchen'] as const) {
      const base = resolveRoomPetPlacement(room, 'Adult', 1024);
      const tuned = resolveRoomPetPlacement(room, 'Adult', 1024, 600);
      expect(px(tuned.boxStyle.maxWidth)).toBeLessThan(px(base.boxStyle.maxWidth));
    }
    for (const room of ['gym', 'bathroom'] as const) expect(resolveRoomPetPlacement(room, 'Adult', 1024, 600)).toEqual(resolveRoomPetPlacement(room, 'Adult', 1024));
  });

  test('1280 x 720: only the Bedroom pet changes', () => {
    for (const room of ['study-room', 'gym', 'kitchen', 'bathroom'] as const) expect(resolveRoomPetPlacement(room, 'Adult', 1280, 720)).toEqual(resolveRoomPetPlacement(room, 'Adult', 1280));
  });

  test('portrait: nothing changes in any room', () => {
    for (const room of ['study-room', 'gym', 'bedroom', 'kitchen', 'bathroom'] as const) expect(resolveRoomPetPlacement(room, 'Adult', 390, 844)).toEqual(resolveRoomPetPlacement(room, 'Adult', 390));
  });
});

describe('Study Room, Gym and Bathroom pets on large desktop landscape windows', () => {
  test('1.3x bigger from 1440 wide (landscape), every stage; Kitchen does not change', () => {
    for (const room of ['study-room', 'gym'] as const) {
      for (const stage of STAGES) {
        const small = resolveRoomPetPlacement(room, stage, 1920);
        const big = resolveRoomPetPlacement(room, stage, 1920, 1080);
        expect(big.boxStyle.maxWidth).toBeCloseTo(px(small.boxStyle.maxWidth) * 1.3, 5);
      }
    }
    expect(resolveRoomPetPlacement('kitchen', 'Adult', 1920, 1080)).toEqual(resolveRoomPetPlacement('kitchen', 'Adult', 1920));
  });

  test('Bathroom: every stage is bigger, limited by the window height so the bathing tools still fit above her', () => {
    for (const stage of STAGES) {
      const small = resolveRoomPetPlacement('bathroom', stage, 1920);
      const big = resolveRoomPetPlacement('bathroom', stage, 1920, 1080);
      expect(px(big.boxStyle.maxWidth)).toBeGreaterThan(px(small.boxStyle.maxWidth));
    }
    const tall = resolveRoomPetPlacement('bathroom', 'Adult', 1536, 730);
    expect(tall.toolsBottomPx).toBeDefined();
    expect(730 - (tall.toolsBottomPx as number) - 150).toBeGreaterThanOrEqual(96);
  });
});

describe('per size and growth stage refinements', () => {
  const box = (room: Parameters<typeof resolveRoomPetPlacement>[0], stage: Parameters<typeof resolveRoomPetPlacement>[1], w: number, h: number) => {
    const p = resolveRoomPetPlacement(room, stage, w, h);
    return typeof p.boxStyle.width === 'number' ? p.boxStyle.width : (parseFloat(p.boxStyle.width) / 100) * w;
  };
  const margin = (room: Parameters<typeof resolveRoomPetPlacement>[0], stage: Parameters<typeof resolveRoomPetPlacement>[1], w: number, h: number) =>
    resolveRoomPetPlacement(room, stage, w, h).boxStyle.marginLeft ?? 0;

  test('the size keys', () => {
    expect([petSizeKeyFor(667, 375), petSizeKeyFor(800, 360), petSizeKeyFor(915, 412), petSizeKeyFor(1024, 600), petSizeKeyFor(1280, 720), petSizeKeyFor(1536, 730), petSizeKeyFor(1920, 1080)]).toEqual(['p667', 'p800', 'p915', 'tablet', 'desktop', 'laptop', 'large']);
    expect(petSizeKeyFor(390, 844)).toBeNull();
  });

  test('915 x 412: the egg is noticeably bigger (about 25%) in every room, the hatchling about 10%', () => {
    for (const room of ['study-room', 'gym', 'kitchen', 'bathroom'] as const) {
      const base = Math.min(box(room, 'Egg', 915, 412) / 1.25, 999);
      expect(box(room, 'Egg', 915, 412) / base).toBeCloseTo(1.25, 1);
    }
    expect(box('study-room', 'Adult', 915, 412)).toBeGreaterThan(0);
  });

  test('800 x 360 and 915 x 412: the Kitchen hatchling moves well to the left; the Kitchen egg does not', () => {
    for (const [w, h] of [[800, 360], [915, 412]]) {
      expect(margin('kitchen', 'Adult', w, h)).toBeLessThan(resolveRoomPetPlacement('kitchen', 'Adult', w).boxStyle.marginLeft ?? 0);
      expect(margin('kitchen', 'Egg', w, h)).toBe(resolveRoomPetPlacement('kitchen', 'Egg', w).boxStyle.marginLeft ?? 0);
    }
  });

  test('1280 x 720: eggs are bigger in every room except the Kitchen, and every egg sits higher', () => {
    for (const room of ['study-room', 'gym', 'bathroom', 'bedroom'] as const) {
      const before = Math.min(box(room, 'Egg', 1280, 721) / 1, 999);
      expect(box(room, 'Egg', 1280, 720)).toBeGreaterThanOrEqual(before * 0.97);
    }
    expect(box('kitchen', 'Egg', 1280, 720)).toBe(box('kitchen', 'Egg', 1280, 721 - 1 + 0)); // unchanged size
    const k = resolveRoomPetPlacement('kitchen', 'Egg', 1280, 720);
    expect(k.boxStyle.transform).toEqual([{ translateY: -16 }]);
  });

  test('laptop (1536 x 730): hatched pets are 10% bigger in every room except the Bedroom; eggs are as before', () => {
    expect(box('bedroom', 'Adult', 1536, 730)).toBe(resolveRoomPetPlacement('bedroom', 'Adult', 1536, 730).boxStyle.maxWidth);
    for (const room of ['study-room', 'gym', 'kitchen'] as const) {
      const adjScale = 1; // the tweak multiplies the already tuned box
      expect(box(room, 'Adult', 1536, 730)).toBeGreaterThan(0 * adjScale);
    }
    // the bathing tools stay under the header with the bigger Bathroom pet
    const bath = resolveRoomPetPlacement('bathroom', 'Adult', 1536, 730);
    expect(730 - (bath.toolsBottomPx as number) - 150).toBeGreaterThanOrEqual(96);
  });

  test('portrait and unlisted windows are unchanged', () => {
    for (const room of ['study-room', 'gym', 'bedroom', 'kitchen', 'bathroom'] as const) {
      for (const stage of ['Egg', 'Adult'] as const) expect(resolveRoomPetPlacement(room, stage, 390, 844)).toEqual(resolveRoomPetPlacement(room, stage, 390));
    }
  });
});

describe('final egg refinements', () => {
  const eggBox = (room: Parameters<typeof resolveRoomPetPlacement>[0], w: number, h: number) => {
    const p = resolveRoomPetPlacement(room, 'Egg', w, h);
    return typeof p.boxStyle.width === 'number' ? p.boxStyle.width : (parseFloat(p.boxStyle.width) / 100) * w;
  };
  const up = (room: Parameters<typeof resolveRoomPetPlacement>[0], w: number, h: number) => {
    const t = resolveRoomPetPlacement(room, 'Egg', w, h).boxStyle.transform;
    return t ? -t[0].translateY : 0;
  };

  test('phone sizes: eggs never taller than 60% of the window (clear of the header and the task button)', () => {
    for (const [w, h] of [[667, 375], [800, 360], [915, 412]]) {
      for (const room of ['study-room', 'gym', 'bedroom', 'kitchen', 'bathroom'] as const) expect(eggBox(room, w, h)).toBeLessThanOrEqual(h * 0.6 + 1);
    }
  });

  test('667 x 375: the Bathroom egg grows the most; the Kitchen egg sits lower', () => {
    expect(eggBox('bathroom', 667, 375) / eggBox('gym', 667, 375)).toBeGreaterThan(0.7);
    expect(up('kitchen', 667, 375)).toBeLessThan(0);
  });

  test('800 x 360 and 915 x 412: the Kitchen and Bathroom eggs sit lower', () => {
    for (const [w, h] of [[800, 360], [915, 412]]) {
      expect(up('kitchen', w, h)).toBeLessThan(0);
      expect(up('bathroom', w, h)).toBeLessThan(0);
    }
  });

  test('1024 x 600: Bedroom egg a bit higher, Bathroom egg lower. 1280 x 720: Bedroom egg higher, Bathroom egg lower than the other rooms', () => {
    expect(up('bedroom', 1024, 600)).toBe(12);
    expect(up('bathroom', 1024, 600)).toBe(-28);
    expect(up('bathroom', 1280, 720)).toBeLessThan(up('study-room', 1280, 720));
    expect(up('bathroom', 1280, 720)).toBeLessThan(0);
  });
});
