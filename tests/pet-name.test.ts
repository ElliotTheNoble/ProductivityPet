import { PET_NAME_MAX_LENGTH, PET_NAME_PROBLEM_KEYS, checkPetName, cleanPetName, petNameHasBlockedWord, petNameWords, visiblePetNameLength } from '@/utils/pet-name';
import { BLOCKED_WORDS_EN, BLOCKED_WORDS_ES } from '@/utils/pet-name-words';
import { en, es } from '@/i18n';

// The pet-name rules: what is allowed, what is cleaned up, and what is refused.

const ok = (raw: string) => checkPetName(raw);
const problem = (raw: string) => {
  const r = checkPetName(raw);
  return r.ok ? null : r.problem;
};

describe('names that are accepted', () => {
  test.each(['Mochi', 'José', 'Señor Pato', 'Anne-Marie', "O'Neil", 'O’Neil', 'Luna 2', 'R2D2', 'Ñandú', 'Zoë', 'Åsa', 'Müller', '小白', 'Дружок', 'محمد', 'ひな', '12345', 'A', '7'])('%s', (name) => {
    expect(ok(name)).toEqual({ ok: true, name });
  });

  test('exactly 16 characters is fine, 17 is too long', () => {
    expect(ok('abcdefghijklmnop')).toEqual({ ok: true, name: 'abcdefghijklmnop' });
    expect(problem('abcdefghijklmnopq')).toBe('too-long');
    expect(PET_NAME_MAX_LENGTH).toBe(16);
  });

  test('accents do not use up characters: 16 visible letters typed with combining accents are accepted, and 16 composed ones too', () => {
    const decomposed = 'é'.normalize('NFD').repeat(16); // e + combining accent, sixteen times
    expect(decomposed.length).toBe(32);
    expect(ok(decomposed).ok).toBe(true);
    expect(ok('é'.repeat(17)).ok).toBe(false);
  });

  test('five digits in a row are fine; the digits can be spread out', () => {
    expect(ok('Luna 12345').ok).toBe(true);
    expect(ok('1 2 3 4 5 6 7 8').ok).toBe(true);
    expect(ok('Rex123 456').ok).toBe(true);
  });

  test('duplicates are allowed: the same name is accepted every time', () => {
    expect(ok('Mochi')).toEqual(ok('Mochi'));
    expect(ok('mochi')).toEqual({ ok: true, name: 'mochi' });
  });

  test('harmless names that contain a short word are not refused (whole words only)', () => {
    for (const name of ['Cassidy', 'Assassin', 'Scunthorpe', 'Essex', 'Sussex', 'Dickens', 'Cockney', 'Shiitake', 'Therapist', 'Analyst', 'Pennsylvania', 'Sextant', 'Cumin', 'Class', 'Peanut', 'Hello', 'Hell', 'Damn Fine', 'Perra', 'Concha', 'Cono', 'Sarah', 'Fagin', 'Dick', 'Cock', 'Zorra', 'Naked', 'Tits', 'Hooker', 'Cumin', 'Desnudo', 'Barbara', 'Pitt', 'Bastian', 'Rapunzel', 'Rapid', 'Grape', 'Terror', 'Sexton', 'Nazim', 'Pencil', 'Penelope', 'Vergara', 'Culotte', 'Pute']) {
      expect([name, ok(name).ok]).toEqual([name, true]);
    }
  });
});

describe('names that are cleaned up', () => {
  test('leading and trailing spaces go and repeated spaces become one', () => {
    expect(ok('  Mochi  ')).toEqual({ ok: true, name: 'Mochi' });
    expect(ok('Señor    Pato')).toEqual({ ok: true, name: 'Señor Pato' });
    expect(ok('Luna\t\n2')).toEqual({ ok: true, name: 'Luna 2' });
    expect(cleanPetName('  a   b  ')).toBe('a b');
  });

  test('accents are composed, so the same name typed two ways is the same name', () => {
    const typedTwoWays = 'José';
    expect(ok(typedTwoWays)).toEqual({ ok: true, name: 'José' });
  });

  test('spaces do not count against the limit once cleaned up', () => {
    expect(ok('   abcdefghijklmnop   ').ok).toBe(true);
  });
});

describe('blank names', () => {
  test('empty, spaces only and white space only are accepted and mean "no name" (the generated label is used)', () => {
    for (const blank of ['', '   ', '\t', '\n  \n']) expect(ok(blank)).toEqual({ ok: true, name: null });
  });
});

