import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { SWIPE_MIN_DISTANCE, keyDirection, stepIndex, swipeDirection, touchPoint, wrapIndex } from '@/utils/first-pet-carousel';
import { SPECIES_IDS } from '@/utils/pet-species';
import { T0, flush, freezeClock, loadApp, unfreezeClock, type App } from './helpers';

// Phase 13c: the first-pet chooser is a full-screen carousel (one big pet at a time, arrows / swipe / arrow keys, six dots, wrapping) followed by a separate naming step
// (Back and Continue). Moving through the pets never chooses one; only the "Choose ..." button does. Existing profiles never see it.

const mockReplace = jest.fn();
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace }),
  usePathname: () => '/first-pet',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});
jest.mock('expo-notifications', () => ({
  cancelScheduledNotificationAsync: jest.fn(async () => undefined),
  cancelAllScheduledNotificationsAsync: jest.fn(async () => undefined),
  dismissAllNotificationsAsync: jest.fn(async () => undefined),
  scheduleNotificationAsync: jest.fn(async () => 'scheduled-id'),
  setNotificationChannelAsync: jest.fn(async () => undefined),
  getPermissionsAsync: jest.fn(async () => ({ granted: true })),
  requestPermissionsAsync: jest.fn(async () => ({ granted: true })),
  setNotificationHandler: jest.fn(),
  SchedulableTriggerInputTypes: { DATE: 'date' },
  AndroidImportance: { DEFAULT: 3, HIGH: 4, MAX: 5 },
}));

// Every test boots a fresh copy of the app (jest.resetModules + a new load of the screen, about 6 s on a busy machine) so the tests stay isolated, and the
// size test boots three times. The usual 20 s limit is too tight for that, so this file alone gets 120 s per test (the global limit is unchanged).
jest.setTimeout(120000);

const P = '@ProductivityPet:';
const NAMES_EN = ['Kitty', 'Shiba Inu', 'Turtle', 'Panda', 'Rat', 'Duck'];
const NAMES_ES = ['Gatito', 'Shiba Inu', 'Tortuga', 'Panda', 'Rata', 'Pato'];
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => i18n().translate('es', key as never, params as never);
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 30; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });

beforeEach(() => {
  freezeClock(T0);
  mockReplace.mockClear();
});
afterEach(() => {
  unfreezeClock();
  jest.restoreAllMocks();
  delete (globalThis as { document?: unknown }).document;
});

async function boot(options: { language?: 'es'; size?: [number, number] } = {}): Promise<App> {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  const [width, height] = options.size ?? [390, 844];
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width, height, scale: 1, fontScale: 1 });
  const app: App = await loadApp(); // empty storage: a brand-new install with the choice open
  if (options.language === 'es') await (require('@/utils/onboarding') as typeof import('@/utils/onboarding')).setLanguage('es');
  await app.family.ensureFamilyLoaded();
  await flush();
  return app;
}
async function open() {
  const { FirstPetScreen } = require('@/components/first-pet-screen') as typeof import('@/components/first-pet-screen');
  await RNTL.render(<FirstPetScreen />);
  await settle();
}
const press = async (el: Parameters<typeof RNTL.fireEvent.press>[0]) => {
  await RNTL.fireEvent.press(el);
  await settle();
};
const shownName = () => RNTL.screen.getByTestId('first-pet-species-name').props.children as string;
const stageLabel = () => RNTL.screen.getByTestId('first-pet-stage').props.accessibilityLabel as string;
const next = () => press(RNTL.screen.getByTestId('first-pet-next'));
const prev = () => press(RNTL.screen.getByTestId('first-pet-prev'));
const swipe = async (from: [number, number], to: [number, number]) => {
  const view = RNTL.screen.getByTestId('first-pet-carousel');
  await RNTL.fireEvent(view, 'touchStart', { nativeEvent: { touches: [{ pageX: from[0], pageY: from[1] }], pageX: from[0], pageY: from[1] } });
  await RNTL.fireEvent(view, 'touchEnd', { nativeEvent: { changedTouches: [{ pageX: to[0], pageY: to[1] }], pageX: to[0], pageY: to[1] } });
  await settle();
};
const family = (app: App) => app.family.peekFamily()!;

