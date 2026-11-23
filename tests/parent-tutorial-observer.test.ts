import AsyncStorageStatic from '@react-native-async-storage/async-storage';

import { observeNewFamilyIfFirstLook } from '@/utils/parent-tutorial-observer';
import * as pt from '@/utils/parent-tutorial';
import * as profilesStatic from '@/utils/profiles';

// Phase 13h-2: the one-time first look at a family. It decides "genuinely new setup" or "existing" ONCE, before the first-time setup begins, and fails closed on anything unknown.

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
let mockFamily = true;
let mockHasVerifier = true;
let mockAccess: { state: string } | 'throws' = { state: 'unprotected' };
let mockHousehold: { parent: unknown; children: unknown[] } = { parent: null, children: [] };
let mockIntegrity = { loadFailed: false, duplicateChildIds: [] as string[], unreadableEntries: 0 };
let mockHouseholdThrows = false;
let mockActiveId: string | null = null; // null = the real active profile (the parent's own)
jest.mock('@/utils/profiles', () => {
  const actual = jest.requireActual('@/utils/profiles');
  return { ...actual, getActiveProfileId: () => mockActiveId ?? actual.getActiveProfileId() };
});
jest.mock('@/utils/dev-flags', () => {
  const mod = { ...jest.requireActual('@/utils/dev-flags'), __esModule: true };
  Object.defineProperty(mod, 'FAMILY_MODE_ENABLED', { get: () => mockFamily, enumerable: true });
  return mod;
});
jest.mock('@/utils/parent-gate', () => ({
  ...jest.requireActual('@/utils/parent-gate'),
  hasPinVerifier: () => mockHasVerifier,
  getParentAccess: async () => {
    if (mockAccess === 'throws') throw new Error('unreadable');
    return mockAccess;
  },
}));
jest.mock('@/utils/household', () => ({
  ...jest.requireActual('@/utils/household'),
  ensureHouseholdLoaded: async () => {
    if (mockHouseholdThrows) throw new Error('unreadable household');
    return mockHousehold;
  },
  getHouseholdIntegrity: () => mockIntegrity,
  hasAnyChildRecord: (h: { children: unknown[] }, info: { loadFailed: boolean; duplicateChildIds: string[]; unreadableEntries: number }) => h.children.length > 0 || info.loadFailed || info.duplicateChildIds.length > 0 || info.unreadableEntries > 0,
}));

const P = '@ProductivityPet:';
const ORIGIN = `${P}parentTutorialOrigin`;

beforeEach(async () => {
  mockFamily = true;
  mockHasVerifier = true;
  mockAccess = { state: 'unprotected' };
  mockHousehold = { parent: null, children: [] };
  mockIntegrity = { loadFailed: false, duplicateChildIds: [], unreadableEntries: 0 };
  mockHouseholdThrows = false;
  mockActiveId = null;
  await AsyncStorageStatic.clear();
  pt.resetParentTutorialForTests();
  await profilesStatic.ensureProfilesReady();
});
// (no jest.restoreAllMocks(): it would also reset the storage mock itself; the one spy below is restored by hand)

const marker = async () => { const raw = await AsyncStorageStatic.getItem(ORIGIN); return raw ? JSON.parse(raw) : null; };

