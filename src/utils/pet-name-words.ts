// Words that cannot be a pet's name (English and Spanish). Kept in this one small file so it is easy to review and change.
//
// How it is used (see pet-name.ts): the typed name is lower-cased, accents are removed, look-alike digits are undone (0 = o, 1 = i, 3 = e,
// 4 = a, 5 = s, 7 = t; other symbols are not allowed in a name at all), and the result is split into separate words at spaces, hyphens and apostrophes. A name is refused only when
// one of those WHOLE words is on a list below, so harmless names that merely contain a short word ("Cassidy", "Assassin", "Scunthorpe") are never refused.
// Write every entry in lower case without accents. Words that are also ordinary names, animals or everyday words ("Dick", "Cock", "Tits", "Zorra" = fox, "Perra", "Hell", "Damn") are deliberately NOT here, so a harmless name is never refused by mistake.

export const BLOCKED_WORDS_EN: readonly string[] = [
  // swearing
  'fuck', 'fucker', 'fucking', 'fucked', 'motherfucker', 'shit', 'shitty', 'bullshit', 'bitch', 'bastard', 'asshole', 'arsehole', 'dickhead', 'wanker', 'bollocks',
  // body parts and sex
  'pussy', 'cunt', 'penis', 'vagina', 'anus', 'boobs', 'porn', 'porno', 'sex', 'sexy', 'nude', 'slut', 'whore', 'horny', 'dildo', 'blowjob',
  // violence and hate
  'rape', 'rapist', 'nazi', 'hitler', 'terrorist', 'suicide', 'nigger', 'nigga', 'faggot', 'fag', 'retard', 'retarded', 'tranny', 'chink', 'spic', 'kike',
];

export const BLOCKED_WORDS_ES: readonly string[] = [
  // swearing
  'puta', 'puto', 'putas', 'putos', 'putada', 'mierda', 'joder', 'jodete', 'jodido', 'pendejo', 'pendeja', 'cabron', 'cabrona', 'carajo', 'culero', 'culera', 'chingar', 'chingada', 'chingado', 'chingatumadre', 'hijoputa', 'hijueputa', 'gilipollas', 'mamada',
  // body parts and sex
  'verga', 'pene', 'vagina', 'culo', 'tetas', 'cojones', 'sexo', 'sexual', 'porno', 'ramera', 'prostituta',
  // violence and hate
  'violar', 'violacion', 'violador', 'nazi', 'hitler', 'terrorista', 'suicidio', 'marica', 'maricon',
];