describe('the pure rules', () => {
  test('the six animals come in the agreed order, Kitty first', () => {
    expect(SPECIES_IDS).toEqual(['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck']);
  });

  test('stepping wraps round in both directions, and a position picked directly wraps too', () => {
    expect(stepIndex(0, 1, 6)).toBe(1);
    expect(stepIndex(5, 1, 6)).toBe(0); // the last pet is followed by the first
    expect(stepIndex(0, -1, 6)).toBe(5); // and the first is preceded by the last
    expect(stepIndex(3, -1, 6)).toBe(2);
    expect(stepIndex(7, 1, 6)).toBe(2);
    expect(stepIndex(Number.NaN, 1, 6)).toBe(1);
    expect(stepIndex(2, 1, 0)).toBe(0);
    expect(wrapIndex(-1, 6)).toBe(5);
    expect(wrapIndex(6, 6)).toBe(0);
    expect(wrapIndex(2, 6)).toBe(2);
  });

  test('a swipe is a long, mostly sideways movement: left = next pet, right = previous pet; a tap, a wobble or a vertical scroll is nothing', () => {
    expect(swipeDirection(-120, 10)).toBe(1);
    expect(swipeDirection(120, -10)).toBe(-1);
    expect(swipeDirection(-SWIPE_MIN_DISTANCE, 0)).toBe(1);
    expect(swipeDirection(-(SWIPE_MIN_DISTANCE - 1), 0)).toBe(0);
    expect(swipeDirection(0, 0)).toBe(0);
    expect(swipeDirection(60, 100)).toBe(0); // mostly vertical
    expect(swipeDirection(-60, 70)).toBe(0); // not clearly sideways
    expect(swipeDirection(-100, 60)).toBe(1); // clearly more sideways than down
    expect(swipeDirection(Number.NaN, 0)).toBe(0);
  });

  test('only the left and right arrow keys move the pets', () => {
    expect(keyDirection('ArrowLeft')).toBe(-1);
    expect(keyDirection('ArrowRight')).toBe(1);
    for (const key of ['ArrowUp', 'ArrowDown', 'Enter', ' ', 'a', 'Tab', 'Escape']) expect(keyDirection(key)).toBe(0);
  });

  test('a touch point is read from the first touch (or the finger that just ended), or the event itself', () => {
    expect(touchPoint({ nativeEvent: { touches: [{ pageX: 5, pageY: 6 }] } }, false)).toEqual({ x: 5, y: 6 });
    expect(touchPoint({ nativeEvent: { changedTouches: [{ pageX: 7, pageY: 8 }] } }, true)).toEqual({ x: 7, y: 8 });
    expect(touchPoint({ nativeEvent: { pageX: 1, pageY: 2 } }, true)).toEqual({ x: 1, y: 2 });
    expect(touchPoint({ nativeEvent: {} }, false)).toBeNull();
    expect(touchPoint({}, false)).toBeNull();
  });
});

