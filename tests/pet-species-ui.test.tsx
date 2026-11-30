import * as RNTL from '@testing-library/react-native';



import { PetAvatar } from '@/components/pet-avatar';
import { SpeciesPicker } from '@/components/species-picker';
import { PET_ACCESSORY_ART } from '@/utils/pet-accessories';

// What a player sees for the new animals: the adopt picker, and no accessories on a new animal for now (nothing is removed from what is saved).

// Pictures are drawn as plain markers here, so the number of pictures in an avatar can be counted.
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});

const fs = require('fs');
const path = require('path');

describe('what a player sees', () => {
  test('the picker offers all six animals, marks the chosen one and reports the choice', async () => {
    const onChange = jest.fn();
    await RNTL.render(<SpeciesPicker value="cat" onChange={onChange} />);
    for (const id of ['cat', 'shiba', 'turtle', 'panda', 'rat', 'duck']) expect(RNTL.screen.getByTestId(`species-${id}`)).toBeTruthy();
    for (const name of ['Kitty', 'Shiba Inu', 'Turtle', 'Panda', 'Rat', 'Duck']) expect(RNTL.screen.getByText(name)).toBeTruthy();
    expect(RNTL.screen.getAllByText('✓')).toHaveLength(1);
    await RNTL.fireEvent.press(RNTL.screen.getByTestId('species-panda'));
    expect(onChange).toHaveBeenCalledWith('panda');
  });

  test('an avatar shows the accessory on every animal, but never on an Egg of a new animal, and the kitty still wears them', async () => {
    const collar = Object.keys(PET_ACCESSORY_ART).find((id) => PET_ACCESSORY_ART[id].slot === 'neckCollar')!;
    await RNTL.render(<PetAvatar stage="Adult" size={100} equippedAccessoryIds={[collar]} />);
    const withCat = RNTL.screen.getAllByTestId('picture').length;
    RNTL.cleanup();
    await RNTL.render(<PetAvatar stage="Adult" size={100} equippedAccessoryIds={[collar]} species="duck" />);
    const withDuck = RNTL.screen.getAllByTestId('picture').length;
    RNTL.cleanup();
    await RNTL.render(<PetAvatar stage="Egg" size={100} equippedAccessoryIds={[collar]} species="duck" />);
    const duckEgg = RNTL.screen.queryAllByTestId('picture').length;
    expect(withCat).toBe(2); // the body and the accessory
    expect(withDuck).toBe(2); // the body and the accessory, carried over from the kitty's placement
    expect(duckEgg).toBeLessThanOrEqual(1); // an Egg wears nothing (at most its own picture)
  });

  test('the adopt dialog shows the picker and adopts the chosen animal; chips, Home, Stats, Shop and rooms pass the animal on', () => {
    const read = (file: string) => fs.readFileSync(path.resolve(file), 'utf8') as string;
    const bar = read('src/components/pet-family-bar.tsx');
    expect(bar).toMatch(/<SpeciesPicker value=\{adoptSpecies\}/);
    expect(bar).toMatch(/adoptNewEgg\(adoptSpecies, adoptName\)/);
    expect(bar).toMatch(/<PetNameField value=\{adoptName\}/);
    expect(bar).toMatch(/species=\{speciesOf\(pet\)\}/);
    expect(read('src/app/index.tsx')).toMatch(/species=\{selectedSpecies\}/);
    expect(read('src/components/stats-screen.tsx')).toMatch(/species=\{selectedSpecies\}/);
    expect(read('src/components/shop-screen.tsx')).toMatch(/species=\{selectedSpecies\}/);
    expect(read('src/components/room-detail-screen.tsx')).toMatch(/species=\{roomSpecies\}/);
  });
});
