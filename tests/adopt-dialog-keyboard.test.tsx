import { act, fireEvent, render, screen } from '@testing-library/react-native';
import * as React from 'react';

import { translate } from '@/i18n';
import { SPECIES_IDS } from '@/utils/pet-species';
import { fixture } from './helpers';

// The adoption dialog and the phone's on-screen keyboard.
//  1. When the keyboard shrinks the window below its width, the layout flips to "held sideways" and the pet bar moves its controls into the header. The dialog
//     (and its name field) must NOT be torn down by that: if it were, the keyboard would close, the window would grow back, the dialog would return and refocus
//     the field, and the keyboard would open again, over and over.
//  2. The name is optional, so opening the dialog must not open the keyboard: the field is never the first thing the web Modal focuses, and nothing asks for focus.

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

// the selected pet is always healthy: a sick or critical pet keeps the bar (and its health note) on screen, which would hide the problem these tests are about
jest.mock('@/utils/pet-family', () => {
  const actual = jest.requireActual('@/utils/pet-family');
  return { ...actual, getSelectedPet: (family: any) => { const pet = actual.getSelectedPet(family); return { ...pet, lifecycle: { ...pet.lifecycle, state: 'healthy' } }; } };
});

// counts how many times the name field is created (a remount would raise it)
const mounts = { field: 0 };
jest.mock('@/components/pet-name-field', () => {
  const actual = jest.requireActual('@/components/pet-name-field');
  const R = require('react');
  return {
    ...actual,
    PetNameField: (props: object) => {
      R.useEffect(() => { mounts.field += 1; }, []);
      return R.createElement(actual.PetNameField, props);
    },
  };
});

const FAMILY_KEY = '@ProductivityPet:petFamily';
const en = (key: Parameters<typeof translate>[1], params?: Record<string, string | number>) => translate('en', key, params);
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });
const ReactNative = require('react-native') as typeof import('react-native');
let dims = { width: 390, height: 844, scale: 1, fontScale: 1 };
const setWindow = async (view: { rerender: (ui: React.ReactElement) => unknown }, width: number, height: number, ui: () => React.ReactElement) => {
  dims = { width, height, scale: 1, fontScale: 1 };
  await view.rerender(ui()); // a NEW element each time: the same element object would not re-render
  await flush();
};

beforeAll(async () => {
  const storageModule = require('@react-native-async-storage/async-storage');
  const AsyncStorage = storageModule.default ?? storageModule;
  const family = fixture('family-v1-mixed')[FAMILY_KEY] as { pets: { id: string }[] };
  family.pets = family.pets.filter((p) => p.id === 'pet-1700000000000');
  await AsyncStorage.setItem(FAMILY_KEY, JSON.stringify(family));
  await require('@/utils/pet-family').ensureFamilyLoaded();
});

const openDialog = async () => {
  jest.spyOn(ReactNative, 'useWindowDimensions').mockImplementation(() => dims);
  const { PetFamilyBar } = require('@/components/pet-family-bar') as typeof import('@/components/pet-family-bar');
  const ui = () => <PetFamilyBar />;
  const view = await render(ui());
  await flush();
  await fireEvent.press(screen.getByLabelText(en('adoptEggLabel')));
  return { view, ui };
};

describe('the adoption dialog and the on-screen keyboard', () => {
  beforeEach(() => { dims = { width: 390, height: 844, scale: 1, fontScale: 1 }; mounts.field = 0; });

  test('the dialog and its name field survive the keyboard shrinking the window below its width, and the keyboard closing again', async () => {
    const { view, ui } = await openDialog();
    expect(screen.getByText(en('speciesPickTitle'))).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('adopt-name-input'), 'Mochi');
    expect(mounts.field).toBe(1);

    await setWindow(view, 390, 360, ui); // the keyboard opens: the window is now shorter than it is wide
    expect(screen.queryByLabelText(en('adoptEggLabel'))).toBeNull(); // the layout really did flip: the bar's own controls moved to the header
    expect(screen.getByText(en('speciesPickTitle'))).toBeTruthy(); // ...but the dialog is still there
    expect(screen.getByTestId('adopt-name-input').props.value).toBe('Mochi'); // with what was typed
    expect(mounts.field).toBe(1); // and the field was never torn down and re-created (no focus loss, no keyboard flapping)

    await fireEvent(screen.getByTestId('adopt-name-input'), 'blur'); // the keyboard is dismissed by hand: the dialog stays and so does the name
    expect(screen.getByText(en('speciesPickTitle'))).toBeTruthy();
    expect(screen.getByTestId('adopt-name-input').props.value).toBe('Mochi');

    await setWindow(view, 390, 844, ui); // the keyboard is gone
    expect(screen.getByText(en('speciesPickTitle'))).toBeTruthy();
    expect(screen.getByTestId('adopt-name-input').props.value).toBe('Mochi');
    expect(mounts.field).toBe(1);
  });

  test('turning the phone sideways and back keeps the dialog, its name and its animal choice', async () => {
    const { view, ui } = await openDialog();
    await fireEvent.changeText(screen.getByTestId('adopt-name-input'), 'Biscuit');
    await fireEvent.press(screen.getByTestId('species-duck'));
    await setWindow(view, 844, 390, ui); // landscape
    expect(screen.getByText(en('speciesPickTitle'))).toBeTruthy();
    expect(screen.getByTestId('adopt-name-input').props.value).toBe('Biscuit');
    await setWindow(view, 390, 844, ui); // portrait again
    expect(screen.getByText(en('speciesPickTitle'))).toBeTruthy();
    expect(screen.getByTestId('adopt-name-input').props.value).toBe('Biscuit');
    expect(mounts.field).toBe(1);
  });

  test("opening the dialog does not ask for the keyboard: no autofocus, and the web Modal's first focus goes to a holder that is not a text field", async () => {
    await openDialog();
    expect(screen.getByTestId('adopt-name-input').props.autoFocus).toBeFalsy();
    const holder = screen.getByTestId('adopt-dialog-focus-holder');
    expect(holder.props.tabIndex).toBe(-1); // focusable by code (the Modal's first focus), never by Tab
    // the holder comes before the name field in the dialog, so it is what the Modal focuses first
    const order: string[] = [];
    const walk = (n: any) => {
      if (!n || typeof n === 'string') return;
      const id = n.props?.testID as string | undefined;
      if (id === 'adopt-dialog-focus-holder' || id === 'adopt-name-input') order.push(id);
      (n.children ?? []).forEach(walk);
    };
    walk(screen.toJSON());
    expect(order.slice(0, 2)).toEqual(['adopt-dialog-focus-holder', 'adopt-name-input']);
  });

  test('any of the six animals can be chosen with Adopt available, without ever touching the name field', async () => {
    await openDialog();
    expect(SPECIES_IDS).toHaveLength(6);
    for (const id of SPECIES_IDS) {
      await fireEvent.press(screen.getByTestId(`species-${id}`));
      expect(screen.getByTestId('adopt-name-input').props.value).toBe(''); // still empty
      expect(screen.getByLabelText(en('adoptConfirm')).props.accessibilityState?.disabled).not.toBe(true); // Adopt is available with no name
    }
  });
});
