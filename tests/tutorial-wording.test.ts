import { en, es } from '@/i18n';

// The tutorial talks to a player whose pet may be any of six animals, so its English text never says "her" or "she" (and the egg line is the neutral one).

describe('tutorial wording is neutral about the pet', () => {
  const keys = Object.keys(en).filter((k) => k.startsWith('tut')) as (keyof typeof en)[];

  test('there are tutorial strings to check', () => {
    expect(keys.length).toBeGreaterThan(20);
  });

  test.each(keys)('%s (English) does not call the pet "her"/"she"/"kitty"', (key) => {
    expect([key, /\b(her|hers|she|kitty|kitten)\b/i.test(en[key] as string)]).toEqual([key, false]);
  });

  test('the first egg line asks the player to complete tasks to help their pet hatch, in English and Spanish', () => {
    expect(en.tutWelcomeEgg).toBe('This is your egg! Complete tasks to help your pet hatch and grow into a happy pet.');
    expect(es.tutWelcomeEgg).toBe('¡Este es tu huevo! Completa tareas para ayudar a tu mascota a eclosionar y crecer feliz.');
  });

  test('the pet-care and welcome lines say "your pet" instead', () => {
    expect(en.tutWelcomeText).toBe('This is your pet! Finish tasks to help your pet grow and look after your pet along the way.');
    expect(en.tutCareText).toBe('Feed, Play and Rest keep your pet happy and healthy. Visit your pet every day!');
  });
});
