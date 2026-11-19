import { BLOCKED_WORDS_EN, BLOCKED_WORDS_ES } from '@/utils/pet-name-words';

// The rules for a pet's name. One function (checkPetName) is used everywhere a name is typed, so the same rules apply to a new pet and a renamed one.
//
//  - Letters from any alphabet (accents included), digits, spaces, hyphens and apostrophes only.
//  - At most 16 visible characters (accents and other combining marks do not count; an emoji is not allowed at all).
//  - Leading and trailing spaces are removed and repeated spaces become one.
//  - Blank is allowed: the pet is then shown with its generated label ("Duck 1").
//  - A name that is not blank needs at least one letter or digit, and no run of more than five digits (so no phone numbers).
//  - No clearly inappropriate English or Spanish word (whole words only: see pet-name-words.ts).
//  - Duplicates are allowed.

export const PET_NAME_MAX_LENGTH = 16;
export const PET_NAME_MAX_DIGIT_RUN = 5;

export type PetNameProblem = 'too-long' | 'characters' | 'no-letter-or-digit' | 'long-number' | 'word';

export type PetNameCheck = { ok: true; name: string | null } | { ok: false; problem: PetNameProblem };

const ALLOWED = /^[\p{L}\p{M}\p{N} '’-]+$/u;
const HAS_LETTER_OR_DIGIT = /[\p{L}\p{N}]/u;
const LONG_DIGIT_RUN = new RegExp(`\\p{N}{${PET_NAME_MAX_DIGIT_RUN + 1},}`, 'u');
const COMBINING_MARK = /\p{M}/u;

// Trims, makes every run of spaces (or other white space) one space, and composes accents (so "é" typed as e + accent is one character).
export function cleanPetName(raw: string): string {
  return String(raw ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
}

// How many characters a person sees: combining marks are not counted.
export function visiblePetNameLength(name: string): number {
  let count = 0;
  for (const ch of name) if (!COMBINING_MARK.test(ch)) count += 1;
  return count;
}

const LOOK_ALIKES: Record<string, string> = { '0': 'o', '1': 'i', '3': 'e', '4': 'a', '5': 's', '7': 't' };

// The words of a name as the word check sees them: no accents, lower case, look-alike digits undone, split at everything that is not a letter.
export function petNameWords(name: string): string[] {
  const folded = name
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[013457]/g, (c) => LOOK_ALIKES[c] ?? c);
  return folded.split(/[^\p{L}]+/u).filter(Boolean);
}

const BLOCKED = new Set<string>([...BLOCKED_WORDS_EN, ...BLOCKED_WORDS_ES].map((w) => w.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()));

export function petNameHasBlockedWord(name: string): boolean {
  return petNameWords(name).some((word) => BLOCKED.has(word));
}

export function checkPetName(raw: string): PetNameCheck {
  const name = cleanPetName(raw);
  if (name === '') return { ok: true, name: null }; // blank: the generated label is used
  if (visiblePetNameLength(name) > PET_NAME_MAX_LENGTH) return { ok: false, problem: 'too-long' };
  if (!ALLOWED.test(name)) return { ok: false, problem: 'characters' };
  if (!HAS_LETTER_OR_DIGIT.test(name)) return { ok: false, problem: 'no-letter-or-digit' };
  if (LONG_DIGIT_RUN.test(name)) return { ok: false, problem: 'long-number' };
  if (petNameHasBlockedWord(name)) return { ok: false, problem: 'word' };
  return { ok: true, name };
}

// The string key of the message that explains a problem. The word problem never repeats the word.
export const PET_NAME_PROBLEM_KEYS = {
  'too-long': 'petNameTooLong',
  characters: 'petNameCharacters',
  'no-letter-or-digit': 'petNameNeedsLetter',
  'long-number': 'petNameLongNumber',
  word: 'petNameWord',
} as const satisfies Record<PetNameProblem, string>;
