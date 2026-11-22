// EAS uploads: .easignore keeps the unused source sprite sheets out of every build upload, and nothing the app needs.
// (EAS reads .easignore INSTEAD of .gitignore, so it must repeat every .gitignore rule; the only additions are the two source-artwork folders.)

const fs = require('fs');
const path = require('path');
const ignore = require('ignore');

const rules = (file: string) =>
  fs
    .readFileSync(path.resolve(file), 'utf8')
    .split(/\r?\n/)
    .map((line: string) => line.trim())
    .filter((line: string) => line && !line.startsWith('#'));

// The species Pawadise source PNGs: for each newer animal its farewell + leaves PNGs and its postcard PNGs, and nothing else (so the WebP pictures beside them stay bundled).
const PAWADISE_SPECIES_FOLDERS: [string, string][] = [['duck', 'duck'], ['fancy_rat', 'fancy_rat'], ['panda', 'panda'], ['shiba', 'shiba'], ['turtle', 'turtle']];
const PAWADISE_SOURCE_PATTERNS = PAWADISE_SPECIES_FOLDERS.flatMap(([folder]) => [
  `/assets/images/rooms/backgrounds/pawadise/farewells/${folder}/*.png`,
  `/assets/images/rooms/backgrounds/pawadise/farewells/${folder}/${folder}_postcard/*.png`,
]);

// The six toy "pet playing" sheets (cut into the poses by scripts/split-toy-sheets.js): only these, never the toys sheets the Shop draws crops of, nor the WebP poses.
const TOY_PLAYING_SHEETS = [
  '/assets/images/shop/toys/kitty_playing.png',
  '/assets/images/shop/toys/duck/duck_playing.png',
  '/assets/images/shop/toys/fancy_rat/rat_playing.png',
  '/assets/images/shop/toys/panda/panda_playing.png',
  '/assets/images/shop/toys/shiba/shiba_playing.png',
  '/assets/images/shop/toys/turtle/turtle_playing.png',
  // the five newer animals' toys sheets: the app loads only the toy sprites cut from them (the kitty's kitty_toys.png is still bundled)
  '/assets/images/shop/toys/duck/duck_toys.png',
  '/assets/images/shop/toys/fancy_rat/rat_toys.png',
  '/assets/images/shop/toys/panda/panda_toys.png',
  '/assets/images/shop/toys/shiba/shiba_toys.png',
  '/assets/images/shop/toys/turtle/turtle_toys.png',
];

const SOURCE_FOLDERS = ['/assets/images/pets/bathing/species/', '/assets/images/pets/new_pet_stages/', '/assets/images/pets/dirty/species/', '/assets/images/pets/health/species/', '/assets/images/moods/species/', '/assets/images/pets/Activities/', '/assets/images/shop/banner/duck/duck_banner.png', '/assets/images/shop/banner/fancy_rat/rat_banner.png', '/assets/images/shop/banner/panda/panda_banner.png', '/assets/images/shop/banner/shiba/shiba_banner.png', '/assets/images/shop/banner/turtle/turtle_banner.png', ...PAWADISE_SOURCE_PATTERNS, ...TOY_PLAYING_SHEETS, '/assets/images/stats/stats_reflect.png', '/assets/images/stats/decor_asset.png', '/assets/images/stats/reflect/full/', '/assets/images/rooms/backgrounds/species_preview_room/'];

function walk(dir: string, out: string[] = []): string[] {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === 'node_modules' || entry.name === '.git') continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else out.push(path.relative('.', full).split(path.sep).join('/'));
  }
  return out;
}

