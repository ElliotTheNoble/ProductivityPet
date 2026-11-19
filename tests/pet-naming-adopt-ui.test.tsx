import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { translate } from '@/i18n';
import { fixture } from './helpers';

// The optional name field in the adoption dialog: blank is fine, the rules show as the person types, a refused name cannot be adopted, and a good name
// is kept by the new pet (whatever animal is chosen).

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});

const FAMILY_KEY = '@ProductivityPet:petFamily';
const en = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('en', key, params);
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });
const nameInput = () => screen.getByTestId('adopt-name-input');

let AsyncStorage: { setItem: (k: string, v: string) => Promise<void>; getItem: (k: string) => Promise<string | null> };
beforeAll(async () => {
  const storageModule = require('@react-native-async-storage/async-storage');
  AsyncStorage = storageModule.default ?? storageModule;
  const family = fixture('family-v1-mixed')[FAMILY_KEY] as { pets: { id: string }[] };
  family.pets = family.pets.filter((p) => p.id === 'pet-1700000000000'); // one living pet, so there is room to adopt
  await AsyncStorage.setItem(FAMILY_KEY, JSON.stringify(family));
  await require('@/utils/pet-family').ensureFamilyLoaded();
});

const open = async () => {
  const { PetFamilyBar } = require('@/components/pet-family-bar') as typeof import('@/components/pet-family-bar');
  await render(<PetFamilyBar />);
  await flush();
  await fireEvent.press(screen.getByLabelText(en('adoptEggLabel')));
};
const savedPets = async () => JSON.parse((await AsyncStorage.getItem(FAMILY_KEY))!).pets as { id: string; name: string | null; species?: string }[];

describe('naming a pet in the adoption dialog', () => {
  test('the dialog has an optional name field with its rules, empty to start with', async () => {
    await open();
    expect(screen.getByText(en('petNameLabel'))).toBeTruthy();
    expect(nameInput().props.value).toBe('');
    expect(screen.getByText(en('petNameHelp', { max: 16 }))).toBeTruthy();
    expect(screen.getByText('0/16')).toBeTruthy();
    expect(screen.getByLabelText(en('adoptConfirm'))).toBeTruthy(); // Adopt is available with no name
  });

  test('the order in the dialog is: the name field, then the animal choice, then Cancel and Adopt', async () => {
    await open();
    const order: string[] = [];
    const walk = (n: any) => {
      if (!n || typeof n === 'string') return;
      const id = n.props?.testID as string | undefined;
      if (id === 'adopt-name-input' || id === 'species-cat' || id === 'species-duck') order.push(id);
      if (n.props?.accessibilityLabel === 'Adopt') order.push('adopt-button');
      (n.children ?? []).forEach(walk);
    };
    walk(screen.toJSON());
    expect(order.slice(0, 3)).toEqual(['adopt-name-input', 'species-cat', 'species-duck']);
    expect(order[order.length - 1]).toBe('adopt-button');
  });

  test('a refused name shows why and Adopt does nothing; no pet is added', async () => {
    await open();
    for (const [typed, message] of [['Mochi!', en('petNameCharacters')], ['x'.repeat(20), en('petNameTooLong', { max: 16 })], ['porn', en('petNameWord')], ['1234567', en('petNameLongNumber')]] as const) {
      await fireEvent.changeText(nameInput(), typed);
      expect(screen.getByText(message)).toBeTruthy();
      await fireEvent.press(screen.getByLabelText(en('adoptConfirm')));
      await flush();
    }
    expect(await savedPets()).toHaveLength(1);
    expect(screen.queryByText(/porn/i)).toBeNull(); // the message never repeats the word
  });

  test('a good name is cleaned up and kept by the new pet, with the animal that was chosen; the dialog closes', async () => {
    await open();
    await fireEvent.press(screen.getByTestId('species-duck'));
    await fireEvent.changeText(nameInput(), '  Quack   Norris ');
    await fireEvent.press(screen.getByLabelText(en('adoptConfirm')));
    await flush();
    await flush();
    const pets = await savedPets();
    expect(pets).toHaveLength(2);
    expect(pets[1]).toMatchObject({ name: 'Quack Norris', species: 'duck' });
    expect(screen.queryByTestId('adopt-name-input')).toBeNull();
    expect(screen.getAllByText('Quack Norris').length).toBeGreaterThan(0); // its chip in the pet row
  });

  test('a blank name adopts a pet with no name (its generated label is shown)', async () => {
    const { adoptNewEgg, peekFamily } = require('@/utils/pet-family') as typeof import('@/utils/pet-family');
    expect((await adoptNewEgg('panda', '   ')).ok).toBe(true);
    const family = peekFamily()!;
    const panda = family.pets[family.pets.length - 1];
    expect(panda.name).toBeNull();
    expect((await savedPets()).pop()).toMatchObject({ name: null, species: 'panda' });
  });
});
