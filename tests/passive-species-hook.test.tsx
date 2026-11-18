import * as RNTL from '@testing-library/react-native';

import { usePassiveSelectedSpecies } from '@/hooks/use-pet-family';

// The mood pictures follow the selected pet's animal WITHOUT asking for the pet family to be loaded or created (that would save a first family on a profile that has none):
// the hook only reads what the app has already loaded, and follows it live.

const mockFamilyApi = {
  ensureFamilyLoaded: jest.fn(async () => ({})),
  peekFamily: jest.fn(),
  subscribeToFamily: jest.fn(),
  getSelectedPet: jest.fn(),
};
jest.mock('@/utils/pet-family', () => ({
  ensureFamilyLoaded: (...args: unknown[]) => mockFamilyApi.ensureFamilyLoaded(...(args as [])),
  peekFamily: () => mockFamilyApi.peekFamily(),
  subscribeToFamily: (listener: unknown) => mockFamilyApi.subscribeToFamily(listener),
  getSelectedPet: (family: unknown) => mockFamilyApi.getSelectedPet(family),
}));

function Probe({ onValue }: { onValue: (value: string) => void }) {
  onValue(usePassiveSelectedSpecies());
  return null;
}

afterEach(() => {
  RNTL.cleanup();
  jest.clearAllMocks();
});

describe('usePassiveSelectedSpecies', () => {
  test('before the family is loaded it shows the kitty and never asks for the family to be loaded', async () => {
    mockFamilyApi.peekFamily.mockReturnValue(null);
    mockFamilyApi.subscribeToFamily.mockReturnValue(() => undefined);
    const seen: string[] = [];
    await RNTL.render(<Probe onValue={(v) => seen.push(v)} />);
    expect(seen[seen.length - 1]).toBe('cat');
    expect(mockFamilyApi.ensureFamilyLoaded).not.toHaveBeenCalled();
  });

  test('with a loaded family it shows the selected pet\'s animal, follows later changes, and still never loads anything', async () => {
    const family = { id: 'family' };
    mockFamilyApi.peekFamily.mockReturnValue(family);
    mockFamilyApi.getSelectedPet.mockReturnValue({ species: 'duck' });
    let listener: ((value: unknown) => void) | null = null;
    mockFamilyApi.subscribeToFamily.mockImplementation((l: (value: unknown) => void) => {
      listener = l;
      return () => undefined;
    });
    const seen: string[] = [];
    await RNTL.render(<Probe onValue={(v) => seen.push(v)} />);
    expect(seen[seen.length - 1]).toBe('duck');
    mockFamilyApi.getSelectedPet.mockReturnValue({ species: 'panda' });
    await RNTL.act(async () => {
      listener!(family);
    });
    expect(seen[seen.length - 1]).toBe('panda');
    expect(mockFamilyApi.ensureFamilyLoaded).not.toHaveBeenCalled();
  });
});
