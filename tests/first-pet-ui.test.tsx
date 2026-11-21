import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { translate } from '@/i18n';
import { fixture } from './helpers';

// The "Choose your first pet" screen and the gate that sends a new profile to it.

const mockReplace = jest.fn();
let mockPath = '/';
jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: mockReplace }),
  usePathname: () => mockPath,
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});
let mockOnboarding: { status: string } | null = { status: 'skipped' };
jest.mock('@/utils/onboarding', () => ({
  ...jest.requireActual('@/utils/onboarding'),
  useOnboarding: () => mockOnboarding,
}));

const FAMILY_KEY = '@ProductivityPet:petFamily';
const en = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('en', key, params);
const es = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('es', key, params);
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });
const SPECIES = ['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck'] as const;

const family = () => require('@/utils/pet-family') as typeof import('@/utils/pet-family');
const storage = () => {
  const m = require('@react-native-async-storage/async-storage');
  return (m.default ?? m) as { getItem: (k: string) => Promise<string | null>; setItem: (k: string, v: string) => Promise<void>; clear: () => Promise<void> };
};
const saved = async () => JSON.parse((await storage().getItem(FAMILY_KEY))!);

beforeEach(() => {
  mockReplace.mockClear();
  mockPath = '/';
  mockOnboarding = { status: 'skipped' };
});

describe('the gate (a brand-new profile)', () => {
  beforeAll(async () => {
    await family().ensureFamilyLoaded(); // empty storage: a new install with the choice open
  });

  const held = () => screen.getByTestId('held').props.children as string;
  const gate = async () => {
    const { useFirstPetGate } = require('@/components/first-pet-gate') as typeof import('@/components/first-pet-gate');
    const { Text } = require('react-native') as typeof import('react-native');
    // What the app shell does with it: while it is true nothing of the game is drawn (the probe stands for the screen).
    const Probe = () => <Text testID="held">{String(useFirstPetGate())}</Text>;
    await render(<Probe />);
    await flush();
    await flush();
  };

  test.each([
    ['skipped', '/'], ['skipped', '/tasks'], ['skipped', '/shop'], ['skipped', '/rooms/gym'], ['skipped', '/stats'],
    ['completed', '/'], ['completed', '/tasks'], ['completed', '/shop'], ['completed', '/rooms/gym'], ['completed', '/stats'],
  ])('a brand-new profile is sent to the screen once the welcome flow is finished (%s), from the game screen %s', async (status, path) => {
    mockOnboarding = { status };
    mockPath = path;
    await gate();
    expect(mockReplace.mock.calls).toEqual([['/first-pet']]);
    expect(held()).toBe('true'); // nothing of the game is drawn while the choice is open: the egg cannot be seen, tapped or grown
  });

  test.each([
    ['pending', '/'], [null, '/'], ['skipped', '/welcome'], ['completed', '/parent'], ['completed', '/dashboard'], ['completed', '/parent-security'], ['skipped', '/first-pet'],
  ])('never during the welcome flow, on the welcome or parent screens, on the screen itself, or before onboarding has loaded (%s, %s)', async (status, path) => {
    mockOnboarding = status ? { status } : null;
    mockPath = path;
    await gate();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(held()).toBe('false'); // the welcome flow, the parent area and the screen itself are never held
  });

  test('the tutorial stays hidden on the choice screen, so it starts only when the player reaches Home', () => {
    const { isTutorialRouteAllowed } = require('@/utils/tutorial-steps') as typeof import('@/utils/tutorial-steps');
    expect(isTutorialRouteAllowed('/first-pet')).toBe(false);
    expect(isTutorialRouteAllowed('/')).toBe(true);
  });
});

describe('the Choose your first pet screen (a brand-new profile)', () => {
  test('it opens on the Kitty (one big pet, arrows, six dots, a Choose button); the name is asked on the next step; English and Spanish texts exist', async () => {
    const { FirstPetScreen } = require('@/components/first-pet-screen') as typeof import('@/components/first-pet-screen');
    await render(<FirstPetScreen />);
    await flush();
    expect(screen.getByText(en('firstPetTitle'))).toBeTruthy();
    expect(screen.getAllByTestId('first-pet-stage')).toHaveLength(1);
    expect(screen.getByTestId('first-pet-species-name').props.children).toBe('Kitty');
    for (const id of SPECIES) expect(screen.getByTestId(`first-pet-dot-${id}`)).toBeTruthy();
    expect(screen.getByTestId('first-pet-dot-cat').props.accessibilityState.selected).toBe(true);
    expect(screen.getByLabelText(en('firstPetChoose', { species: 'Kitty' }))).toBeTruthy();
    expect(screen.queryByTestId('first-pet-name-input')).toBeNull();
    for (const key of ['firstPetTitle', 'firstPetHint', 'firstPetFail', 'firstPetBusy', 'firstPetBack', 'firstPetContinue'] as const) {
      expect([key, es(key) !== en(key)]).toEqual([key, true]);
    }
    expect(mockReplace).not.toHaveBeenCalled();
  });

  test('a refused name shows why and Continue does nothing; then a good name and another animal are saved on the same egg and the player goes to Home', async () => {
    const { FirstPetScreen } = require('@/components/first-pet-screen') as typeof import('@/components/first-pet-screen');
    await render(<FirstPetScreen />);
    await flush();
    const eggId = family().peekFamily()!.pets[0].id;
    await fireEvent.press(screen.getByLabelText(en('firstPetChoose', { species: 'Kitty' })));
    await fireEvent.changeText(screen.getByTestId('first-pet-name-input'), 'Mochi!');
    expect(screen.getByText(en('petNameCharacters'))).toBeTruthy();
    await fireEvent.press(screen.getByLabelText(en('firstPetContinue')));
    await flush();
    expect(family().peekFamily()!.starterChoicePending).toBe(true);
    expect(mockReplace).not.toHaveBeenCalled();

    await fireEvent.press(screen.getByLabelText(en('firstPetBack')));
    await fireEvent.press(screen.getByTestId('first-pet-dot-duck'));
    expect(screen.getByTestId('first-pet-dot-duck').props.accessibilityState.selected).toBe(true);
    await fireEvent.press(screen.getByLabelText(en('firstPetChoose', { species: 'Duck' })));
    await fireEvent.changeText(screen.getByTestId('first-pet-name-input'), '  Quack  ');
    await fireEvent.press(screen.getByLabelText(en('firstPetContinue')));
    await flush();
    await flush();
    const s = await saved();
    expect(s.pets).toHaveLength(1);
    expect(s.pets[0]).toMatchObject({ id: eggId, name: 'Quack', species: 'duck', growthUnits: 0 });
    expect(s.starterChoicePending).toBeUndefined();
    expect(mockReplace).toHaveBeenCalledWith('/');
  });

  test('once the choice is made, opening the address again sends the player straight back to Home and shows nothing to choose', async () => {
    const { FirstPetScreen } = require('@/components/first-pet-screen') as typeof import('@/components/first-pet-screen');
    await render(<FirstPetScreen />);
    await flush();
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(screen.queryByText(en('firstPetTitle'))).toBeNull();
    expect(screen.queryByTestId('first-pet-name-input')).toBeNull();
    expect(screen.queryByTestId('first-pet-stage')).toBeNull();
  });
});

