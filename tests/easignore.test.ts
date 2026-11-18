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

const SOURCE_FOLDERS = ['/assets/images/pets/bathing/species/', '/assets/images/pets/new_pet_stages/', '/assets/images/pets/dirty/species/', '/assets/images/pets/health/species/', '/assets/images/moods/species/', '/assets/images/pets/Activities/', '/assets/images/shop/banner/duck/duck_banner.png', '/assets/images/shop/banner/fancy_rat/rat_banner.png', '/assets/images/shop/banner/panda/panda_banner.png', '/assets/images/shop/banner/shiba/shiba_banner.png', '/assets/images/shop/banner/turtle/turtle_banner.png'];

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
  test('repeats every .gitignore rule exactly, and adds only the six source-artwork folders and the five species Shop banner PNGs', () => {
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

  test('leaves out every original sheet (75 bathing sheets, 5 growth sheets, 5 dirty sheets, 10 sick / critical sheets, 5 mood sheets, 20 room-activity sheets, 5 Shop banner PNGs) and nothing else in the project', () => {
    const eas = ignore().add(fs.readFileSync(path.resolve('.easignore'), 'utf8'));
    const git = ignore().add(fs.readFileSync(path.resolve('.gitignore'), 'utf8'));
    const files = walk('.').filter((f) => !git.ignores(f));
    const excluded = files.filter((f) => eas.ignores(f));
    expect(excluded.length).toBe(125);
    for (const f of excluded) expect(f).toMatch(/^assets\/images\/(moods\/species\/[a-z]+[ _]moods\.png$|pets\/(bathing\/species\/(duck|fancy_rat|panda|shiba|turtle)\/|new_pet_stages\/|dirty\/species\/(duck|fancy_rat|panda|shiba|turtle)\/|health\/species\/(duck|fancy_rat|panda|shiba|turtle)\/|Activities\/(gym|study|cleaning|sleeping)\/(duck|fancy_rat|panda|shiba|turtle)\/)[^/]+\.png$|shop\/banner\/(duck|fancy_rat|panda|shiba|turtle)\/[a-z]+_banner\.png$)/);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/bathing/species/')).length).toBe(75);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/new_pet_stages/')).length).toBe(5);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/dirty/species/')).length).toBe(5);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/health/species/')).length).toBe(10);
    expect(excluded.filter((f) => f.startsWith('assets/images/moods/species/')).length).toBe(5);
    expect(excluded.filter((f) => f.startsWith('assets/images/pets/Activities/')).length).toBe(20);
    expect(excluded.filter((f) => f.startsWith('assets/images/shop/banner/') && f.endsWith('_banner.png')).length).toBe(5);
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
    for (const keep of ['assets/images/pets/bathing/soap_1.png', 'assets/images/pets/bathing/dry_5.png', 'assets/images/pets/species/bathing/duck/soap_1_baby.webp', 'assets/images/pets/species/duck/baby.png', 'assets/images/pets/species/dirty/duck/baby.webp', 'assets/images/pets/species/health/duck/sick_baby.webp', 'assets/images/pets/health/sick_baby.png', 'scripts/split-health-sheets.js', 'scripts/split-mood-sheets.js', 'scripts/split-activity-sheets.js', 'assets/images/pets/species/activities/duck/gym_baby.webp', 'assets/images/pets/gym_kitty.png', 'assets/images/shop/Shop_Banner.png', 'assets/images/shop/banner/duck/duck_banner.webp', 'assets/images/shop/banner/fancy_rat/rat_banner.webp', 'assets/images/shop/banner/panda/panda_banner.webp', 'assets/images/shop/banner/shiba/shiba_banner.webp', 'assets/images/shop/banner/turtle/turtle_banner.webp', 'scripts/convert-shop-banners.js', 'assets/images/moods/pet_moods.png', 'assets/images/moods/cards/duck/happy.webp', 'scripts/split-dirty-sheets.js', 'app.config.js', 'eas.json', 'package.json', 'scripts/split-bathing-sheets.js', 'scripts/build-web-demo.js', 'src/app/_layout.tsx']) {
      expect([keep, eas.ignores(keep)]).toEqual([keep, false]);
    }
  });

  test('no code or build file loads the excluded folders', () => {
    const files = [...walk('src').filter((f) => /\.(ts|tsx|js)$/.test(f)), 'app.config.js', 'eas.json', 'package.json', ...walk('scripts').filter((f) => f !== 'scripts/split-pet-sheets.js' && f !== 'scripts/split-bathing-sheets.js' && f !== 'scripts/split-dirty-sheets.js' && f !== 'scripts/split-health-sheets.js' && f !== 'scripts/split-mood-sheets.js' && f !== 'scripts/split-activity-sheets.js' && f !== 'scripts/convert-shop-banners.js')];
    for (const file of files) {
      const text = fs.readFileSync(file, 'utf8') as string;
      expect([file, /(require|import)[^\n]*(bathing\/species|new_pet_stages|dirty\/species|health\/species|moods\/species|pets\/Activities|_banner\.png)/.test(text)]).toEqual([file, false]);
    }
  });
});
