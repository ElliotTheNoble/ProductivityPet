import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { translate } from '@/i18n';
import { fixture } from './helpers';

// The Pet Album's Rename Pet option: on a living, a retired and a passed-away pet's page; the rules show as the person types; the new name shows on the page
// and is saved; a blank name brings the generated label back.

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn(), back: jest.fn() }),
  usePathname: () => '/stats/lifetime/pets',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});

const FAMILY_KEY = '@ProductivityPet:petFamily';
const BISCUIT = 'pet-1700000000000'; // healthy adult, named "Biscuit" in the saved data
const SHADOW = 'pet-1700000000003'; // passed away
const SUNNY = 'pet-1700000000004'; // retired in Pawadise

const en = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('en', key, params);
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });
const input = () => screen.getByTestId('rename-pet-input');

let AsyncStorage: { setItem: (k: string, v: string) => Promise<void>; getItem: (k: string) => Promise<string | null> };
beforeAll(async () => {
  const storageModule = require('@react-native-async-storage/async-storage');
  AsyncStorage = storageModule.default ?? storageModule;
  const family = fixture('family-v1-mixed')[FAMILY_KEY];
  await AsyncStorage.setItem(FAMILY_KEY, JSON.stringify(family));
  const { ensureFamilyLoaded } = require('@/utils/pet-family');
  await ensureFamilyLoaded();
});

const detail = async (petId: string) => {
  const { PetAlbumDetailScreen } = require('@/components/pet-album-screen') as typeof import('@/components/pet-album-screen');
  await render(<PetAlbumDetailScreen petId={petId} />);
  await flush();
};

describe('Rename Pet on the Pet Album page', () => {
  test.each([[BISCUIT], [SUNNY], [SHADOW]])('%s: living, retired and passed-away pets all offer Rename Pet', async (id) => {
    await detail(id);
    expect(screen.getByText(/Rename Pet/)).toBeTruthy();
    expect(screen.getByLabelText(/^Rename /)).toBeTruthy();
  });

  test('the dialog starts with the current name, explains the rules as you type, only saves a name that follows them, and the new name shows on the page and in storage', async () => {
    await detail(BISCUIT);
    await fireEvent.press(screen.getByText(/Rename Pet/));
    expect(input().props.value).toBe('Biscuit');
    expect(screen.getByText(en('renamePetTitle', { name: 'Biscuit' }))).toBeTruthy();
    expect(screen.getByText(en('petNameHelp', { max: 16 }))).toBeTruthy();
    expect(screen.getByText('7/16')).toBeTruthy();

    await fireEvent.changeText(input(), 'Mochi 🐱');
    expect(screen.getByText(en('petNameCharacters'))).toBeTruthy();
    await fireEvent.changeText(input(), 'a'.repeat(20));
    expect(screen.getByText(en('petNameTooLong', { max: 16 }))).toBeTruthy();
    await fireEvent.changeText(input(), 'shit');
    expect(screen.getByText(en('petNameWord'))).toBeTruthy();
    expect(screen.queryByText(/shit/i)).toBeNull(); // the message never repeats the word (the typed text lives in the input's value only)
    await fireEvent.changeText(input(), '1234567');
    expect(screen.getByText(en('petNameLongNumber'))).toBeTruthy();

    // a refused name cannot be saved: pressing Save does nothing
    await fireEvent.press(screen.getByLabelText(en('renamePetSave')));
    await flush();
    expect(JSON.parse((await AsyncStorage.getItem(FAMILY_KEY))!).pets[0].name).toBe('Biscuit');

    await fireEvent.changeText(input(), '  Señor   Pato ');
    expect(screen.queryByRole('alert')).toBeNull();
    await fireEvent.press(screen.getByLabelText(en('renamePetSave')));
    await flush();
    await flush();
    expect(screen.queryByTestId('rename-pet-input')).toBeNull(); // the dialog closed
    expect(screen.getByLabelText(en('renamePetA11y', { name: 'Señor Pato' }))).toBeTruthy();
    expect(screen.getAllByText('Señor Pato').length).toBeGreaterThan(0); // the page title
    expect(JSON.parse((await AsyncStorage.getItem(FAMILY_KEY))!).pets[0].name).toBe('Señor Pato');
  });

  test.each([[SUNNY], [SHADOW]])('%s: a retired and a passed-away pet can be renamed from their page, and a blank name brings the generated label back', async (id) => {
    {
      await detail(id);
      await fireEvent.press(screen.getByText(/Rename Pet/));
      await fireEvent.changeText(input(), 'Starlight');
      await fireEvent.press(screen.getByLabelText(en('renamePetSave')));
      await flush();
      await flush();
      expect(screen.getAllByText('Starlight').length).toBeGreaterThan(0);
      const saved = JSON.parse((await AsyncStorage.getItem(FAMILY_KEY))!).pets.find((p: { id: string }) => p.id === id);
      expect(saved.name).toBe('Starlight');
      expect(!!saved.retired).toBe(id === SUNNY);
      expect(saved.lifecycle.state).toBe(id === SUNNY ? 'healthy' : 'deceased');

      await fireEvent.press(screen.getByText(/Rename Pet/));
      expect(input().props.value).toBe('Starlight'); // the dialog starts with the current name
      await fireEvent.changeText(input(), '   ');
      await fireEvent.press(screen.getByLabelText(en('renamePetSave')));
      await flush();
      await flush();
      expect(screen.queryByText('Starlight')).toBeNull();
      expect(screen.getAllByText(/^Kitty \d$/).length).toBeGreaterThan(0);
    }
  });

  test('the blank-name help shows the usual name as its example, and Cancel changes nothing', async () => {
    await detail(BISCUIT);
    await fireEvent.press(screen.getByText(/Rename Pet/));
    expect(screen.getByText(/such as "Kitty \d"/)).toBeTruthy();
    await fireEvent.changeText(input(), 'Zzz');
    await fireEvent.press(screen.getByLabelText(en('cancel')));
    await flush();
    expect(JSON.parse((await AsyncStorage.getItem(FAMILY_KEY))!).pets[0].name).not.toBe('Zzz');
  });
});
