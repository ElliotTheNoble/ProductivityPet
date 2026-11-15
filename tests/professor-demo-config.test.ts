// The Professor Demo build: Family Mode on in exactly that configuration, its own app identity and storage, and every existing configuration
// (development, preview, production, the plain config) exactly as it was. See docs/PROFESSOR-DEMO.md.
const fs = require('fs');
const path = require('path');

const root = (rel: string) => path.resolve(rel);
const eas = JSON.parse(fs.readFileSync(root('eas.json'), 'utf8'));
const appJson = JSON.parse(fs.readFileSync(root('app.json'), 'utf8')).expo;
const configFor = (variant?: string) => {
  const previous = process.env.APP_VARIANT;
  if (variant === undefined) delete process.env.APP_VARIANT;
  else process.env.APP_VARIANT = variant;
  jest.resetModules();
  try {
    return require(root('app.config.js'))({ config: JSON.parse(JSON.stringify(appJson)) });
  } finally {
    if (previous === undefined) delete process.env.APP_VARIANT;
    else process.env.APP_VARIANT = previous;
  }
};

// Evaluates src/utils/dev-flags.ts as a release or development build with the given EXPO_PUBLIC_* values.
function familyMode({ dev, mode, demo }: { dev: boolean; mode?: string; demo?: string }): boolean {
  const g = globalThis as unknown as { __DEV__: boolean };
  const previous = { dev: g.__DEV__, mode: process.env.EXPO_PUBLIC_FAMILY_MODE, demo: process.env.EXPO_PUBLIC_FAMILY_DEMO };
  g.__DEV__ = dev;
  if (mode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
  else process.env.EXPO_PUBLIC_FAMILY_MODE = mode;
  if (demo === undefined) delete process.env.EXPO_PUBLIC_FAMILY_DEMO;
  else process.env.EXPO_PUBLIC_FAMILY_DEMO = demo;
  try {
    let value = false;
    jest.isolateModules(() => {
      value = require('@/utils/dev-flags').FAMILY_MODE_ENABLED;
    });
    return value;
  } finally {
    g.__DEV__ = previous.dev;
    if (previous.mode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
    else process.env.EXPO_PUBLIC_FAMILY_MODE = previous.mode;
    if (previous.demo === undefined) delete process.env.EXPO_PUBLIC_FAMILY_DEMO;
    else process.env.EXPO_PUBLIC_FAMILY_DEMO = previous.demo;
  }
}

describe('Family Mode is on only where it is meant to be', () => {
  test('a release build (production, preview, any store build): off, with either value alone, with neither, and with the demo value alone', () => {
    expect(familyMode({ dev: false })).toBe(false);
    expect(familyMode({ dev: false, mode: '1' })).toBe(false); // the old gate: a release build can never turn it on with one value
    expect(familyMode({ dev: false, demo: '1' })).toBe(false);
    expect(familyMode({ dev: false, mode: '0', demo: '1' })).toBe(false);
    expect(familyMode({ dev: false, mode: '1', demo: '0' })).toBe(false);
    expect(familyMode({ dev: false, mode: 'true', demo: 'true' })).toBe(false); // exactly "1"
  });

  test('the demo build (a release build with BOTH values): on', () => {
    expect(familyMode({ dev: false, mode: '1', demo: '1' })).toBe(true);
  });

  test('a development build behaves exactly as before: on with EXPO_PUBLIC_FAMILY_MODE=1, off without it, the demo value changes nothing', () => {
    expect(familyMode({ dev: true, mode: '1' })).toBe(true);
    expect(familyMode({ dev: true })).toBe(false);
    expect(familyMode({ dev: true, demo: '1' })).toBe(false);
    expect(familyMode({ dev: true, mode: '1', demo: '1' })).toBe(true);
  });

  test('gameplay cheats stay off wherever Family Mode is on (the demo included) and the developer-only tools stay development-only', () => {
    const g = globalThis as unknown as { __DEV__: boolean };
    const before = { dev: g.__DEV__, mode: process.env.EXPO_PUBLIC_FAMILY_MODE, demo: process.env.EXPO_PUBLIC_FAMILY_DEMO };
    g.__DEV__ = false;
    process.env.EXPO_PUBLIC_FAMILY_MODE = '1';
    process.env.EXPO_PUBLIC_FAMILY_DEMO = '1';
    try {
      jest.isolateModules(() => {
        const flags = require('@/utils/dev-flags');
        expect(flags.FAMILY_MODE_ENABLED).toBe(true);
        expect(flags.GAMEPLAY_CHEATS_ALLOWED).toBe(false);
        expect(flags.DEV_ENABLE_TEST_PAW_TOKEN_GRANT).toBe(false);
      });
      // the development traces print only with __DEV__ (never in the demo, which is a release build)
      jest.isolateModules(() => {
        expect(require('@/utils/pin-trace').pinTraceEnabled()).toBe(false);
      });
    } finally {
      g.__DEV__ = before.dev;
      if (before.mode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
      else process.env.EXPO_PUBLIC_FAMILY_MODE = before.mode;
      if (before.demo === undefined) delete process.env.EXPO_PUBLIC_FAMILY_DEMO;
      else process.env.EXPO_PUBLIC_FAMILY_DEMO = before.demo;
    }
  });

  test('the browser Parent PIN flag (WEB_DEMO_PIN) needs Family Mode AND the demo value: every other build has it off, and the development preview keeps its own in-memory PIN', () => {
    const webDemo = (o: { dev: boolean; mode?: string; demo?: string }) => {
      const g = globalThis as unknown as { __DEV__: boolean };
      const before = { dev: g.__DEV__, mode: process.env.EXPO_PUBLIC_FAMILY_MODE, demo: process.env.EXPO_PUBLIC_FAMILY_DEMO };
      g.__DEV__ = o.dev;
      if (o.mode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
      else process.env.EXPO_PUBLIC_FAMILY_MODE = o.mode;
      if (o.demo === undefined) delete process.env.EXPO_PUBLIC_FAMILY_DEMO;
      else process.env.EXPO_PUBLIC_FAMILY_DEMO = o.demo;
      try {
        let value = false;
        jest.isolateModules(() => {
          value = require('@/utils/dev-flags').WEB_DEMO_PIN;
        });
        return value;
      } finally {
        g.__DEV__ = before.dev;
        if (before.mode === undefined) delete process.env.EXPO_PUBLIC_FAMILY_MODE;
        else process.env.EXPO_PUBLIC_FAMILY_MODE = before.mode;
        if (before.demo === undefined) delete process.env.EXPO_PUBLIC_FAMILY_DEMO;
        else process.env.EXPO_PUBLIC_FAMILY_DEMO = before.demo;
      }
    };
    expect(webDemo({ dev: false, mode: '1', demo: '1' })).toBe(true);
    expect(webDemo({ dev: false })).toBe(false);
    expect(webDemo({ dev: false, mode: '1' })).toBe(false);
    expect(webDemo({ dev: false, demo: '1' })).toBe(false);
    expect(webDemo({ dev: true, mode: '1' })).toBe(false);
    expect(webDemo({ dev: true })).toBe(false);
    expect(webDemo({ dev: true, demo: '1' })).toBe(false);
    // On the web Family Mode and a Parent PIN always come together: Family Mode in a release build can only be the demo, which has the browser PIN.
    for (const dev of [false, true]) for (const mode of [undefined, '1']) for (const demo of [undefined, '1']) {
      if (!dev && familyMode({ dev, mode, demo })) expect(webDemo({ dev, mode, demo })).toBe(true);
    }
  });

  test('the web PIN preview (in-memory, no secure storage) stays development-only (source check)', () => {
    const source = fs.readFileSync(root('src/utils/parent-pin.ts'), 'utf8');
    expect(source).toMatch(/options\.devPreview \?\? \(FAMILY_MODE_ENABLED && __DEV__\)/);
  });
});

describe('eas.json: the demo profiles exist, every other profile is exactly as it was', () => {
  test('development, preview and production are unchanged', () => {
    expect(eas.cli).toEqual({ version: '>= 24.0.0', appVersionSource: 'remote' });
    expect(eas.build.development).toEqual({ developmentClient: true, distribution: 'internal', env: { APP_VARIANT: 'development' } });
    expect(eas.build.preview).toEqual({ distribution: 'internal' });
    expect(eas.build.production).toEqual({ autoIncrement: true });
    expect(eas.submit.production).toEqual({});
    expect(Object.keys(eas.build).sort()).toEqual(['demo', 'demo-ios', 'development', 'preview', 'production']);
  });

  test('only the demo profiles carry Family Mode values; production, preview and development never do', () => {
    for (const name of ['development', 'preview', 'production']) {
      const text = JSON.stringify(eas.build[name]);
      expect([name, text.includes('EXPO_PUBLIC_FAMILY')]).toEqual([name, false]);
    }
    expect(eas.build.demo.env).toEqual({ APP_VARIANT: 'demo', EXPO_PUBLIC_FAMILY_MODE: '1', EXPO_PUBLIC_FAMILY_DEMO: '1' });
    expect(eas.build['demo-ios'].extends).toBe('demo'); // the same values, inherited
    // no build ever gets Family Mode through a top-level env either
    expect(eas.env).toBeUndefined();
  });

  test('the demo profile builds an installable Android APK for internal sharing; the iPhone profile is a store (TestFlight) build with its own submit entry', () => {
    expect(eas.build.demo.distribution).toBe('internal');
    expect(eas.build.demo.android.buildType).toBe('apk');
    expect(eas.build['demo-ios'].distribution).toBe('store');
    expect(eas.submit['demo-ios']).toEqual({});
  });
});

describe('app.config.js: the demo is its own app, everything else is untouched', () => {
  test('no variant, "production" and "preview": the configuration is exactly app.json, byte for byte', () => {
    for (const variant of [undefined, 'production', 'preview', '']) expect(configFor(variant)).toEqual(appJson);
  });

  test('the development variant is unchanged: "ProductivityPet Dev" with its own package', () => {
    const dev = configFor('development');
    expect(dev).toEqual({ ...appJson, name: 'ProductivityPet Dev', android: { ...appJson.android, package: 'com.elliotthenoble.productivitypet.dev' } });
  });

  test('the demo variant: its own name, Android package, iOS bundle id and URL scheme, so its storage is separate from every other install', () => {
    const demo = configFor('demo');
    const dev = configFor('development');
    expect(demo.name).toBe('ProductivityPet Demo');
    expect(demo.android.package).toBe('com.elliotthenoble.productivitypet.demo');
    expect(demo.ios.bundleIdentifier).toBe('com.elliotthenoble.productivitypet.demo');
    expect(demo.scheme).toBe('productivitypet-demo');
    const ids = [appJson.android.package, dev.android.package, demo.android.package];
    expect(new Set(ids).size).toBe(3); // production, dev and demo never share an app id
    expect(demo.android.package).not.toBe(appJson.android.package);
    expect(demo.scheme).not.toBe(appJson.scheme);
    // the same Expo project and slug: the build belongs to the same project
    expect(demo.slug).toBe(appJson.slug);
    expect(demo.extra.eas.projectId).toBe(appJson.extra.eas.projectId);
  });

  test('the demo variant: backups off, updates off, and the Face ID text for iPhone', () => {
    const demo = configFor('demo');
    expect(demo.android.allowBackup).toBe(false);
    expect(demo.updates.enabled).toBe(false);
    const plugin = demo.plugins.find((p: unknown) => Array.isArray(p) && p[0] === 'expo-local-authentication');
    expect(plugin).toBeDefined();
    expect(String(plugin[1].faceIDPermission)).toMatch(/Face ID/);
    expect(String(plugin[1].faceIDPermission)).toMatch(/never sees or stores your face/);
    // every plugin the other builds have is still there, in the same order
    expect(demo.plugins.slice(0, appJson.plugins.length)).toEqual(appJson.plugins);
    // none of this leaks into the other configurations
    expect(JSON.stringify(configFor('production'))).not.toContain('expo-local-authentication');
    expect(JSON.stringify(configFor('development'))).not.toContain('allowBackup');
    expect(configFor('production').updates).toEqual(appJson.updates);
  });

  test('the demo variant exports the web app as a single-page app (no pre-rendered HTML: React error #418), and no other configuration changes its web output', () => {
    expect(configFor('demo').web.output).toBe('single');
    expect(configFor('demo').web).toEqual({ ...appJson.web, output: 'single' });
    expect(appJson.web.output).toBe('static'); // the base configuration is untouched
    for (const variant of [undefined, 'production', 'preview', '']) expect(configFor(variant).web).toEqual(appJson.web);
    expect(configFor('development').web).toEqual(appJson.web);
  });

  test('the base app.json has no iOS bundle id, no Face ID text and no Family Mode values (the demo adds them only for itself)', () => {
    expect(appJson.ios.bundleIdentifier).toBeUndefined();
    expect(JSON.stringify(appJson)).not.toContain('FAMILY');
    expect(JSON.stringify(appJson)).not.toContain('faceIDPermission');
  });
});

describe('the documentation records what the demo is and is not', () => {
  const docs = fs.readFileSync(root('docs/PROFESSOR-DEMO.md'), 'utf8');

  test('it names the profiles, the identifiers and how Family Mode is switched on', () => {
    for (const text of ['demo-ios', 'com.elliotthenoble.productivitypet.demo', 'EXPO_PUBLIC_FAMILY_DEMO', 'FAMILY_MODE_ENABLED', 'allowBackup', 'Face ID']) expect(docs).toContain(text);
  });

  test('the known limitations are written down: BUG-072, the unchecked real-device steps, the Parent PIN, privacy', () => {
    expect(docs).toContain('BUG-072');
    expect(docs).toMatch(/no phone reminder/i);
    expect(docs).toMatch(/iPhone has never run this app/);
    expect(docs).toMatch(/FEATURE-088 \/ FEATURE-089/);
    expect(docs).toMatch(/Parent PIN cannot be reset/);
    expect(docs).toMatch(/PRIVACY\.md/);
    expect(docs).toMatch(/Not for the public/);
  });
});
