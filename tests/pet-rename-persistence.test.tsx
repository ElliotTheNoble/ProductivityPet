import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { T0, TEST_PIN, configurePin, flush, freezeClock, loadApp, pet, unfreezeClock, type App } from './helpers';

jest.mock('@/utils/kdf-params', () => ({ DEFAULT_KDF: { alg: 'scrypt', N: 1024, r: 8, p: 1, dkLen: 32 } }));
jest.mock('expo-local-authentication', () => ({
  getEnrolledLevelAsync: jest.fn(async () => 2),
  authenticateAsync: jest.fn(async () => ({ success: true })),
}));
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
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});
const mockRouter = { push: jest.fn(), replace: jest.fn(), back: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter, usePathname: () => '/parent', useLocalSearchParams: () => ({}), Link: 'Link' }));

// "Child can rename their pets": it survives closing and reopening the app, turning it back on gives the child the button again with every pet exactly as it
// was, and renamePet itself enforces it even when the Album page was already open (and the dialog already showing) when the parent changed it.

const originalFamilyMode = process.env.EXPO_PUBLIC_FAMILY_MODE;
beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  if (originalFamilyMode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = originalFamilyMode;
  jest.restoreAllMocks();
});

const P = '@ProductivityPet:';
const scoped = (id: string, name: string) => `${P}p:${id}:${name}`;
const H = () => require('@/utils/household') as typeof import('@/utils/household');
const i18n = () => require('@/i18n') as typeof import('@/i18n');
const en = (key: string, params?: Record<string, string | number>) => i18n().translate('en', key as never, params as never);
const es = (key: string, params?: Record<string, string | number>) => i18n().translate('es', key as never, params as never);
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 30; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const enter = async (app: App, id: string) => expect(await app.profiles.switchProfile(id)).toMatchObject({ ok: true });
const familyJson = (pets: object[]) => JSON.stringify({ version: 1, selectedPetId: (pets[0] as { id: string }).id, pets, wallet: { pawTokens: 120 } });
const renameButton = () => RNTL.screen.getByLabelText(/^(Rename|Cambiar el nombre de) /);
const isDisabled = () => renameButton().props.accessibilityState?.disabled === true;

async function boot() {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
  const app: App = await loadApp();
  await app.profiles.ensureProfilesReady();
  await configurePin(app, { unlocked: true });
  const added = await H().addChild('Mia');
  if (!added.ok || !added.id) throw new Error('child not added');
  const id = added.id;
  await (require('@/utils/family-profiles') as typeof import('@/utils/family-profiles')).reconcileFamilyProfiles();
  await app.AsyncStorage.setItem(scoped(id, 'petFamily'), familyJson([pet({ id: 'tula', name: 'Tula', species: 'turtle' } as never), pet({ id: 'rex', name: 'Rex', species: 'rat' } as never)]));
  return { app, id };
}
// Closes and reopens the whole app on the same storage, signs in as a parent again and enters the child.
async function reopen(app: App, id: string) {
  await flush();
  const next = await loadApp(undefined, await app.dump());
  await next.profiles.ensureProfilesReady();
  await configurePin(next, { unlocked: true });
  return next;
}
const openAlbum = async (petId: string) => {
  const { PetAlbumDetailScreen } = require('@/components/pet-album-screen') as typeof import('@/components/pet-album-screen');
  await RNTL.render(<PetAlbumDetailScreen petId={petId} />);
  await settle();
};
const savedNames = async (app: App, id: string) => (JSON.parse((await app.dump()).get(scoped(id, 'petFamily'))!).pets as { id: string; name: string }[]).map((p) => [p.id, p.name]);