describe('names that are refused', () => {
  test('characters other than letters, numbers, spaces, hyphens and apostrophes', () => {
    for (const name of ['Mochi!', 'Mo.chi', 'Mochi 🐱', '🐱', 'a@b', '#1', 'Mo_chi', 'Mo/chi', 'Mochi<3', '"Mochi"', 'Mo,chi', 'a+b', '(Mochi)', 'Mochi​']) {
      expect([name, problem(name)]).toEqual([name, 'characters']);
    }
  });

  test('a name with no letter or number', () => {
    for (const name of ['-', "'", '- -', "'-'", '’']) expect([name, problem(name)]).toEqual([name, 'no-letter-or-digit']);
  });

  test('more than five digits in a row (phone numbers, house numbers)', () => {
    for (const name of ['123456', 'Luna 5551234567', '9' + '0'.repeat(8), 'Rex000000']) expect([name, problem(name)]).toEqual([name, 'long-number']);
  });

  test('a name that is too long wins over other problems it also has only in the order too-long, characters, letter, number, word', () => {
    expect(problem('a'.repeat(20) + '!')).toBe('too-long');
    expect(problem('!')).toBe('characters');
  });
});

describe('the inappropriate-word check', () => {
  test('English and Spanish words are refused, in any case, with or without accents', () => {
    for (const name of ['Fuck', 'SHIT', 'bitch', 'Puta', 'Mierda', 'PENDEJO', 'Cabrón', 'cabron', 'Hitler', 'Verga', 'sexo', 'Violación']) {
      expect([name, problem(name)]).toEqual([name, 'word']);
    }
  });

  test('a blocked word inside a longer name is refused when it stands alone as a word', () => {
    expect(problem('Big Fuck')).toBe('word');
    expect(problem('Mr-Puta')).toBe('word');
    expect(problem("Shit's")).toBe('word');
  });

  test('look-alike digits are undone, so "sh1t", "b1tch" and "p0rn" are caught', () => {
    for (const name of ['sh1t', 'b1tch', 'p0rn', 'f4g', '5ex', 'a55hole', 'fuck 5hit']) expect([name, problem(name)]).toEqual([name, 'word']);
    expect(petNameWords('Sh1t 4 U')).toEqual(['shit', 'a', 'u']);
  });

  test('only whole words count', () => {
    expect(petNameHasBlockedWord('Assassin')).toBe(false);
    expect(petNameHasBlockedWord('Pass Ass Pass')).toBe(false); // "ass" is deliberately not listed (a donkey)
    expect(petNameHasBlockedWord('Sex Pistols')).toBe(true);
    expect(petNameHasBlockedWord('Sextant')).toBe(false);
  });

  test('the message for a refused word never repeats the word, in either language', () => {
    expect(PET_NAME_PROBLEM_KEYS.word).toBe('petNameWord');
    expect(en.petNameWord).not.toMatch(/\{/);
    expect(es.petNameWord).not.toMatch(/\{/);
    expect(en.petNameWord).toBe("Let's pick a different name.");
  });

  test('the word lists are lower case, accent free, free of duplicates and free of spaces, so they are easy to review and match as written', () => {
    for (const list of [BLOCKED_WORDS_EN, BLOCKED_WORDS_ES]) {
      expect(new Set(list).size).toBe(list.length);
      for (const word of list) {
        expect([word, word === word.toLowerCase()]).toEqual([word, true]);
        expect([word, word === word.normalize('NFD').replace(/\p{M}/gu, '')]).toEqual([word, true]);
        expect([word, /^[a-z]+$/.test(word)]).toEqual([word, true]);
      }
    }
    expect(BLOCKED_WORDS_EN.length).toBeLessThan(120);
    expect(BLOCKED_WORDS_ES.length).toBeLessThan(120);
  });
});

describe('counting visible characters', () => {
  test('combining marks are not counted', () => {
    expect(visiblePetNameLength('José')).toBe(4);
    expect(visiblePetNameLength('José')).toBe(4);
    expect(visiblePetNameLength('')).toBe(0);
  });
});

describe('every message has an English and a Spanish text', () => {
  test('each problem key, the dialogs and the buttons exist in both languages', () => {
    const keys = [...Object.values(PET_NAME_PROBLEM_KEYS), 'petNameLabel', 'petNamePlaceholder', 'petNameHelp', 'petNameCount', 'adoptNameInvalid', 'renamePetButton', 'renamePetA11y', 'renamePetTitle', 'renamePetHelp', 'renamePetSave', 'renamePetFail', 'renamePetBusy', 'renamePetGone'] as const;
    for (const key of keys) {
      expect([key, typeof (en as Record<string, string>)[key]]).toEqual([key, 'string']);
      expect([key, typeof (es as Record<string, string>)[key]]).toEqual([key, 'string']);
      expect([key, (es as Record<string, string>)[key] !== (en as Record<string, string>)[key] || key === 'petNameCount']).toEqual([key, true]);
    }
  });
});
