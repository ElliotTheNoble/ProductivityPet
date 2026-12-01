import AsyncStorage from '@react-native-async-storage/async-storage';
import * as ReactTop from 'react';
import * as ReactNative from 'react-native';
import { act, fireEvent, render, screen } from '@testing-library/react-native';

import { en, es } from '@/i18n';
import { BATH_DRY_HOLD_MS, isShowingBathDryHold } from '@/utils/pet-bathing';

// After a bath the pet is "drying" for 60 seconds: the Shop shows no accessories on the pet, does not let one be tried on or equipped, and says so; buying is unaffected,
// and everything comes back by itself. The drying time is the one saved on the pet (lastBathCompletedAt), so a refresh or switching pets never restarts it.

jest.mock('expo-router', () => ({
  useRouter: () => ({ push: jest.fn(), replace: jest.fn() }),
  usePathname: () => '/shop',
  useLocalSearchParams: () => ({}),
  Link: 'Link',
}));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ style }: { style: unknown }) => <V testID="picture" style={style} /> };
});

const NOW = Date.parse('2026-03-10T15:00:00.000Z');
const flush = () => act(async () => { for (let i = 0; i < 8; i += 1) await new Promise<void>((resolve) => setImmediate(() => resolve())); });
const DRYING = en.shopStillDrying;

beforeEach(() => {
  jest.useFakeTimers({ now: NOW, doNotFake: ['setImmediate', 'clearImmediate', 'nextTick', 'queueMicrotask', 'performance', 'hrtime'] });
});
afterEach(() => {
  jest.useRealTimers();
  jest.restoreAllMocks();
});

async function openShop(bathedSecondsAgo: number | null) {
  jest.resetModules();
  jest.doMock('react', () => ReactTop);
  jest.doMock('react-native', () => ReactNative);
  await AsyncStorage.clear();
  jest.spyOn(ReactNative, 'useWindowDimensions').mockReturnValue({ width: 390, height: 844, scale: 1, fontScale: 1 });
  const profiles = require('@/utils/pet-profile') as typeof import('@/utils/pet-profile');
  const profile = await profiles.getPetProfile();
  profiles.savePetProfile({ ...profile, pawTokens: 100, lastBathCompletedAt: bathedSecondsAgo === null ? '' : new Date(NOW - bathedSecondsAgo * 1000).toISOString() });
  expect(await (require('@/utils/shop-inventory') as typeof import('@/utils/shop-inventory')).purchaseShopItem('bow-1', 40)).toMatchObject({ success: true });
  const { ShopScreen } = require('@/components/shop-screen') as typeof import('@/components/shop-screen');
  await render(<ShopScreen />);
  await flush();
  return require('@/utils/pet-equipment') as typeof import('@/utils/pet-equipment');
}

describe('the drying time', () => {
  test('it is 60 seconds, from the saved bath time only', () => {
    expect(BATH_DRY_HOLD_MS).toBe(60000);
    const bathed = new Date(NOW - 10000).toISOString();
    expect(isShowingBathDryHold(bathed, new Date(NOW))).toBe(true);
    expect(isShowingBathDryHold(bathed, new Date(NOW + 49000))).toBe(true);
    expect(isShowingBathDryHold(bathed, new Date(NOW + 51000))).toBe(false); // 61 s after the bath
    expect(isShowingBathDryHold('', new Date(NOW))).toBe(false);
  });
  test('the words exist in English and Spanish', () => {
    expect(en.shopStillDrying).toBe("I'm still drying! Let's dress up in a little bit!");
    expect(es.shopStillDrying).toBe('¡Todavía me estoy secando! ¡Nos vestimos en un ratito!');
  });
});

describe('the Shop while the pet is drying', () => {
  test('the message shows, all accessories stay listed and buyable, and equipping does nothing', async () => {
    const equipment = await openShop(10);
    expect(screen.queryByText(DRYING)).not.toBeNull();
    expect(screen.queryByText('Pink Bow')).not.toBeNull();
    expect(screen.queryAllByText('Buy').length).toBeGreaterThan(0); // not hidden, not disabled by this
    await fireEvent.press(screen.getAllByText('Equip')[0]);
    await flush();
    expect(await equipment.getEquippedAccessories()).toEqual({ hat: null, bow: null }); // nothing was equipped
  });

  test('when the 60 seconds are over the message goes by itself and equipping works again', async () => {
    const equipment = await openShop(30); // 30 seconds left
    expect(screen.queryByText(DRYING)).not.toBeNull();
    await act(async () => {
      jest.setSystemTime(NOW + 31000);
      jest.advanceTimersByTime(31000);
    });
    await flush();
    expect(screen.queryByText(DRYING)).toBeNull();
    await fireEvent.press(screen.getAllByText('Equip')[0]);
    await flush();
    expect((await equipment.getEquippedAccessories()).bow).toBe('bow-1');
  });

  test('a pet that was never bathed, or bathed a while ago, shows no message and equips as usual', async () => {
    for (const bathed of [null, 120]) {
      const equipment = await openShop(bathed);
      expect(screen.queryByText(DRYING)).toBeNull();
      await fireEvent.press(screen.getAllByText('Equip')[0]);
      await flush();
      expect((await equipment.getEquippedAccessories()).bow).toBe('bow-1');
      await screen.unmount();
    }
  });
});
