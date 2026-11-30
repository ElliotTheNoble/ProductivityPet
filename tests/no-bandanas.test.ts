import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';
import { equipAccessory, getEquipSlotForItem, getEquippedAccessories } from '@/utils/pet-equipment';

// Bandanas are not part of the game: they cannot be equipped, an old saved one is never shown as worn, and nothing else is touched.

let mockWorn: { hat: string | null; bow: string | null } = { hat: null, bow: null };
jest.mock('@/utils/pet-family', () => ({
  getEquippedForSelectedPet: jest.fn(async () => mockWorn),
  setSelectedPetEquipped: jest.fn(async () => undefined),
}));
jest.mock('@/utils/shop-inventory', () => ({ getOwnedShopItemIds: jest.fn(async () => new Set<string>()) }));

const bandanas = Object.keys(PET_ACCESSORY_ART).filter((id) => PET_ACCESSORY_ART[id].slot === 'neckBandana');

describe('no bandanas', () => {
  test('the artwork stays, but a bandana has no equipment slot and cannot be equipped', async () => {
    expect(bandanas).toHaveLength(12);
    for (const id of bandanas) {
      expect(getEquipSlotForItem(id)).toBeNull();
      await expect(equipAccessory(id)).resolves.toEqual({ success: false, reason: 'unknown-item' });
    }
    expect(getEquipSlotForItem('bow-1')).toBe('bow');
    expect(getEquipSlotForItem(Object.keys(PET_ACCESSORY_ART).find((id) => PET_ACCESSORY_ART[id].slot === 'headHat')!)).toBe('hat');
  });
  test('an old saved bandana is not shown as worn, and the hat is left exactly as saved', async () => {
    mockWorn = { hat: 'hat-1', bow: 'bandana-3' };
    await expect(getEquippedAccessories()).resolves.toEqual({ hat: 'hat-1', bow: null });
    mockWorn = { hat: null, bow: 'bow-2' };
    await expect(getEquippedAccessories()).resolves.toEqual({ hat: null, bow: 'bow-2' });
  });
  test('the Shop catalog has no bandana entry', () => {
    const source = require('fs').readFileSync(require('path').join(process.cwd(), 'src', 'components', 'shop-screen.tsx'), 'utf8') as string;
    expect(source.split('\n').filter((line) => /id: 'bandana-/.test(line) && !/^\s*\/\//.test(line))).toEqual([]);
  });
});
