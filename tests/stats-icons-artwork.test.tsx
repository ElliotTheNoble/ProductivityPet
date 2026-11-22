import { act, render, screen, within } from '@testing-library/react-native';

import { en, es } from '@/i18n';
import { REFLECT_ART } from '@/utils/stats-reflect-art.generated';

// Phase 13b: the Stats screens use picture and vector icons instead of emoji. The two Reflect pictures are cut from the supplied stats_reflect.png (the notebook = My Mood Journey,
// the calendar = My Year in Review); the original sheet is kept unchanged and out of the app build.

jest.mock('expo-router', () => ({ useRouter: () => ({ push: jest.fn(), replace: jest.fn() }), usePathname: () => '/stats', Link: 'Link' }));
jest.mock('expo-image', () => {
  const { View: V } = require('react-native');
  return { Image: ({ source, style, testID }: { source: unknown; style: unknown; testID?: string }) => <V testID={testID ?? 'picture'} accessibilityLabel={String(source)} style={style} /> };
});

const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

const ROOT = process.cwd();
const read = (rel: string) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const sha = (b: any) => crypto.createHash('sha256').update(b).digest('hex');
const EMOJI = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}\u{2B50}\u{2764}]/u;
const easignore = () => read('.easignore').split(String.fromCharCode(13)).join('');
const flush = () => act(async () => { await new Promise<void>((resolve) => setImmediate(() => resolve())); });

