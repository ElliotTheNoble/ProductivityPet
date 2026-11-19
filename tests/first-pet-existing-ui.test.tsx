import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { translate } from '@/i18n';
import { fixture } from './helpers';

// An existing profile (a saved family) is never sent to, or shown, the "Choose your first pet" screen.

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

beforeAll(async () => {
  await storage().setItem(FAMILY_KEY, JSON.stringify((fixture('family-v1-mixed') as Record<string, unknown>)[FAMILY_KEY]));
  await family().ensureFamilyLoaded();
});

describe('an existing profile that opens the address', () => {
  test('it is sent to Home, sees no choice, and its pets are untouched', async () => {
    const before = await storage().getItem(FAMILY_KEY);
    const { FirstPetScreen } = require('@/components/first-pet-screen') as typeof import('@/components/first-pet-screen');
    await require('@/utils/pet-family').ensureFamilyLoaded();
    await render(<FirstPetScreen />);
    await flush();
    await flush();
    expect(mockReplace).toHaveBeenCalledWith('/');
    expect(screen.queryByText(en('firstPetTitle'))).toBeNull();
    expect(JSON.parse((await storage().getItem(FAMILY_KEY))!).pets.map((p: { id: string; name: string }) => [p.id, p.name])).toEqual(JSON.parse(before!).pets.map((p: { id: string; name: string }) => [p.id, p.name]));
  });
});

describe('the gate (an existing profile)', () => {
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

  test('never for an existing profile', async () => {
    mockOnboarding = { status: 'existing' };
    mockPath = '/';
    await gate();
    expect(mockReplace).not.toHaveBeenCalled();
    expect(held()).toBe('false'); // an existing profile is never held
  });
});