describe('the setting survives closing the app', () => {
  test('off -> close and reopen -> still off for that child (and the other children and pets are as they were) -> the Rename button is still disabled', async () => {
    const { app, id } = await boot();
    expect(await H().updateChildSettings(id, { canRenamePets: false })).toMatchObject({ ok: true });
    await flush();
    const before = await savedNames(app, id);

    const again = await reopen(app, id);
    const household = await H().ensureHouseholdLoaded();
    expect(household.children[0].settings.canRenamePets).toBe(false);
    await enter(again, id);
    await again.family.ensureFamilyLoaded();
    expect(await savedNames(again, id)).toEqual(before);
    await openAlbum('tula');
    expect(isDisabled()).toBe(true);
    expect(RNTL.screen.getByTestId('rename-pet-note').props.children).toBe(en('renamePetOff'));
    expect(await again.family.renamePet('tula', 'Other')).toEqual({ ok: false, reason: 'not-allowed' });
    expect(await savedNames(again, id)).toEqual(before);
  });

  test('turning it back on (Parent Mode) enables the button again, and no pet loses anything: names, wallet, growth and history are identical', async () => {
    const { app, id } = await boot();
    await enter(app, id);
    const original = JSON.parse(JSON.stringify(await app.family.ensureFamilyLoaded()));
    await enter(app, 'main');
    expect(await H().updateChildSettings(id, { canRenamePets: false })).toMatchObject({ ok: true });
    await flush();

    const again = await reopen(app, id);
    await H().ensureHouseholdLoaded();
    expect(await H().updateChildSettings(id, { canRenamePets: true })).toMatchObject({ ok: true });
    expect('canRenamePets' in H().peekHousehold()!.children[0].settings).toBe(false);
    await enter(again, id);
    const loaded = await again.family.ensureFamilyLoaded();
    expect(loaded.pets).toEqual(original.pets);
    expect(loaded.wallet).toEqual(original.wallet);
    await openAlbum('tula');
    expect(isDisabled()).toBe(false);
    expect(RNTL.screen.queryByTestId('rename-pet-note')).toBeNull();
    expect(await again.family.renamePet('tula', 'Tulip')).toEqual({ ok: true, name: 'Tulip' });
  });
});

describe('enforced even when the Album was already open', () => {
  test('the page and its dialog are open while the parent turns it off: Save is refused by renamePet, the name does not change, the dialog explains why and the page then disables the button', async () => {
    const { app, id } = await boot();
    await enter(app, id);
    await app.family.ensureFamilyLoaded();
    await openAlbum('tula');
    expect(isDisabled()).toBe(false);
    await RNTL.fireEvent.press(RNTL.screen.getByText(en('renamePetButton')));
    await RNTL.fireEvent.changeText(RNTL.screen.getByTestId('rename-pet-input'), 'Sneaky');
    // the parent turns it off now (the screen was drawn before, and the dialog is open)
    await RNTL.act(async () => {
      expect(await H().updateChildSettings(id, { canRenamePets: false })).toMatchObject({ ok: true });
    });
    await RNTL.fireEvent.press(RNTL.screen.getByLabelText(en('renamePetSave')));
    await settle();
    expect(app.family.peekFamily()!.pets.find((p) => p.id === 'tula')!.name).toBe('Tula');
    expect((await savedNames(app, id)).find(([pid]) => pid === 'tula')![1]).toBe('Tula');
    expect(RNTL.screen.getAllByText(en('renamePetOff')).length).toBeGreaterThanOrEqual(1); // the dialog's message (and the page's own note)
    expect(isDisabled()).toBe(true); // the page itself now shows the button disabled
  });

  test('the same refusal when the page held a stale "allowed" (the household is changed without telling the screen)', async () => {
    const { app, id } = await boot();
    await enter(app, id);
    await app.family.ensureFamilyLoaded();
    const policy = require('@/utils/pet-rename-policy') as typeof import('@/utils/pet-rename-policy');
    expect(policy.renameAccessNow()).toBe('allowed');
    await H().updateChildSettings(id, { canRenamePets: false });
    expect(await app.family.renamePet('rex', 'Stale')).toEqual({ ok: false, reason: 'not-allowed' });
    expect(app.family.peekFamily()!.pets.find((p) => p.id === 'rex')!.name).toBe('Rex');
  });
});

describe('English and Spanish', () => {
  test('the disabled-button note, the parent switch and the button read correctly in both languages (and switch with the language)', async () => {
    const { app, id } = await boot();
    await H().updateChildSettings(id, { canRenamePets: false });
    await enter(app, id);
    await app.family.ensureFamilyLoaded();
    await openAlbum('tula');
    expect(RNTL.screen.getByText(en('renamePetButton'))).toBeTruthy();
    expect(RNTL.screen.getByTestId('rename-pet-note').props.children).toBe('Your parent has turned off renaming.');
    await RNTL.act(async () => {
      i18n().setCurrentLanguage('es');
    });
    await settle();
    expect(RNTL.screen.getByText(es('renamePetButton'))).toBeTruthy();
    expect(RNTL.screen.getByTestId('rename-pet-note').props.children).toBe('Tu padre o madre ha desactivado el cambio de nombre.');
    expect(es('childCanRename')).toBe('El niño puede cambiar el nombre de sus mascotas');
    expect(en('childCanRename')).toBe('Child can rename their pets');
    expect(es('renamePetUnknown')).toBe('Cambiar el nombre no está disponible ahora mismo.');
    await RNTL.act(async () => {
      i18n().setCurrentLanguage('en');
    });
  });
});