// The pixel size of a WebP file, from its own header (Jest cannot decode WebP): a lossless picture is a VP8L chunk, one with a wrapper a VP8X chunk.
function webpSize(file: any): { width: number; height: number } {
  expect(file.toString('ascii', 0, 4)).toBe('RIFF');
  expect(file.toString('ascii', 8, 12)).toBe('WEBP');
  let at = 12;
  while (at + 8 <= file.length) {
    const kind = file.toString('ascii', at, at + 4);
    const size = file.readUInt32LE(at + 4);
    if (kind === 'VP8X') return { width: 1 + file.readUIntLE(at + 12, 3), height: 1 + file.readUIntLE(at + 15, 3) };
    if (kind === 'VP8L') {
      const bits = file.readUInt32LE(at + 9);
      return { width: (bits & 0x3fff) + 1, height: ((bits >> 14) & 0x3fff) + 1 };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error('not a WebP picture');
}

describe('the Reflect pictures', () => {
  const pieces = JSON.parse(read('assets/images/stats/reflect/pieces.json')) as {
    sheet: string; sheetSha256: string; sheetWidth: number; sheetHeight: number;
    pieces: Record<string, { left: number; top: number; width: number; height: number; rgbaSha256: string; displayWidth: number; displayHeight: number; displayWebpBytes: number; fullWebpBytes: number }>;
  };
  const fullSize = (name: string) => fs.statSync(path.join(ROOT, `assets/images/stats/reflect/full/${name}.webp`)).size;

  test('the original sheet is kept unchanged (the recorded fingerprint is the file as supplied) and is left out of the app build', () => {
    const sheet = fs.readFileSync(path.join(ROOT, 'assets/images/stats/stats_reflect.png'));
    expect(sha(sheet)).toBe(pieces.sheetSha256);
    expect(easignore()).toMatch(/^\/assets\/images\/stats\/stats_reflect\.png$/m);
    // the two display WebP pictures are NOT excluded (the app loads them); only the full-size crops folder is
    expect(easignore().split('\n').filter((l: string) => /stats\/reflect\//.test(l))).toEqual(['/assets/images/stats/reflect/full/']);
  });

  test('the tracked stats_Icons.png original is still there and is the only copy (the untracked duplicate is gone)', () => {
    expect(fs.existsSync(path.join(ROOT, 'assets/images/task_icons/stats_Icons.png'))).toBe(true);
    expect(fs.existsSync(path.join(ROOT, 'assets/images/stats/stats_Icons.png'))).toBe(false);
    expect(crypto.createHash('md5').update(fs.readFileSync(path.join(ROOT, 'assets/images/task_icons/stats_Icons.png'))).digest('hex')).toBe('944082c580f1af5d7ada859f944e2f89');
  });

  test('the notebook is the LEFT shape of the sheet and the calendar the RIGHT one, and each picture is exactly that crop of the original pixels', () => {
    const { PNG } = require('pngjs');
    const png = PNG.sync.read(fs.readFileSync(path.join(ROOT, 'assets/images/stats/stats_reflect.png')));
    expect([png.width, png.height]).toEqual([pieces.sheetWidth, pieces.sheetHeight]);
    const mood = pieces.pieces['mood-journey'];
    const year = pieces.pieces['year-review'];
    expect(mood.left + mood.width).toBeLessThan(png.width / 2); // the notebook sits wholly in the left half
    expect(year.left).toBeGreaterThan(png.width / 2 - 1); // the calendar sits wholly in the right half
    expect(mood.left + mood.width).toBeLessThan(year.left);
    for (const box of [mood, year]) {
      const rgba = (globalThis as any).Buffer.alloc(box.width * box.height * 4);
      for (let y = 0; y < box.height; y += 1) {
        const from = ((box.top + y) * png.width + box.left) * 4;
        png.data.copy(rgba, y * box.width * 4, from, from + box.width * 4);
      }
      expect(sha(rgba)).toBe(box.rgbaSha256);
    }
  });

  test('the app loads the small DISPLAY pictures (256 px tall, lossless): the recorded size, the same shape as the icon, sharp enough for a 3x screen, and far smaller than the full crops', () => {
    const MAX_DRAWN_HEIGHT = 64; // the largest the icon is drawn on a normal screen (a magnified desktop page adds about 1.6x)
    for (const [name, key] of [['mood-journey', 'mood'], ['year-review', 'review']] as const) {
      const file = fs.readFileSync(path.join(ROOT, `assets/images/stats/reflect/${name}.webp`));
      const size = webpSize(file);
      const piece = pieces.pieces[name];
      expect([name, size]).toEqual([name, { width: piece.displayWidth, height: piece.displayHeight }]);
      expect([REFLECT_ART[key].width, REFLECT_ART[key].height]).toEqual([size.width, size.height]);
      expect(size.height).toBeGreaterThanOrEqual(MAX_DRAWN_HEIGHT * 3); // at least one real pixel per screen pixel on a 3x phone
      expect(size.height).toBeGreaterThanOrEqual(MAX_DRAWN_HEIGHT * 1.6 * 2); // and on a 2x screen with the page magnified
      expect(Math.abs(size.width / size.height - piece.width / piece.height)).toBeLessThan(0.01); // never stretched: the same shape as the icon
      expect(file.length).toBe(piece.displayWebpBytes);
      expect(file.length).toBeLessThan(100 * 1024);
      expect(file.length).toBeLessThan(fullSize(name) / 3); // at most a third of the full-size crop
    }
    expect(read('src/utils/stats-reflect-art.generated.ts')).toContain("require('@/assets/images/stats/reflect/mood-journey.webp')");
    expect(read('src/utils/stats-reflect-art.generated.ts')).toContain("require('@/assets/images/stats/reflect/year-review.webp')");
  });

  test('the lossless full-size crops are kept as regeneration sources (never loaded by the app, left out of uploads)', () => {
    for (const name of ['mood-journey', 'year-review']) {
      const file = fs.readFileSync(path.join(ROOT, `assets/images/stats/reflect/full/${name}.webp`));
      expect(webpSize(file)).toEqual({ width: pieces.pieces[name].width, height: pieces.pieces[name].height });
      expect(file.length).toBe(pieces.pieces[name].fullWebpBytes);
    }
    expect(read('src/utils/stats-reflect-art.generated.ts')).not.toMatch(/require\([^)]*\/full\//);
    expect(easignore()).toMatch(/^\/assets\/images\/stats\/reflect\/full\/$/m);
  });

  test('only the cut pictures are loaded by the app: no code requires a source sheet or a full-size crop', () => {
    for (const file of ['src/components/stats-screen.tsx', 'src/components/mood-journey-screen.tsx', 'src/components/year-review-screen.tsx', 'src/utils/stats-reflect-art.generated.ts', 'src/utils/stats-decor-art.generated.ts']) {
      expect(read(file)).not.toMatch(/require\([^)]*(stats_reflect|decor_asset|reflect\/full)/);
    }
  });
});

describe('the Stats screen', () => {
  async function renderStats() {
    const { StatsHubScreen } = require('@/components/stats-screen') as typeof import('@/components/stats-screen');
    await render(<StatsHubScreen />);
    await flush();
  }

  test('the Mood Journey card shows the notebook and the Year in Review card shows the calendar (never swapped)', async () => {
    await renderStats();
    const mood = screen.getByLabelText(en.statsMoodJourney);
    const review = screen.getByLabelText(en.statsYearReview);
    const sourceOf = (card: typeof mood, kind: 'mood' | 'review') => within(card).getByTestId(`reflect-icon-${kind}`).props.accessibilityLabel;
    expect(sourceOf(mood, 'mood')).toBe(String(REFLECT_ART.mood.source));
    expect(sourceOf(review, 'review')).toBe(String(REFLECT_ART.review.source));
    expect(within(mood).queryByTestId('reflect-icon-review')).toBeNull();
    expect(within(review).queryByTestId('reflect-icon-mood')).toBeNull();
    expect(REFLECT_ART.mood.source).not.toBe(REFLECT_ART.review.source);
  });

  test('no emoji is left anywhere on the page: Day Streak, the three headings, the Reflect cards and the background decorations are pictures', async () => {
    await renderStats();
    const json = JSON.stringify(screen.toJSON());
    expect(EMOJI.test(json)).toBe(false);
    expect(screen.queryAllByTestId('stats-decoration')).toHaveLength(4);
    expect(screen.queryByText('🔥')).toBeNull();
    expect(screen.queryByText(en.statsDayStreak)).not.toBeNull();
  });

  test('Spanish: the headings and card names are the plain Spanish words (no emoji)', () => {
    for (const key of ['statsLifetime', 'statsByCategory', 'statsReflect', 'statsMoodJourney', 'statsYearReview'] as const) {
      expect([key, EMOJI.test(es[key])]).toEqual([key, false]);
      expect([key, EMOJI.test(en[key])]).toEqual([key, false]);
    }
  });
});

describe('the Mood Journey, Year in Review, category and lifetime pages', () => {
  const SCREENS = ['mood-journey-screen', 'year-review-screen', 'lifetime-stat-screen', 'category-accomplishments-screen', 'streak-history-screen', 'token-history-screen', 'stats-screen'];
  const TITLE_KEYS = [
    'mjPattern', 'mjDailyView', 'mjReflection', 'mjJournalHistory', 'mjMonthly', 'mjCheckinsMonth', 'mjMixMonth', 'mjYearly', 'mjMixYear', 'mjByMonth',
    'yrWordsNow', 'yrWordsPast', 'yrTasksThisYear', 'yrMoodsYear', 'yrTokensTitle', 'yrConsistency', 'yrReflectionsTitle', 'yrKittyTitle', 'yrNothingTitle', 'yrEndNow', 'yrEndPast',
    'statsLifetime', 'statsByCategory', 'statsReflect', 'statsNextMax', 'catPageChart', 'catPageList', 'lifeMeasures', 'lifeOverTime', 'lifeByCategory', 'lifeCompletedList', 'histWhatMeasures', 'shActiveDays', 'shPerMonth', 'shStreaks', 'thOverTime', 'thBySource', 'thRecorded',
  ] as const;

  test('the screens contain no emoji (the ✓ tick that marks a chosen option is a plain text mark, not an emoji icon)', () => {
    for (const name of SCREENS) {
      const code = read(`src/components/${name}.tsx`).split('\n').filter((l: string) => !/^\s*(\/\/|\{\/\*|\*)/.test(l)).join('\n');
      const found = [...code.matchAll(new RegExp(EMOJI.source, 'gu'))].map((m) => m[0]).filter((c) => c !== '✓');
      expect([name, found]).toEqual([name, []]);
    }
  });

  test('every title and closing line is plain words in English AND Spanish (no emoji prefix), and exists in both', () => {
    for (const key of TITLE_KEYS) {
      expect([key, typeof (en as Record<string, unknown>)[key]]).toEqual([key, 'string']);
      expect([key, typeof (es as Record<string, unknown>)[key]]).toEqual([key, 'string']);
      expect([key, 'en', EMOJI.test((en as Record<string, string>)[key])]).toEqual([key, 'en', false]);
      expect([key, 'es', EMOJI.test((es as Record<string, string>)[key])]).toEqual([key, 'es', false]);
      expect([key, (en as Record<string, string>)[key].trim()]).toEqual([key, (en as Record<string, string>)[key]]);
    }
  });

  test('the panels use outline icons of one family instead (the DetailPanel icon is optional and hidden from screen readers)', async () => {
    const { DetailPanel } = require('@/components/detail-page-parts') as typeof import('@/components/detail-page-parts');
    const { Text } = require('react-native') as typeof import('react-native');
    await render(
      <>
        <DetailPanel title="With icon" icon="bar-chart-outline"><Text>a</Text></DetailPanel>
        <DetailPanel title="Without icon"><Text>b</Text></DetailPanel>
      </>
    );
    expect(screen.queryAllByTestId('panel-icon', { includeHiddenElements: true })).toHaveLength(1);
    expect(screen.queryByText('With icon')).not.toBeNull();
    for (const name of ['mood-journey-screen', 'year-review-screen', 'lifetime-stat-screen', 'category-accomplishments-screen', 'streak-history-screen', 'token-history-screen']) {
      const code = read(`src/components/${name}.tsx`);
      const panels = code.match(/<DetailPanel\b[^>]*>/g) ?? [];
      expect(panels.length).toBeGreaterThan(0);
      for (const tag of panels) expect([name, tag, /icon="[a-z-]+-outline"/.test(tag)]).toEqual([name, tag, true]);
    }
  });

  test('the empty states and the calendar note use pictures: the sprout, the notebook, the calendar and a small vector pencil', () => {
    expect(read('src/components/mood-journey-screen.tsx')).toMatch(/<ReflectIcon kind="mood"/);
    expect(read('src/components/mood-journey-screen.tsx')).toMatch(/crop=\{SPROUT_CROP\}/);
    expect(read('src/components/mood-journey-screen.tsx')).toContain('testID="calendar-note-icon"');
    expect(read('src/components/year-review-screen.tsx')).toMatch(/<ReflectIcon kind="review"/);
    expect(read('src/components/year-review-screen.tsx')).toMatch(/crop=\{SPROUT_CROP\}/);
  });
});

describe('the decor artwork: four small pictures instead of the whole sheet', () => {
  const decor = JSON.parse(read('assets/images/stats/decor/pieces.json')) as {
    sheetSha256: string; sheetWidth: number; sheetHeight: number;
    pieces: Record<string, { key: string; left: number; top: number; width: number; height: number; rgbaSha256: string; webpBytes: number }>;
  };
  const { DECOR_ART } = require('@/utils/stats-decor-art.generated') as typeof import('@/utils/stats-decor-art.generated');

  test('the original decor sheet is kept unchanged as the regeneration source, and the screen no longer loads it', () => {
    const sheet = fs.readFileSync(path.join(ROOT, 'assets/images/stats/decor_asset.png'));
    expect(sha(sheet)).toBe(decor.sheetSha256);
    expect(read('src/components/stats-screen.tsx')).not.toMatch(/require\([^)]*decor_asset/);
    expect(read('src/components/stats-screen.tsx')).not.toMatch(/DECOR_SOURCE|PINK_PAW_CROP/);
    expect(easignore()).toMatch(/^\/assets\/images\/stats\/decor_asset\.png$/m);
  });

  test('each of the four pictures is an exact copy of its pixels on the sheet (same colours and transparency), and the table points at it', () => {
    const { PNG } = require('pngjs');
    const png = PNG.sync.read(fs.readFileSync(path.join(ROOT, 'assets/images/stats/decor_asset.png')));
    expect([png.width, png.height]).toEqual([decor.sheetWidth, decor.sheetHeight]);
    expect(Object.values(decor.pieces).map((x) => x.key).sort()).toEqual(['pinkHeart', 'pinkPaw', 'purplePaw', 'yellowStar']);
    for (const [name, box] of Object.entries(decor.pieces)) {
      const rgba = (globalThis as any).Buffer.alloc(box.width * box.height * 4);
      for (let y = 0; y < box.height; y += 1) {
        const from = ((box.top + y) * png.width + box.left) * 4;
        png.data.copy(rgba, y * box.width * 4, from, from + box.width * 4);
      }
      expect([name, sha(rgba)]).toEqual([name, box.rgbaSha256]);
      const file = fs.readFileSync(path.join(ROOT, `assets/images/stats/decor/${name}.webp`));
      expect([name, webpSize(file)]).toEqual([name, { width: box.width, height: box.height }]);
      expect(file.length).toBe(box.webpBytes);
      const art = (DECOR_ART as Record<string, { width: number; height: number }>)[box.key];
      expect([name, art.width, art.height]).toEqual([name, box.width, box.height]);
      expect(read('src/utils/stats-decor-art.generated.ts')).toContain(`require('@/assets/images/stats/decor/${name}.webp')`);
    }
  });

  test('the four pictures weigh about 80 KB together instead of the 1 MB sheet', () => {
    const total = Object.keys(decor.pieces).reduce((n, name) => n + fs.statSync(path.join(ROOT, `assets/images/stats/decor/${name}.webp`)).size, 0);
    const sheet = fs.statSync(path.join(ROOT, 'assets/images/stats/decor_asset.png')).size;
    expect(total).toBeLessThan(100 * 1024);
    expect(total).toBeLessThan(sheet / 10);
  });

  test('the screen draws the four decorations at the same sizes and places as before', () => {
    const code = read('src/components/stats-screen.tsx');
    for (const line of [
      "{ art: 'pinkPaw', top: '30%', left: '2%', size: 26 }",
      "{ art: 'yellowStar', top: '48%', right: '2%', size: 30 }",
      "{ art: 'pinkHeart', top: '66%', left: '2%', size: 28 }",
      "{ art: 'purplePaw', top: '88%', right: '3%', size: 28 }",
    ]) expect(code).toContain(line);
  });
});

describe('the Stats walkthrough wording (written in Phase 13b, used by the tour since Phase 13f-4)', () => {
  const KEYS = ['tutLifetimeTitle', 'tutLifetimeText', 'tutCategoryTitle', 'tutCategoryText', 'tutReflectTitle', 'tutReflectText'] as const;

  test('English and Spanish exist, are short, and carry no emoji', () => {
    for (const key of KEYS) {
      for (const [lang, strings] of [['en', en], ['es', es]] as const) {
        const text = strings[key] as string;
        expect([key, lang, typeof text]).toEqual([key, lang, 'string']);
        expect([key, lang, text.length > 0 && text.length <= (key.endsWith('Title') ? 40 : 160)]).toEqual([key, lang, true]);
        expect([key, lang, EMOJI.test(text)]).toEqual([key, lang, false]);
      }
    }
    expect(es.tutLifetimeText).not.toBe(en.tutLifetimeText);
  });

  test('the titles match the screens they explain, and the wording names what is really there', () => {
    expect(en.tutLifetimeTitle).toBe(en.statsLifetime);
    expect(en.tutCategoryTitle).toBe(en.statsByCategory);
    expect(en.tutReflectTitle).toBe(en.statsReflect);
    expect(es.tutLifetimeTitle).toBe(es.statsLifetime);
    expect(es.tutCategoryTitle).toBe(es.statsByCategory);
    expect(es.tutReflectTitle).toBe(es.statsReflect);
    expect(en.tutLifetimeText).toMatch(/tasks/i);
    expect(en.tutLifetimeText).toMatch(/Paw Tokens/);
    expect(en.tutLifetimeText).toMatch(/streak/i);
    for (const category of ['Study', 'Exercise', 'Clean', 'Health', 'Personal']) expect(en.tutCategoryText).toContain(category);
    for (const category of ['Estudio', 'Ejercicio', 'Limpieza', 'Salud', 'Personal']) expect(es.tutCategoryText).toContain(category);
    // (since 13f-5 the Reflect step no longer repeats the two page names: the next two steps are the ones that name My Mood Journey and My Year in Review)
    for (const [lang, strings] of [['en', en], ['es', es]] as const) {
      expect([lang, strings.tutReflectText.includes(strings.statsMoodJourney)]).toEqual([lang, false]);
      expect([lang, strings.tutReflectText.includes(strings.statsYearReview)]).toEqual([lang, false]);
      expect([lang, strings.tutMoodTitle === strings.statsMoodJourney, strings.tutYearTitle === strings.statsYearReview]).toEqual([lang, true, true]);
    }
  });

  test('the wording is neutral about the pet like the rest of the tutorial, and the tour (Phase 13f-4) now uses exactly these texts', () => {
    for (const key of KEYS) expect(/\b(her|hers|she|kitty|kitten)\b/i.test(en[key] as string)).toBe(false);
    const steps = read('src/utils/tutorial-steps.ts');
    for (const key of KEYS) expect(steps).toContain(`'${key}'`);
  });
});
