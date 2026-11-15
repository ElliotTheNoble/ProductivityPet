// Dynamic Expo config. Expo reads app.json first and passes it in as `config`, so EVERYTHING in app.json (slug, project id, updates,
// runtime version, plugins, permissions, icons, the production settings) is used exactly as written; this file only changes things for two
// variants, each chosen by APP_VARIANT, which only the matching EAS profile in eas.json sets:
//
//   APP_VARIANT=development  (the EAS "development" profile)
//     name             "ProductivityPet Dev"
//     android.package  "com.elliotthenoble.productivitypet.dev"
//
//   APP_VARIANT=demo         (the EAS "demo" and "demo-ios" profiles: the Professor Demo, see docs/PROFESSOR-DEMO.md)
//     name             "ProductivityPet Demo"
//     android.package  "com.elliotthenoble.productivitypet.demo"
//     ios.bundleIdentifier "com.elliotthenoble.productivitypet.demo"
//     scheme           "productivitypet-demo"
//     android.allowBackup false   (a restore can never bring back half of the demo's data without its PIN secrets)
//     updates.enabled  false      (the demo is a frozen snapshot: it never downloads an update meant for another build)
//     web.output       "single"  (the playable web demo is a client-only app: a single-page export has no pre-rendered HTML, so nothing can disagree
//                                 with what the browser draws first. The static export pre-rendered the web-tab gate in Node, where there is no browser,
//                                 and baked "This browser can't keep to one tab" into every page: React error #418 and a wrong message before the script loaded.)
//     plugins          expo-local-authentication with the Face ID text (iPhone), which Family Mode's device check needs
//
//   APP_VARIANT=demo-web     (the playable web demo on GitHub Pages: `npm run build:web-demo`, see docs/PROFESSOR-DEMO.md)
//     everything the "demo" variant sets, PLUS experiments.baseUrl "/ProductivityPet-web" (GitHub Pages serves a project site under /<repository>/, so every
//     asset link and the router need that prefix). It is a variant of its own so that the "demo" variant, and with it the Android demo profile in eas.json,
//     stays exactly as it was: nothing about a sub-path ever reaches an Android build.
//
// Each variant is therefore a SEPARATE app on the phone, with its own empty storage, next to the real ProductivityPet; it can never replace or
// read the real app's data. Without APP_VARIANT (preview, production, `expo start`, tests) the config is returned untouched: byte for byte what
// it was before these variants existed. The slug and the EAS project id stay the same, so every build belongs to the same Expo project.
const DEVELOPMENT_NAME = 'ProductivityPet Dev';
const DEVELOPMENT_ANDROID_PACKAGE = 'com.elliotthenoble.productivitypet.dev';

const DEMO_NAME = 'ProductivityPet Demo';
const DEMO_ANDROID_PACKAGE = 'com.elliotthenoble.productivitypet.demo';
const DEMO_IOS_BUNDLE_ID = 'com.elliotthenoble.productivitypet.demo';
const DEMO_SCHEME = 'productivitypet-demo';
// Shown by iPhone when the device's own Face ID check is used (Family Mode: after five wrong Parent PINs, and to reach the PIN setup in a
// household that already has children). The app never sees a face: the system only says yes or no.
const FACE_ID_TEXT = 'ProductivityPet uses Face ID only to confirm that you can unlock this device before the Parent PIN is set up or after too many wrong PIN tries. It never sees or stores your face.';

// The address the playable web demo is published at (https://elliotthenoble.github.io/ProductivityPet-web/): GitHub Pages serves a project site under its repository name.
const WEB_DEMO_BASE_URL = '/ProductivityPet-web';

module.exports = ({ config }) => {
  if (process.env.APP_VARIANT === 'development') {
    return {
      ...config,
      name: DEVELOPMENT_NAME,
      android: { ...config.android, package: DEVELOPMENT_ANDROID_PACKAGE },
    };
  }
  if (process.env.APP_VARIANT === 'demo' || process.env.APP_VARIANT === 'demo-web') {
    const webDemo = process.env.APP_VARIANT === 'demo-web';
    return {
      ...config,
      name: DEMO_NAME,
      scheme: DEMO_SCHEME,
      android: { ...config.android, package: DEMO_ANDROID_PACKAGE, allowBackup: false },
      ios: { ...config.ios, bundleIdentifier: DEMO_IOS_BUNDLE_ID },
      updates: { ...config.updates, enabled: false },
      web: { ...config.web, output: 'single' },
      plugins: [...(config.plugins ?? []), ['expo-local-authentication', { faceIDPermission: FACE_ID_TEXT }]],
      // Only the playable web demo gets the sub-path; "demo" (the Android and iPhone demo) has no `experiments.baseUrl` at all.
      ...(webDemo ? { experiments: { ...config.experiments, baseUrl: WEB_DEMO_BASE_URL } } : {}),
    };
  }
  return config;
};
