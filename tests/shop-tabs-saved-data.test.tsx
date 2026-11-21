import * as ReactNative from 'react-native';
import * as ReactTop from 'react';
import * as RNTL from '@testing-library/react-native';

import { T0, flush, freezeClock, loadApp, pet, unfreezeClock, type App } from './helpers';

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/shop',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});

// Phase 13a: changing the Shop navigation never touches what is saved. A kitty keeps the accessory she owns and wears, whichever animal is selected and whichever tab is open;
// an animal without accessories sees the message and can neither buy nor equip a kitty item; the kitty gets everything back when she is selected again.

beforeEach(() => freezeClock(T0));
afterEach(() => {
  unfreezeClock();
  jest.restoreAllMocks();
});

const P = '@ProductivityPet:';
const OWNED = `${P}ownedShopItems`;
const FAMILY = `${P}petFamily`;
const settle = () =>
  RNTL.act(async () => {
    for (let i = 0; i < 30; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve()));
  });
const familyJson = (selectedPetId: string) =>
  JSON.stringify({
    version: 1,
    selectedPetId,
    pets: [
      pet({ id: 'kit', name: 'Kit', equipped: { hat: null, bow: 'bow-1' } } as never),
      pet({ id: 'duck', name: 'Quack', species: 'duck' } as never),
    ],
    wallet: { pawTokens: 500 },
  });

async function boot(selected: string): Promise<App> {
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
  const app: App = await loadApp({ [FAMILY]: familyJson(selected), [OWNED]: JSON.stringify(['bow-1', 'bow-2']) });
  await app.family.ensureFamilyLoaded();
  await flush();
  return app;
}
const snapshot = async (app: App) => {
  const d = await app.dump();
  return JSON.stringify([...d.entries()].filter(([k]) => k === FAMILY || k === OWNED || k.includes('ownedShopItems') || k.includes('petFamily')).sort());
};

describe('the Shop navigation never changes saved accessory data', () => {
  test('with the duck selected: the message shows, no kitty item is offered, and the saved inventory, equipment and wallet are byte-for-byte unchanged', async () => {
    const app = await boot('duck');
    const before = await snapshot(app);
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    await RNTL.render(<ShopScreen />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Pet Accessories'));
    await settle();
    expect(RNTL.screen.queryByTestId('shop-accessories-soon')).not.toBeNull();
    expect(RNTL.screen.queryByText('Pink Bow')).toBeNull();
    expect(RNTL.screen.queryAllByText('✓ Owned').length).toBe(0);
    expect(RNTL.screen.queryAllByText('Buy').length).toBe(0);
    expect(RNTL.screen.queryAllByText('Equip').length).toBe(0);
    for (const tab of ['Toys', 'Pet Care']) await RNTL.fireEvent.press(RNTL.screen.getAllByText(tab)[0]);
    await settle();
    expect(await snapshot(app)).toBe(before);
    expect(JSON.parse((await app.dump()).get(OWNED)!)).toEqual(['bow-1', 'bow-2']);
    expect(app.family.peekFamily()!.pets.find((p) => p.id === 'kit')!.equipped).toEqual({ hat: null, bow: 'bow-1' });
  });

  test("opening the duck's Pet Accessories tab changes nothing: the duck wears nothing, and the inventory and wallet are as they were", async () => {
    const app = await boot('duck');
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    await RNTL.render(<ShopScreen />);
    await settle();
    await RNTL.fireEvent.press(RNTL.screen.getByText('Pet Accessories'));
    await settle();
    // no accessory card exists to press; the saved data is as it was and the duck wears nothing
    expect(app.family.peekFamily()!.pets.find((p) => p.id === 'duck')!.equipped).toEqual({ hat: null, bow: null });
    expect(JSON.parse((await app.dump()).get(OWNED)!)).toEqual(['bow-1', 'bow-2']);
    expect(app.family.peekFamily()!.wallet.pawTokens).toBe(500);
  });

  test('selecting the kitty brings everything back: her accessories, what she owns and what she wears', async () => {
    const app = await boot('kit');
    const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
    await RNTL.render(<ShopScreen />);
    await settle();
    expect(RNTL.screen.queryByTestId('shop-accessories-soon')).toBeNull();
    expect(RNTL.screen.queryByText('Pink Bow')).not.toBeNull();
    expect(RNTL.screen.queryAllByText('✓ Equipped').length).toBe(1); // the bow she wears
    expect(RNTL.screen.queryAllByText('✓ Owned').length + RNTL.screen.queryAllByText('Equip').length).toBeGreaterThan(0); // the other bow she owns
    expect(RNTL.screen.queryByText(/Pet Preview/)).not.toBeNull();
    expect(JSON.parse((await app.dump()).get(OWNED)!)).toEqual(['bow-1', 'bow-2']);
  });

  test('Backgrounds data stays in the code (its items are kept) even though it is not in the navigation', () => {
    const tabs = require('@/utils/shop-tabs') as typeof import('@/utils/shop-tabs');
    expect(tabs.shopTabVisible('Backgrounds', 'cat', false)).toBe(false);
    const src = require('fs').readFileSync(require('path').join(process.cwd(), 'src/components/shop-screen.tsx'), 'utf8') as string;
    expect(src).toContain("Backgrounds: [");
    expect(src).toContain("name: 'Backgrounds'");
    expect(src).toContain('Starry Night');
  });
});