describe('.easignore', () => {
  test('repeats every .gitignore rule exactly, and adds only the six source-artwork folders, the five species Shop banner PNGs and the species Pawadise PNGs', () => {
    const git = rules('.gitignore');
    const eas = rules('.easignore');
    expect(eas.slice(0, git.length)).toEqual(git);
    expect(eas.slice(git.length)).toEqual(SOURCE_FOLDERS);
  });

  test('everything .gitignore already leaves out is still left out', () => {
    const git = ignore().add(fs.readFileSync(path.resolve('.gitignore'), 'utf8'));
    const eas = ignore().add(fs.readFileSync(path.resolve('.easignore'), 'utf8'));
    for (const sample of ['node_modules/react/index.js', '.expo/settings.json', 'dist/index.html', 'expo-env.d.ts', 'keys/release.jks', 'ios/Podfile', 'android/build.gradle', 'x/example/a.txt', '.env.local']) {
      expect([sample, git.ignores(sample), eas.ignores(sample)]).toEqual([sample, true, true]);
    }
  });

  test('leaves out every original sheet (75 bathing sheets, 5 growth sheets, 5 dirty sheets, 10 sick / critical sheets, 5 mood sheets, 20 room-activity sheets, 5 Shop banner PNGs, 85 species Pawadise PNGs) and nothing else in the project', () => {
    const eas = ignore().add(fs.readFileSync(path.resolve('.easignore'), 'utf8'));
    const git = ignore().add(fs.readFileSync(path.resolve('.gitignore'), 'utf8'));
    const files = walk('.').filter((f) => !git.ignores(f));
    const excluded = files.filter((f) => eas.ignores(f));
    expect(excluded.length).toBe(231);
    for (const f of excluded) expect(f).toMatch(/^assets\/images\/(rooms\/backgrounds\/species_preview_room\/[a-z]+_room_preview\.png$|stats\/(stats_reflect|decor_asset)\.png$|stats\/reflect\/full\/[a-z-]+\.webp$|moods\/species\/[a-z]+[ _]moods\.png$|pets\/(bathing\/species\/(duck|fancy_rat|panda|shiba|turtle)\/|new_pet_stages\/|dirty\/species\/(duck|fancy_rat|panda|shiba|turtle)\/|health\/species\/(duck|fancy_rat|panda|shiba|turtle)\/|Activities\/(gym|study|cleaning|sleeping)\/(duck|fancy_rat|panda|shiba|turtle)\/)[^/]+\.png$|shop\/banner\/(duck|fancy_rat|panda|shiba|turtle)\/[a-z]+_banner\.png$|rooms\/backgrounds\/pawadise\/farewells\/(duck|fancy_rat|panda|shiba|turtle)\/([a-z]+_(farewell|leaves)\.png|(duck|fancy_rat|panda|shiba|turtle)_postcard\/[a-z]+_card_[0-9]+\.png)$|shop\/toys\/((duck|fancy_rat|panda|shiba|turtle)\/[a-z]+_(playing|toys)|kitty_playing)\.png$)/);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/bathing/species/')).length).toBe(75);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/new_pet_stages/')).length).toBe(5);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/dirty/species/')).length).toBe(5);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/health/species/')).length).toBe(10);
    expect(excluded.filter((f) => f.startsWith('assets/images/moods/species/')).length).toBe(5);
    expect(excluded).toContain('assets/images/stats/stats_reflect.png'); // the Reflect icon sheet is source artwork
    expect(excluded).toContain('assets/images/stats/decor_asset.png'); // so is the decor sheet
    expect(excluded.filter((f) => f.startsWith('assets/images/rooms/backgrounds/species_preview_room/')).length).toBe(6); // and the six room-preview sheets
    expect(excluded.filter((f) => f.startsWith('assets/images/stats/reflect/full/')).length).toBe(2); // and the two full-size Reflect crops
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/Activities/')).length).toBe(20);
    expect(excluded.filter((f) => f.startsWith('assets/images/shop/banner/') && f.endsWith('_banner.png')).length).toBe(5);
    const pawadise = excluded.filter((f) => f.startsWith('assets/images/rooms/backgrounds/pawadise/'));
    expect(pawadise.length).toBe(85); // 5 farewell + 5 leaves + 75 postcard PNGs
    expect(pawadise.filter((f) => f.includes('_postcard/')).length).toBe(75);
    const toySheets = excluded.filter((f) => f.startsWith('assets/images/shop/toys/'));
    expect(toySheets.length).toBe(11); // the six *_playing.png sheets and the five newer animals' *_toys.png sheets: never kitty_toys.png, a pose or a toy sprite
    expect(toySheets.filter((f) => f.endsWith('_playing.png')).length).toBe(6);
    expect(toySheets.filter((f) => f.endsWith('_toys.png')).length).toBe(5);
    expect(toySheets.some((f) => f.endsWith('kitty_toys.png'))).toBe(false);
    expect(pawadise.every((f) => f.endsWith('.png'))).toBe(true); // never a WebP
    expect(pawadise.some((f) => /Kitty|kitty|Envelope|maill_box|enterance/.test(f))).toBe(false); // the kitty's and the shared Pawadise pictures stay bundled
  });

  test('every picture the code loads, every script and every config file is still uploaded (the kitty\'s own bathing sheets included)', () => {
    const eas = ignore().add(fs.readFileSync(path.resolve('.easignore'), 'utf8'));
    const code = walk('src').filter((f) => /\.(ts|tsx)$/.test(f));
    let assets = 0;
    for (const file of code) {
      const text = fs.readFileSync(file, 'utf8') as string;
      for (const match of text.matchAll(/require\('@\/(assets\/[^']+)'\)/g)) {
        assets += 1;
        expect([file, match[1], eas.ignores(match[1])]).toEqual([file, match[1], false]);
        expect(fs.existsSync(path.resolve(match[1]))).toBe(true);
      }
    }
    expect(assets).toBeGreaterThan(300);
    for (const keep of ['assets/images/pets/bathing/soap_1.png', 'assets/images/pets/bathing/dry_5.png', 'assets/images/pets/species/bathing/duck/soap_1_baby.webp', 'assets/images/pets/species/duck/baby.png', 'assets/images/pets/species/dirty/duck/baby.webp', 'assets/images/pets/species/health/duck/sick_baby.webp', 'assets/images/pets/health/sick_baby.png', 'scripts/split-health-sheets.js', 'scripts/split-mood-sheets.js', 'scripts/split-activity-sheets.js', 'assets/images/pets/species/activities/duck/gym_baby.webp', 'assets/images/pets/gym_kitty.png', 'assets/images/shop/Shop_Banner.png', 'assets/images/shop/banner/duck/duck_banner.webp', 'assets/images/shop/banner/fancy_rat/rat_banner.webp', 'assets/images/shop/banner/panda/panda_banner.webp', 'assets/images/shop/banner/shiba/shiba_banner.webp', 'assets/images/shop/banner/turtle/turtle_banner.webp', 'scripts/convert-shop-banners.js', 'scripts/convert-pawadise-art.js', 'scripts/split-toy-sheets.js', 'src/utils/toys/toy-art.generated.ts', 'assets/images/shop/toys/kitty_toys.png', 'assets/images/shop/toys/poses/duck/duck_1.webp', 'assets/images/shop/toys/poses/cat/cat_24.webp', 'assets/images/shop/toys/poses/shiba/shiba_30.webp', 'assets/images/shop/toys/sprites/duck/duck_1.webp', 'assets/images/shop/toys/sprites/turtle/turtle_24.webp', 'assets/images/shop/toys/pieces.json', 'src/utils/pawadise-species-art.generated.ts', 'assets/images/rooms/backgrounds/pawadise/farewells/Kitty_farewell.png', 'assets/images/rooms/backgrounds/pawadise/farewells/Kitty_leaves.png', 'assets/images/rooms/backgrounds/pawadise/kitty_post_cards/kitty_card_1.png', 'assets/images/rooms/backgrounds/pawadise/Pawadise_enterance.png', 'assets/images/rooms/backgrounds/pawadise/Envelope.png', 'assets/images/rooms/backgrounds/pawadise/maill_box.png', 'assets/images/rooms/backgrounds/pawadise/farewells/duck/duck_farewell.webp', 'assets/images/rooms/backgrounds/pawadise/farewells/duck/duck_leaves.webp', 'assets/images/rooms/backgrounds/pawadise/farewells/fancy_rat/fancy_rat_postcard/rat_card_13.webp', 'assets/images/rooms/backgrounds/pawadise/farewells/shiba/shiba_postcard/shiba_card_1.webp', 'assets/images/rooms/backgrounds/pawadise/farewells/pieces.json', 'assets/images/moods/pet_moods.png', 'assets/images/moods/cards/duck/happy.webp', 'scripts/split-dirty-sheets.js', 'app.config.js', 'eas.json', 'package.json', 'scripts/split-bathing-sheets.js', 'scripts/build-web-demo.js', 'src/app/_layout.tsx']) {
      expect([keep, eas.ignores(keep)]).toEqual([keep, false]);
    }
  });

  test('no code or build file loads the excluded folders', () => {
    const files = [...walk('src').filter((f) => /\.(ts|tsx|js)$/.test(f)), 'app.config.js', 'eas.json', 'package.json', ...walk('scripts').filter((f) => f !== 'scripts/split-pet-sheets.js' && f !== 'scripts/split-bathing-sheets.js' && f !== 'scripts/split-dirty-sheets.js' && f !== 'scripts/split-health-sheets.js' && f !== 'scripts/split-mood-sheets.js' && f !== 'scripts/split-activity-sheets.js' && f !== 'scripts/convert-shop-banners.js' && f !== 'scripts/convert-pawadise-art.js' && f !== 'scripts/split-toy-sheets.js')];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8') as string;
      expect([file, /(require|import)[^\n]*(bathing\/species|new_pet_stages|dirty\/species|health\/species|moods\/species|pets\/Activities|_banner\.png|_playing\.png|farewells\/(duck|fancy_rat|panda|shiba|turtle)\/[^'"\n]*\.png)/.test(text)]).toEqual([file, false]);
    }
  });
});