describe('choosing: one big pet at a time', () => {
  test('it opens on the Kitty with ONE pet, the title, both arrows, six dots (the first selected) and a Choose button', async () => {
    await boot();
    await open();
    expect(RNTL.screen.getByText(en('firstPetTitle'))).toBeTruthy();
    expect(RNTL.screen.getAllByTestId('first-pet-stage')).toHaveLength(1);
    expect(RNTL.screen.getAllByTestId('picture')).toHaveLength(1); // exactly one pet picture on screen
    expect(shownName()).toBe('Kitty');
    expect(stageLabel()).toBe(en('firstPetPosition', { n: 1, total: 6, species: 'Kitty' }));
    expect(RNTL.screen.getByTestId('first-pet-prev')).toBeTruthy();
    expect(RNTL.screen.getByTestId('first-pet-next')).toBeTruthy();
    for (const [i, id] of SPECIES_IDS.entries()) {
      expect(RNTL.screen.getByTestId(`first-pet-dot-${id}`).props.accessibilityState.selected).toBe(i === 0);
    }
    expect(RNTL.screen.getByLabelText(en('firstPetChoose', { species: 'Kitty' }))).toBeTruthy();
    expect(RNTL.screen.queryByTestId('first-pet-name-input')).toBeNull(); // the naming step is separate
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('the Next arrow shows all six animals in order and then goes round to the first; the Previous arrow goes the other way, also round', async () => {
    await boot();
    await open();
    for (let i = 1; i <= 6; i += 1) {
      await next();
      expect([i, shownName()]).toEqual([i, NAMES_EN[i % 6]]);
      expect(RNTL.screen.getAllByTestId('picture')).toHaveLength(1);
    }
    expect(shownName()).toBe('Kitty'); // six steps forward = back at the start
    await prev(); // before the first comes the last
    expect(shownName()).toBe('Duck');
    for (let i = 4; i >= 0; i -= 1) {
      await prev();
      expect([i, shownName()]).toEqual([i, NAMES_EN[i]]);
    }
  });

  test('the dots show where you are (selected dot follows the pet) and tapping one jumps straight to that pet', async () => {
    await boot();
    await open();
    await press(RNTL.screen.getByTestId('first-pet-dot-panda'));
    expect(shownName()).toBe('Panda');
    expect(RNTL.screen.getByTestId('first-pet-dot-panda').props.accessibilityState.selected).toBe(true);
    expect(RNTL.screen.getByTestId('first-pet-dot-cat').props.accessibilityState.selected).toBe(false);
    expect(RNTL.screen.getByTestId('first-pet-dot-panda').props.accessibilityLabel).toBe(en('firstPetPosition', { n: 4, total: 6, species: 'Panda' }));
    await next();
    expect(RNTL.screen.getByTestId('first-pet-dot-rat').props.accessibilityState.selected).toBe(true);
    await press(RNTL.screen.getByTestId('first-pet-dot-cat'));
    expect(shownName()).toBe('Kitty');
  });

  test('a sideways swipe moves the pets (left = next, right = previous, wrapping); a tap, a short move and a vertical scroll do nothing', async () => {
    await boot();
    await open();
    await swipe([300, 300], [150, 305]); // finger moves left
    expect(shownName()).toBe('Shiba Inu');
    await swipe([100, 300], [260, 295]); // finger moves right
    expect(shownName()).toBe('Kitty');
    await swipe([100, 300], [260, 295]); // right again from the first: the last pet
    expect(shownName()).toBe('Duck');
    await swipe([300, 300], [150, 300]); // left from the last: the first
    expect(shownName()).toBe('Kitty');

    await swipe([200, 300], [200, 300]); // a tap
    await swipe([200, 300], [170, 305]); // a short move
    await swipe([200, 200], [230, 520]); // a vertical scroll with a little drift
    await swipe([200, 200], [120, 420]); // more down than sideways
    expect(shownName()).toBe('Kitty');
  });

  test('swiping or moving through the pets never chooses one: still on the choose step, and nothing was written to the profile', async () => {
    const app = await boot();
    await open();
    const before = JSON.stringify(family(app));
    await swipe([300, 300], [100, 300]);
    await swipe([300, 300], [100, 300]);
    await next();
    await prev();
    await press(RNTL.screen.getByTestId('first-pet-dot-duck'));
    await press(RNTL.screen.getByTestId('first-pet-stage')); // tapping the pet itself does not choose it either
    expect(RNTL.screen.queryByTestId('first-pet-name-input')).toBeNull();
    expect(RNTL.screen.getByText(en('firstPetTitle'))).toBeTruthy();
    expect(JSON.stringify(family(app))).toBe(before);
    expect(family(app).starterChoicePending).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('the left and right arrow keys move the pets (web), never while typing, and stop when the naming step is open', async () => {
    await boot();
    const handlers: ((event: unknown) => void)[] = [];
    (globalThis as { document?: unknown }).document = {
      addEventListener: (type: string, handler: (event: unknown) => void) => { if (type === 'keydown') handlers.push(handler); },
      removeEventListener: (type: string, handler: (event: unknown) => void) => { const i = handlers.indexOf(handler); if (type === 'keydown' && i >= 0) handlers.splice(i, 1); },
    };
    jest.replaceProperty(ReactNative.Platform, 'OS', 'web');
    await open();
    expect(handlers).toHaveLength(1);
    const key = (name: string, target: { tagName: string } = { tagName: 'DIV' }, extra: object = {}) => {
      const event = { key: name, target, altKey: false, ctrlKey: false, metaKey: false, preventDefault: jest.fn(), ...extra };
      handlers[0](event);
      return event;
    };
    await RNTL.act(async () => { key('ArrowRight'); });
    expect(shownName()).toBe('Shiba Inu');
    await RNTL.act(async () => { key('ArrowLeft'); key('ArrowLeft'); });
    expect(shownName()).toBe('Duck'); // wraps
    const ignored = await RNTL.act(async () => [key('ArrowRight', { tagName: 'INPUT' }), key('ArrowRight', { tagName: 'DIV' }, { ctrlKey: true }), key('Enter'), key('ArrowUp')]);
    void ignored;
    expect(shownName()).toBe('Duck');
    await press(RNTL.screen.getByLabelText(en('firstPetChoose', { species: 'Duck' })));
    expect(handlers).toHaveLength(0); // the naming step has no key handler: the arrow keys belong to the text field
  });

  test('with reduced motion the pet simply appears (no sliding); otherwise it slides and fades in', async () => {
    await boot();
    jest.spyOn(ReactNative.AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(true);
    await open();
    const flat = (el: ReturnType<typeof RNTL.screen.getByTestId>) => ReactNative.StyleSheet.flatten(el.props.style) as { transform?: unknown; opacity?: unknown };
    await next();
    expect(flat(RNTL.screen.getByTestId('first-pet-stage')).transform).toBeUndefined();
    expect(shownName()).toBe('Shiba Inu');
    await RNTL.screen.unmount();
    jest.spyOn(ReactNative.AccessibilityInfo, 'isReduceMotionEnabled').mockResolvedValue(false);
    await open();
    await next();
    expect(flat(RNTL.screen.getByTestId('first-pet-stage')).transform).toBeDefined();
  });

  test('every control is labelled for screen readers and easy to tap: arrows and dots are buttons / tabs with names, the arrows are at least 44 px', async () => {
    await boot();
    await open();
    expect(RNTL.screen.getByTestId('first-pet-prev').props.accessibilityLabel).toBe(en('firstPetPrev'));
    expect(RNTL.screen.getByTestId('first-pet-next').props.accessibilityLabel).toBe(en('firstPetNext'));
    expect(RNTL.screen.getByTestId('first-pet-prev').props.accessibilityRole).toBe('button');
    for (const id of SPECIES_IDS) expect(RNTL.screen.getByTestId(`first-pet-dot-${id}`).props.accessibilityRole).toBe('tab');
    expect(RNTL.screen.getByTestId('first-pet-species-name').props.accessibilityLiveRegion).toBe('polite'); // a change of pet is announced
    const code = require('fs').readFileSync(require('path').join(process.cwd(), 'src/components/first-pet-screen.tsx'), 'utf8') as string;
    expect(Number(/const ARROW_SIZE = (\d+)/.exec(code)![1])).toBeGreaterThanOrEqual(44);
  });

  test('Spanish: the title, arrows, species names and Choose button are in Spanish', async () => {
    await boot({ language: 'es' });
    await open();
    expect(RNTL.screen.getByText(es('firstPetTitle'))).toBeTruthy();
    expect(RNTL.screen.getByTestId('first-pet-prev').props.accessibilityLabel).toBe(es('firstPetPrev'));
    for (let i = 0; i < 6; i += 1) {
      expect(shownName()).toBe(NAMES_ES[i]);
      expect(RNTL.screen.getByLabelText(es('firstPetChoose', { species: NAMES_ES[i] }))).toBeTruthy();
      await next();
    }
    for (const key of ['firstPetHint', 'firstPetPrev', 'firstPetNext', 'firstPetChoose', 'firstPetPosition', 'firstPetNameTitle', 'firstPetNameHelp', 'firstPetBack', 'firstPetContinue']) {
      expect([key, es(key, { species: 'x', n: 1, total: 6 }) !== en(key, { species: 'x', n: 1, total: 6 })]).toEqual([key, true]);
    }
  });

  test('the screen fits a phone in portrait, a phone on its side and a big desktop window: the pet is never smaller than 110 px nor bigger than its sharp size', async () => {
    for (const size of [[390, 844], [915, 412], [667, 375], [1440, 900]] as [number, number][]) {
      const app = await boot({ size });
      expect(app).toBeTruthy();
      await open();
      expect(RNTL.screen.getAllByTestId('first-pet-stage')).toHaveLength(1);
      const stage = ReactNative.StyleSheet.flatten(RNTL.screen.getByTestId('first-pet-stage').props.style) as { width: number };
      expect([size, stage.width >= 110]).toEqual([size, true]);
      expect([size, stage.width <= 360 + 16]).toEqual([size, true]);
      await RNTL.screen.unmount();
    }
  });
});

describe('naming: a separate step with the chosen pet still on screen', () => {
  const choose = async (species: string) => {
    const index = (SPECIES_IDS as readonly string[]).indexOf(species);
    await press(RNTL.screen.getByTestId(`first-pet-dot-${SPECIES_IDS[index]}`));
    await press(RNTL.screen.getByLabelText(en('firstPetChoose', { species: NAMES_EN[index] })));
  };
  const typeName = (text: string) => RNTL.fireEvent.changeText(RNTL.screen.getByTestId('first-pet-name-input'), text);

  test('choosing a pet opens the naming step: the same pet stays on screen, the carousel is gone, and Back and Continue are there', async () => {
    await boot();
    await open();
    await choose('duck');
    expect(RNTL.screen.getByText(en('firstPetNameTitle', { species: 'Duck' }))).toBeTruthy();
    expect(RNTL.screen.getByTestId('first-pet-stage').props.accessibilityLabel).toBe(en('firstPetPosition', { n: 6, total: 6, species: 'Duck' }));
    expect(RNTL.screen.getAllByTestId('picture')).toHaveLength(1);
    expect(RNTL.screen.getByTestId('first-pet-name-input')).toBeTruthy();
    expect(RNTL.screen.queryByTestId('first-pet-next')).toBeNull();
    expect(RNTL.screen.queryByTestId('first-pet-dot-cat')).toBeNull();
    expect(RNTL.screen.getByLabelText(en('firstPetBack'))).toBeTruthy();
    expect(RNTL.screen.getByLabelText(en('firstPetContinue'))).toBeTruthy();
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('Back returns to the carousel on the same pet (and the typed name is kept when you come forward again); nothing is saved by going back and forth', async () => {
    const app = await boot();
    await open();
    await choose('panda');
    await typeName('Bamboo');
    const before = JSON.stringify(family(app));
    await press(RNTL.screen.getByLabelText(en('firstPetBack')));
    expect(shownName()).toBe('Panda');
    expect(RNTL.screen.getByTestId('first-pet-dot-panda').props.accessibilityState.selected).toBe(true);
    await next(); // look at another pet, then come back to Panda
    await prev();
    await press(RNTL.screen.getByLabelText(en('firstPetChoose', { species: 'Panda' })));
    expect(RNTL.screen.getByTestId('first-pet-name-input').props.value).toBe('Bamboo');
    expect(JSON.stringify(family(app))).toBe(before);
  });

  test('a blank name keeps the usual name: the species is saved on the SAME egg, no name, and the player goes Home', async () => {
    const app = await boot();
    await open();
    const eggId = family(app).pets[0].id;
    const tokens = family(app).wallet.pawTokens;
    await choose('turtle');
    await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
    await settle();
    const s = family(app);
    expect(s.pets).toHaveLength(1);
    expect(s.pets[0]).toMatchObject({ id: eggId, species: 'turtle', growthUnits: 0 });
    expect(s.pets[0].name ?? null).toBeNull();
    expect(app.family.getPetLabel(s.pets[0], s.pets)).toBe('Turtle 1'); // the usual generated name
    expect(s.wallet.pawTokens).toBe(tokens);
    expect(s.starterChoicePending).toBeUndefined();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  test('a valid name (spaces trimmed) is saved with the species; the Kitty is saved the usual way, without a species field', async () => {
    const app = await boot();
    await open();
    const eggId = family(app).pets[0].id;
    await choose('duck');
    await typeName('  Quack  ');
    await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
    await settle();
    expect(family(app).pets[0]).toMatchObject({ id: eggId, name: 'Quack', species: 'duck' });
    expect(mockReplace).toHaveBeenCalledWith('/');

    const kitty = await boot();
    await open();
    await choose('cat');
    await typeName('Mochi');
    await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
    await settle();
    expect(family(kitty).pets[0].name).toBe('Mochi');
    expect(family(kitty).pets[0].species).toBeUndefined();
  });

  test('the Enter key in the name field also continues', async () => {
    const app = await boot();
    await open();
    await choose('rat');
    await typeName('Nibbles');
    await RNTL.fireEvent(RNTL.screen.getByTestId('first-pet-name-input'), 'submitEditing');
    await settle();
    expect(family(app).pets[0]).toMatchObject({ name: 'Nibbles', species: 'rat' });
  });

  test('invalid names: the reason is shown, Continue does nothing, nothing is saved; a corrected name then works', async () => {
    const app = await boot();
    await open();
    await choose('shiba');
    const before = JSON.stringify(family(app));
    const cases: [string, string][] = [
      ['Mochi!', en('petNameCharacters')],
      ['a'.repeat(20), en('petNameTooLong', { max: 16 })],
      ['shit', en('petNameWord')],
      ['1234567', en('petNameLongNumber')],
      ['--', en('petNameNeedsLetter')],
    ];
    for (const [text, message] of cases) {
      await typeName(text);
      expect([text, RNTL.screen.queryByText(message) !== null]).toEqual([text, true]);
      await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
      expect([text, JSON.stringify(family(app))]).toEqual([text, before]);
    }
    expect(mockReplace).not.toHaveBeenCalled();
    await typeName('Hachi');
    await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
    await settle();
    expect(family(app).pets[0]).toMatchObject({ name: 'Hachi', species: 'shiba' });
  });

  test('Spanish: the naming step is in Spanish and names the animal', async () => {
    await boot({ language: 'es' });
    await open();
    await press(RNTL.screen.getByTestId('first-pet-dot-duck'));
    await press(RNTL.screen.getByLabelText(es('firstPetChoose', { species: 'Pato' })));
    expect(RNTL.screen.getByText(es('firstPetNameTitle', { species: 'Pato' }))).toBeTruthy();
    expect(RNTL.screen.getByText(es('firstPetNameHelp'))).toBeTruthy();
    expect(RNTL.screen.getByLabelText(es('firstPetBack'))).toBeTruthy();
    expect(RNTL.screen.getByLabelText(es('firstPetContinue'))).toBeTruthy();
  });
});

describe('who is offered it, and each profile keeps its own choice', () => {
  const EPOCH_KEY = `${P}tutorialEpoch`;
  async function bootKids() {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
    const app: App = await loadApp({ [EPOCH_KEY]: '2000-01-01T00:00:00.000Z' });
    await app.profiles.ensureProfilesReady();
    await app.profiles.registerChildProfile('kid1');
    await app.profiles.registerChildProfile('kid2');
    return app;
  }
  const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });

  test('a new child profile gets the chooser, its choice is saved in its own record only, and the next new child still gets the full chooser', async () => {
    const app = await bootKids();
    await enter(app, 'kid1');
    await app.family.ensureFamilyLoaded();
    await open();
    expect(shownName()).toBe('Kitty');
    await press(RNTL.screen.getByTestId('first-pet-dot-panda'));
    await press(RNTL.screen.getByLabelText(en('firstPetChoose', { species: 'Panda' })));
    await RNTL.fireEvent.changeText(RNTL.screen.getByTestId('first-pet-name-input'), 'Bamboo');
    await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
    await settle();
    expect(family(app).pets[0]).toMatchObject({ name: 'Bamboo', species: 'panda' });
    const dump = await app.dump();
    expect(JSON.parse(dump.get(`${P}p:kid1:petFamily`)!).pets[0]).toMatchObject({ name: 'Bamboo', species: 'panda' });
    expect(dump.get(`${P}petFamily`)).toBeUndefined(); // the main profile's record was never touched
    await RNTL.screen.unmount();

    await enter(app, 'kid2');
    const two = await app.family.ensureFamilyLoaded();
    expect(two.starterChoicePending).toBe(true); // the other child has not chosen
    expect(two.pets[0].name ?? null).toBeNull();
    await open();
    expect(shownName()).toBe('Kitty'); // a fresh chooser: nothing carried over from the other child
    expect(RNTL.screen.getByTestId('first-pet-dot-cat').props.accessibilityState.selected).toBe(true);
    await RNTL.screen.unmount();

    await enter(app, 'kid1'); // switching back: kid1 has chosen, so the screen sends them Home and shows nothing to choose
    await app.family.ensureFamilyLoaded();
    mockReplace.mockClear();
    await open();
    await settle();
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(RNTL.screen.queryByTestId('first-pet-stage')).toBeNull();
  });
});

describe('returning users are never offered it', () => {
  test('a saved family (an existing player) is sent Home at once: no chooser, no change to any pet, name, stage, accessory or token', async () => {
    jest.doMock('react', () => ReactTop);
    jest.doMock('react-native', () => ReactNative);
    jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
    const { fixture } = require('./helpers') as typeof import('./helpers');
    const seed = (fixture('family-v1-mixed') as Record<string, unknown>)[`${P}petFamily`];
    const app: App = await loadApp({ [`${P}petFamily`]: seed });
    await app.family.ensureFamilyLoaded();
    await flush();
    const before = (await app.dump()).get(`${P}petFamily`);
    await open();
    await settle();
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(RNTL.screen.queryByTestId('first-pet-stage')).toBeNull();
    expect(RNTL.screen.queryByTestId('first-pet-next')).toBeNull();
    expect((await app.dump()).get(`${P}petFamily`)).toBe(before);
    expect(family(app).starterChoicePending).toBeUndefined();
  });

  test('once the choice is made the address sends the player straight back Home, however many times it is opened', async () => {
    const app = await boot();
    await open();
    await press(RNTL.screen.getByTestId('first-pet-dot-shiba'));
    await press(RNTL.screen.getByLabelText(en('firstPetChoose', { species: 'Shiba Inu' })));
    await press(RNTL.screen.getByLabelText(en('firstPetContinue')));
    await settle();
    await RNTL.screen.unmount();
    for (let i = 0; i < 3; i += 1) {
      mockReplace.mockClear();
      await open();
      await settle();
      expect(mockReplace).toHaveBeenCalledWith('/');
      expect(RNTL.screen.queryByTestId('first-pet-stage')).toBeNull();
      await RNTL.screen.unmount();
    }
    expect(family(app).pets).toHaveLength(1);
    expect(family(app).pets[0].species).toBe('shiba');
  });
});

void P;
