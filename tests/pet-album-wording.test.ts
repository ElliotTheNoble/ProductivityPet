import { translate } from '@/i18n';

// The Pet Album and Pet Pawadise wording is species-neutral ("pet" / "mascota"), for the kitty and the five newer animals alike. Only the kitty's own farewell picture
// description keeps her name (the newer animals use fwAltPet).

const en = (key: Parameters<typeof translate>[1]) => translate('en', key);
const es = (key: Parameters<typeof translate>[1]) => translate('es', key);

const NINE = ['albEvery', 'albEmptyText', 'albNotFoundTitle', 'albAbout', 'albMemRetired', 'albMemCritical', 'albMemSick', 'albMemGrowing', 'albSwitch'] as const;

describe('Pet Album wording is species-neutral', () => {
  test('English: the nine album strings say "pet" and never "kitty"', () => {
    expect(en('albEvery')).toBe("📖 Every pet you've raised");
    expect(en('albEmptyText')).toBe("Your pet's story will appear here as soon as your pet profile is ready.");
    expect(en('albNotFoundTitle')).toBe("We couldn't find that pet");
    expect(en('albAbout')).toBe('✨ About this pet');
    expect(en('albMemRetired')).toMatch(/^This pet is relaxing in Pet Pawadise\. Everything about them is safe/);
    expect(en('albMemCritical')).toMatch(/^This pet is in critical condition and needs care right away\./);
    expect(en('albMemSick')).toMatch(/^This pet isn't feeling well\. Caring for them/);
    expect(en('albMemGrowing')).toMatch(/^This pet is growing with you/);
    expect(en('albSwitch')).toBe('Switch to this pet');
    for (const key of NINE) expect([key, /kitty|kitten|cat\b/i.test(en(key))]).toEqual([key, false]);
  });

  test('Spanish: "mascota" with the feminine pronouns and verb endings, never "gatito"', () => {
    expect(es('albEvery')).toBe('📖 Todas las mascotas que has criado');
    expect(es('albEmptyText')).toBe('La historia de tu mascota aparecerá aquí en cuanto su perfil esté listo.');
    expect(es('albNotFoundTitle')).toBe('No pudimos encontrar a esa mascota');
    expect(es('albAbout')).toBe('✨ Sobre esta mascota');
    expect(es('albMemRetired')).toMatch(/^Esta mascota está descansando en Pet Pawadise\. Todo lo suyo está a salvo y puedes traerla a casa gratis/);
    expect(es('albMemCritical')).toMatch(/^Esta mascota está en estado crítico y necesita cuidados ya\. Es gratis: aliméntala, báñala o juega con ella /);
    expect(es('albMemSick')).toBe('Esta mascota no se siente bien. Cuidarla (es gratis) la ayudará a recuperarse. 💗');
    expect(es('albMemGrowing')).toMatch(/^Esta mascota crece contigo:/);
    expect(es('albSwitch')).toBe('Cambiar a esta mascota');
    for (const key of NINE) {
      expect([key, /gatit|gato\b/i.test(es(key))]).toEqual([key, false]);
      expect([key, /\b(este|ese|todos los) mascota/i.test(es(key))]).toEqual([key, false]); // the noun is feminine
    }
  });

  test('the kitty\'s own farewell picture description is unchanged, and the newer animals have a neutral one', () => {
    expect(en('fwAlt')).toBe('Your kitty waving goodbye with her suitcase');
    expect(es('fwAlt')).toBe('Tu gatito despidiéndose con su maleta');
    expect(en('fwAltPet')).toBe('Your pet waving goodbye with their suitcase');
    expect(es('fwAltPet')).toBe('Tu mascota despidiéndose con su maleta');
  });
});
