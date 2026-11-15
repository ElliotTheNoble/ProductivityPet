// The playable web demo on GitHub Pages (https://elliotthenoble.github.io/ProductivityPet-web/): the sub-path configuration, and the checks behind
// `npm run build:web-demo` (scripts/web-demo-lib.js) run on small stand-in exports. See docs/PROFESSOR-DEMO.md.
const fs = require('fs');
const os = require('os');
const path = require('path');

const lib = require('../scripts/web-demo-lib.js');
const BASE = '/ProductivityPet-web';

const appJson = JSON.parse(fs.readFileSync(path.resolve('app.json'), 'utf8')).expo;
const configFor = (variant?: string) => {
  const previous = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  jest.resetModules();
  try {
    return require(path.resolve('app.config.js'))({ config: JSON.parse(JSON.stringify(appJson)) });
  } finally {
    if (previous === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = previous;
  }
};

describe('the sub-path belongs to the playable web demo ONLY', () => {
  test('demo-web has experiments.baseUrl "/ProductivityPet-web" and is otherwise exactly the demo configuration', () => {
    const demo = configFor('demo');
    const web = configFor('demo-web');
    expect(web.experiments.baseUrl).toBe(BASE);
    expect(web.experiments).toEqual({ ...appJson.experiments, baseUrl: BASE });
    const { experiments: _a, ...demoRest } = demo;
    const { experiments: _b, ...webRest } = web;
    expect(webRest).toEqual(demoRest); // same name, scheme, packages, plugins, updates, web output: nothing else differs
  });

  test('the Android / iPhone demo ("demo", the variant eas.json uses), development, production and plain configurations have NO base url', () => {
    expect(configFor('demo').experiments).toEqual(appJson.experiments);
    expect(configFor('demo').experiments.baseUrl).toBeUndefined();
    expect(configFor('development').experiments.baseUrl).toBeUndefined();
    for (const variant of [undefined, 'production', 'preview', '']) expect(configFor(variant)).toEqual(appJson);
    expect(appJson.experiments.baseUrl).toBeUndefined();
    const eas = JSON.parse(fs.readFileSync(path.resolve('eas.json'), 'utf8'));
    expect(eas.build.demo.env.APP_VARIANT).toBe('demo'); // the EAS profiles never select demo-web
    for (const profile of Object.values(eas.build) as { env?: { APP_VARIANT?: string } }[]) expect(profile.env?.APP_VARIANT).not.toBe('demo-web');
  });

  test('the web demo is a single-page app (no pre-rendered HTML)', () => {
    expect(configFor('demo-web').web.output).toBe('single');
  });

  test('`npm run build:web-demo` exists, builds with the demo-web variant and the two Family Mode values, and refuses to write inside the project or into a folder that has files', () => {
    const pkg = JSON.parse(fs.readFileSync(path.resolve('package.json'), 'utf8'));
    expect(pkg.scripts['build:web-demo']).toBe('node scripts/build-web-demo.js');
    const script = fs.readFileSync(path.resolve('scripts/build-web-demo.js'), 'utf8') as string;
    expect(script).toContain("APP_VARIANT: 'demo-web'");
    expect(script).toContain("EXPO_PUBLIC_FAMILY_MODE: '1'");
    expect(script).toContain("EXPO_PUBLIC_FAMILY_DEMO: '1'");
    expect(script).toMatch(/refusing to export inside the project/);
    expect(script).toMatch(/is not empty/);
    expect(script).not.toMatch(/\bgit\b.*\b(push|commit|add)\b/); // it never touches version control
  });
});

describe('the page: noindex, 404.html and .nojekyll', () => {
  const page = '<!DOCTYPE html>\n<html>\n  <head>\n    <meta charset="utf-8" />\n    <title>ProductivityPet Demo</title>\n  </head>\n  <body><div id="root"></div></body>\n</html>';

  test('noindex is added once, before </head>', () => {
    const once = lib.addNoindex(page);
    expect(once).toContain('<meta name="robots" content="noindex, nofollow" />');
    expect(once.indexOf('noindex')).toBeLessThan(once.indexOf('</head>'));
    expect(lib.addNoindex(once)).toBe(once); // running it twice changes nothing
    expect(() => lib.addNoindex('<html></html>')).toThrow(/no <\/head>/);
  });

  test('links inside the site must start with the sub-path; absolute URLs, data: URLs and anchors are not ours', () => {
    const html = `<link href="${BASE}/a.css"><script src="${BASE}/_expo/x.js"></script><a href="https://example.com/x"></a><a href="#top"></a><img src="data:image/png;base64,AAAA">`;
    expect(lib.badBasePaths(html)).toEqual([]);
    expect(lib.badBasePaths('<script src="/_expo/static/js/web/entry.js"></script><link href="favicon.ico">')).toEqual(['/_expo/static/js/web/entry.js', 'favicon.ico']);
  });

  test('asset files are found from the bundle ({uri:"<sub-path>/assets/..."}), without query strings', () => {
    const js = `m.exports={uri:"${BASE}/assets/assets/images/cat.abc123.png"};x={uri:"${BASE}/assets/node_modules/@expo/vector-icons/Fonts/Ionicons.f1.ttf?x=1"};y={uri:"/assets/old.png"};z={uri:"https://example.com/a.png"}`;
    expect(lib.assetUris(js).sort()).toEqual([`${BASE}/assets/assets/images/cat.abc123.png`, `${BASE}/assets/node_modules/@expo/vector-icons/Fonts/Ionicons.f1.ttf`, '/assets/old.png'].sort());
  });
});

describe('verifying a prepared folder (on stand-in exports)', () => {
  const FONT_DIR = 'assets/node_modules/@expo/vector-icons/build/vendor/react-native-vector-icons/Fonts';

  function standIn(options: { skip?: string[]; bundle?: string; index?: string } = {}) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-pages-'));
    const write = (rel: string, content = 'x') => {
      if (options.skip?.includes(rel)) return;
      fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true });
      fs.writeFileSync(path.join(dir, rel), content);
    };
    write('index.html', options.index ?? `<!DOCTYPE html><html><head><meta charset="utf-8" /></head><body><script src="${BASE}/_expo/static/js/web/entry-1.js" defer></script></body></html>`);
    write('_expo/static/js/web/entry-1.js', options.bundle ?? `m.exports={uri:"${BASE}/assets/assets/images/cat.1.png"};n.exports={uri:"${BASE}/${FONT_DIR}/Ionicons.1.ttf"}`);
    write('assets/assets/images/cat.1.png');
    write(`${FONT_DIR}/Ionicons.1.ttf`);
    write(`${FONT_DIR}/MaterialCommunityIcons.1.ttf`);
    write('favicon.ico');
    lib.prepareForPages(dir);
    return dir;
  }

  test('a good folder is ready: noindex, 404.html identical to index.html, .nojekyll, every asset file and both icon fonts present', () => {
    const dir = standIn();
    expect(fs.existsSync(path.join(dir, '.nojekyll'))).toBe(true);
    expect(fs.readFileSync(path.join(dir, '404.html'), 'utf8')).toBe(fs.readFileSync(path.join(dir, 'index.html'), 'utf8'));
    const report = lib.verifyForPages(dir);
    expect(report.problems).toEqual([]);
    expect(report.ok).toBe(true);
    expect(report.stats.assetLinks).toBe(2);
    expect(report.stats.iconFonts).toBe(2);
  });

  test('an asset file the bundle loads but the folder lacks (for example the icon-font folder named node_modules, skipped by a tool) is reported', () => {
    const report = lib.verifyForPages(standIn({ skip: [`${FONT_DIR}/Ionicons.1.ttf`] }));
    expect(report.ok).toBe(false);
    expect(report.problems.join(' ')).toMatch(/asset file\(s\) the bundle loads are missing/);
    expect(report.problems.join(' ')).toMatch(/Ionicons font is missing/);
  });

  test('a missing MaterialCommunityIcons font is reported', () => {
    const report = lib.verifyForPages(standIn({ skip: [`${FONT_DIR}/MaterialCommunityIcons.1.ttf`] }));
    expect(report.problems.join(' ')).toMatch(/MaterialCommunityIcons font is missing/);
  });

  test('a build without the sub-path (links or assets at the site root) is reported', () => {
    const noBase = standIn({ index: '<!DOCTYPE html><html><head></head><body><script src="/_expo/static/js/web/entry-1.js" defer></script></body></html>' });
    expect(lib.verifyForPages(noBase).problems.join(' ')).toMatch(/links outside \/ProductivityPet-web\//);
    const rootAssets = standIn({ bundle: 'm.exports={uri:"/assets/assets/images/cat.1.png"}' });
    expect(lib.verifyForPages(rootAssets).problems.join(' ')).toMatch(/outside \/ProductivityPet-web\//);
  });

  test('a missing .nojekyll, a missing 404.html, a different 404.html and a stray .gitignore are each reported', () => {
    const a = standIn();
    fs.rmSync(path.join(a, '.nojekyll'));
    expect(lib.verifyForPages(a).problems.join(' ')).toMatch(/\.nojekyll is missing/);
    const b = standIn();
    fs.rmSync(path.join(b, '404.html'));
    expect(lib.verifyForPages(b).problems.join(' ')).toMatch(/404\.html is missing/);
    const c = standIn();
    fs.writeFileSync(path.join(c, '404.html'), 'something else');
    expect(lib.verifyForPages(c).problems.join(' ')).toMatch(/404\.html is not the same page/);
    const d = standIn();
    fs.writeFileSync(path.join(d, '.gitignore'), 'node_modules\n');
    expect(lib.verifyForPages(d).problems.join(' ')).toMatch(/\.gitignore is present/);
  });

  test('a bundle that names no assets at all is a failure, not a pass (the check must never be hollow)', () => {
    const report = lib.verifyForPages(standIn({ bundle: 'console.log(1)' }));
    expect(report.ok).toBe(false);
    expect(report.problems.join(' ')).toMatch(/names no asset files at all/);
  });

  test('a missing index.html is reported without throwing', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pp-pages-empty-'));
    expect(lib.verifyForPages(dir)).toMatchObject({ ok: false, problems: ['index.html is missing'] });
  });
});
