#!/usr/bin/env node
// Builds the playable ProductivityPet web demo into a folder that GitHub Pages can serve at https://elliotthenoble.github.io/ProductivityPet-web/.
//
//   npm run build:web-demo -- <output folder>
//
// What it does (and nothing else: it never commits, pushes or publishes anything, and never touches the app's own dist/ folder):
//   1. runs `expo export --platform web` with APP_VARIANT=demo-web (the sub-path /ProductivityPet-web, a single-page app) and the two Family Mode values
//      the demo needs, into <output folder> (which must be a NEW or EMPTY folder: an existing one with other files in it is refused);
//   2. adds the noindex tag, 404.html and .nojekyll (see scripts/web-demo-lib.js);
//   3. verifies the result: links carry the sub-path, every image and font file the bundle loads is in the folder, and the icon fonts are there.
// Exit code 0 only when the folder is ready. See docs/PROFESSOR-DEMO.md ("Publishing the playable web demo").
const { spawnSync } = require('child_process');
const fs = require('fs');
const path = require('path');

const { BASE, prepareForPages, verifyForPages } = require('./web-demo-lib');

const outArg = process.argv[2];
if (!outArg) {
  console.error('usage: npm run build:web-demo -- <output folder>   (a new or empty folder, outside the project)');
  process.exit(2);
}
const root = path.resolve(__dirname, '..');
const out = path.resolve(outArg);
if (out === root || out.startsWith(root + path.sep)) {
  console.error(`refusing to export inside the project (${out}): the folder is meant to be published separately`);
  process.exit(2);
}
if (fs.existsSync(out) && fs.readdirSync(out).length > 0) {
  console.error(`refusing to export into ${out}: it is not empty (choose a new folder, so nothing already there is overwritten)`);
  process.exit(2);
}

const cli = path.join(root, 'node_modules', 'expo', 'bin', 'cli');
console.log(`exporting the web demo (APP_VARIANT=demo-web, base ${BASE}) into ${out} ...`);
const result = spawnSync(process.execPath, [cli, 'export', '--platform', 'web', '--output-dir', out], {
  cwd: root,
  stdio: 'inherit',
  env: { ...process.env, APP_VARIANT: 'demo-web', EXPO_PUBLIC_FAMILY_MODE: '1', EXPO_PUBLIC_FAMILY_DEMO: '1', CI: '1', EXPO_NO_TELEMETRY: '1' },
});
if (result.status !== 0) {
  console.error('the export failed; nothing was prepared');
  process.exit(result.status ?? 1);
}

prepareForPages(out);
const report = verifyForPages(out);
const mb = (report.stats.bytes / 1048576).toFixed(1);
console.log(`\nprepared ${out}`);
console.log(`  ${report.stats.files} files, ${mb} MB, ${report.stats.assetLinks} asset links checked, ${report.stats.iconFonts} icon fonts`);
if (!report.ok) {
  console.error('\nNOT READY:');
  for (const problem of report.problems) console.error(`  - ${problem}`);
  process.exit(1);
}
console.log('  ready for GitHub Pages: sub-path links, noindex, 404.html, .nojekyll, assets and icon fonts all checked');