describe('before the first-time setup begins', () => {
  test('an empty household with no Parent PIN is a genuinely new setup: the marker is saved and the offer becomes available', async () => {
    expect(await observeNewFamilyIfFirstLook()).toBe('new-setup');
    expect((await marker()).origin).toBe('new-setup');
    expect(pt.isParentTutorialOfferAvailable()).toBe(true);
  });

  test('a returning parent is never classified as new, and adding another child later never changes the first decision', async () => {
    // an existing family met for the first time (it has a parent profile, a child and a PIN)
    mockHousehold = { parent: { displayName: 'Alex', familyName: '' }, children: [{ id: 'c1' }] };
    mockAccess = { state: 'locked' };
    expect(await observeNewFamilyIfFirstLook()).toBe('existing');
    mockHousehold = { parent: { displayName: 'Alex', familyName: '' }, children: [{ id: 'c1' }, { id: 'c2' }] }; // another child
    expect(await observeNewFamilyIfFirstLook()).toBe('existing');
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    // and the other way round: a new setup stays new while the family grows during the setup
    pt.resetParentTutorialForTests();
    await AsyncStorageStatic.clear();
    mockHousehold = { parent: null, children: [] };
    mockAccess = { state: 'unprotected' };
    expect(await observeNewFamilyIfFirstLook()).toBe('new-setup');
    mockHousehold = { parent: { displayName: 'Alex', familyName: '' }, children: [{ id: 'c1' }] };
    mockAccess = { state: 'unlocked' };
    expect(await observeNewFamilyIfFirstLook()).toBe('new-setup'); // decided once, before the setup
  });

  test.each([
    ['a parent profile already exists', () => { mockHousehold = { parent: { displayName: 'A', familyName: '' }, children: [] }; }],
    ['a child record already exists', () => { mockHousehold = { parent: null, children: [{ id: 'c1' }] }; }],
    ['a Parent PIN already exists (locked)', () => { mockAccess = { state: 'locked' }; }],
    ['a Parent PIN already exists (unlocked)', () => { mockAccess = { state: 'unlocked' }; }],
    ['unreadable household entries count as children', () => { mockIntegrity = { loadFailed: false, duplicateChildIds: [], unreadableEntries: 2 }; }],
    ['duplicate child ids count as children', () => { mockIntegrity = { loadFailed: false, duplicateChildIds: ['c1'], unreadableEntries: 0 }; }],
  ])('existing family (%s): marked "existing", never offered', async (_name, setUp) => {
    setUp();
    expect(await observeNewFamilyIfFirstLook()).toBe('existing');
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
  });
});

describe('fails closed: nothing is decided unless everything could be read', () => {
  test.each([
    ['family mode is off', () => { mockFamily = false; }],
    ['the Parent PIN checker is not ready', () => { mockHasVerifier = false; }],
    ['the household could not be loaded', () => { mockHouseholdThrows = true; }],
    ['the household read failed', () => { mockIntegrity = { loadFailed: true, duplicateChildIds: [], unreadableEntries: 0 }; }],
    ['the PIN state cannot be read', () => { mockAccess = 'throws'; }],
    ['the PIN state is still being checked', () => { mockAccess = { state: 'checking' }; }],
  ])('%s: no marker, no offer', async (_name, setUp) => {
    setUp();
    expect(await observeNewFamilyIfFirstLook()).toBeNull();
    expect(await marker()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
  });

  test('a marker that cannot be saved is not used: no offer this session or later', async () => {
    const setItem = AsyncStorageStatic.setItem as unknown as jest.Mock;
    const real = setItem.getMockImplementation();
    setItem.mockImplementation(async () => { throw new Error('disk full'); });
    expect(await observeNewFamilyIfFirstLook()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    if (real) setItem.mockImplementation(real);
    expect(await marker()).toBeNull();
  });

  test('a child profile does nothing (the first look belongs to the parent profile)', async () => {
    mockActiveId = 'child-1';
    expect(await observeNewFamilyIfFirstLook()).toBeNull();
    expect(pt.isParentTutorialOfferAvailable()).toBe(false);
    expect(await AsyncStorageStatic.getAllKeys()).toEqual([]); // nothing was written anywhere
  });

  test('it changes nothing but the one marker record, and reads no secret', async () => {
    await AsyncStorageStatic.setItem(`${P}household`, 'HOUSEHOLD');
    await AsyncStorageStatic.setItem(`${P}petFamily`, 'FAMILY');
    const before = new Map((await AsyncStorageStatic.multiGet(await AsyncStorageStatic.getAllKeys())).map(([k, v]) => [k, v]));
    await observeNewFamilyIfFirstLook();
    const keys = await AsyncStorageStatic.getAllKeys();
    const after = new Map((await AsyncStorageStatic.multiGet(keys)).map(([k, v]) => [k, v]));
    const changed = [...after.keys()].filter((k) => after.get(k) !== before.get(k));
    expect(changed).toEqual([ORIGIN]);
  });
});
