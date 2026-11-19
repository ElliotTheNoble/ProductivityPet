import * as RNTL from '@testing-library/react-native';

import { ToyPlayCard } from '@/components/toy-play-card';
import { ToyShopSection, toyMessage } from '@/components/toy-shop-section';
import { translate } from '@/i18n';
import { pet } from './helpers';

// The Shop's Toys tab and Home Features list only the SELECTED pet's own animal's toys, leave out the toys that have no pose yet, keep owned toys of other animals in the inventory, and show
// the same toys in Spanish. (The family is a stand-in for the saved one: the components only read it.)

jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: () => <V testID="picture" /> };
});

let mockFamily: unknown = null;
jest.mock('@/hooks/use-pet-family', () => ({ ...jest.requireActual('@/hooks/use-pet-family'), usePetFamily: () => mockFamily }));

const familyOf = (species: string | undefined, toys: Record<string, number> = {}) => ({
  version: 1,
  selectedPetId: 'p',
  pets: [pet({ id: 'p', ...(species ? { species } : {}) } as never)],
  wallet: { pawTokens: 500 },
  toys,
});
const buyButtons = () => RNTL.screen.queryAllByRole('button').filter((b) => /^Buy /.test(String(b.props.accessibilityLabel ?? '')));
const labels = () => buyButtons().map((b) => String(b.props.accessibilityLabel));

afterEach(() => {
  RNTL.cleanup();
  mockFamily = null;
});

describe('Shop -> Toys shows the selected pet\'s own toys', () => {
  test.each([
    [undefined, 'Cat Toys', 24, ['Plush Mouse', 'Strawberry Milk Toy'], ['Duck Swim Ring', 'Cheese Wedge']],
    ['duck', 'Duck Toys', 24, ['Duck Swim Ring', 'Straw Nest'], ['Plush Mouse', 'Cheese Wedge']],
    ['rat', 'Fancy Rat Toys', 25, ['Cheese Wedge', 'Strawberry House'], ['Duck Swim Ring', 'Bamboo Bundle']],
    ['shiba', 'Shiba Toys', 29, ['Teddy Bear', 'Blue Spiky Bone'], ['Shiba Doll', 'Duck Swim Ring']],
    ['turtle', 'Turtle Toys', 24, ['Lettuce Leaf', 'Turtle Tube'], ['Teddy Bear', 'Duck Swim Ring']],
  ])('a %s pet: the %s block with %i toys, and no other animal\'s', async (species, title, count, shown, notShown) => {
    mockFamily = familyOf(species);
    await RNTL.render(<ToyShopSection />);
    expect(RNTL.screen.getByText(title)).toBeTruthy();
    expect(buyButtons()).toHaveLength(count);
    for (const name of shown) expect(RNTL.screen.getAllByText(name).length).toBeGreaterThan(0);
    for (const name of notShown) expect(RNTL.screen.queryByText(name)).toBeNull();
    for (const other of ['Cat Toys', 'Duck Toys', 'Fancy Rat Toys', 'Panda Toys', 'Shiba Toys', 'Turtle Toys'].filter((t) => t !== title)) expect(RNTL.screen.queryByText(other)).toBeNull();
  });

  test('a Panda is offered the 20 toys that have a pose; the four without one are not shown, but are not removed from the catalog', async () => {
    mockFamily = familyOf('panda');
    await RNTL.render(<ToyShopSection />);
    expect(buyButtons()).toHaveLength(20);
    for (const name of ['Panda Plush', 'Honeycomb Ball', 'Tire Swing', 'Bamboo Leaves']) expect(RNTL.screen.queryByText(name)).toBeNull();
    for (const name of ['Bamboo Bundle', 'Panda Hammock', 'Soccer Ball']) expect(RNTL.screen.getAllByText(name).length).toBeGreaterThan(0);
    const { getToySpeciesFor } = require('@/utils/toys/toy-catalog') as typeof import('@/utils/toys/toy-catalog');
    expect(getToySpeciesFor('panda')!.toys).toHaveLength(24);
  });

  test('the prices shown are the toys\' prices (the first Duck toys: 20, 10, 10)', async () => {
    mockFamily = familyOf('duck');
    await RNTL.render(<ToyShopSection />);
    expect(labels().slice(0, 3)).toEqual(['Buy Duck Swim Ring for 20 Paw Tokens', 'Buy Paper Sailboat for 10 Paw Tokens', 'Buy Duck Bow Plush for 10 Paw Tokens']);
  });

  test('the intro no longer talks only about kitties (English and Spanish), and a refused buy has a clear message', () => {
    expect(translate('en', 'toyIntro')).toBe('Play with toys to make your pet happy! Toys are used up after playtime.');
    expect(translate('es', 'toyIntro')).toContain('tu mascota');
    expect(toyMessage({ ok: false, reason: 'wrong-species' }, 'buy', { id: 'x', name: 'X', species: 'cat', artSlot: 'r1c1', price: 1, happiness: 1 })).toBe('That toy is for a different kind of pet.');
    expect(toyMessage({ ok: false, reason: 'no-pose' }, 'play', { id: 'x', name: 'X', species: 'cat', artSlot: 'r1c1', price: 1, happiness: 1 })).toBe('That toy is not ready yet.');
  });
});

describe('Home Features lists the toys the selected pet owns and can play', () => {
  const OWNED = { 'cat-toy-mouse': 2, 'duck-toy-swim-ring': 1, 'panda-toy-bamboo-hoop': 3, 'panda-toy-tire-swing': 1 };

  test('a kitty sees only her own kind of toy (toys of the other animals stay in the saved inventory)', async () => {
    mockFamily = familyOf(undefined, OWNED);
    await RNTL.render(<ToyPlayCard />);
    expect(RNTL.screen.getByText('Plush Mouse')).toBeTruthy();
    expect(RNTL.screen.queryByText('Duck Swim Ring')).toBeNull();
    expect(RNTL.screen.queryByText('Bamboo Hoop')).toBeNull();
  });

  test('a duck sees only its own kind of toy', async () => {
    mockFamily = familyOf('duck', OWNED);
    await RNTL.render(<ToyPlayCard />);
    expect(RNTL.screen.getByText('Duck Swim Ring')).toBeTruthy();
    expect(RNTL.screen.queryByText('Plush Mouse')).toBeNull();
  });

  test('a toy with no pose yet is not listed even if it is in the inventory', async () => {
    mockFamily = familyOf('panda', OWNED);
    await RNTL.render(<ToyPlayCard />);
    expect(RNTL.screen.getByText('Bamboo Hoop')).toBeTruthy();
    expect(RNTL.screen.queryByText('Tire Swing')).toBeNull();
  });

  test('an animal with no toys of its own owned shows the empty message', async () => {
    mockFamily = familyOf('turtle', OWNED);
    await RNTL.render(<ToyPlayCard />);
    expect(RNTL.screen.getByText(translate('en', 'toysNone'))).toBeTruthy();
  });
});
