// The pure helpers behind `npm run build:web-demo` (scripts/build-web-demo.js): turning an Expo web export into a folder that GitHub Pages can serve under
// /ProductivityPet-web/, and checking that folder. Kept free of any process or network work so tests can run them on small fixtures
// (tests/web-demo-publish.test.ts).
const fs = require('fs');
const path = require('path');

const BASE = '/ProductivityPet-web';
const NOINDEX = '<meta name="robots" content="noindex, nofollow" />';

// Keeps the page out of search engines (a project site cannot have its own robots.txt). Safe to run twice.
function addNoindex(html) {
  if (/<meta[^>]+name=["']robots["']/i.test(html)) return html;
  if (!/<\/head>/i.test(html)) throw new Error('index.html has no </head> to add the noindex tag to');
  return html.replace(/<\/head>/i, `  ${NOINDEX}\n  </head>`);
}

// Every src= / href= in the page that points inside the site must start with the sub-path. Absolute URLs, data: URLs and #anchors are not ours.
function badBasePaths(html, base = BASE) {
  const bad = [];
  for (const match of html.matchAll(/\b(?:src|href)=["']([^"']*)["']/g)) {
    const value = match[1];
    if (!value || value.startsWith('#') || /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(value)) continue;
    if (value !== base && !value.startsWith(`${base}/`)) bad.push(value);
  }
  return bad;
}

// Every file the bundle asks the browser for by a fixed address: Expo writes each image and font into the bundle as `{uri:"<sub-path>/assets/...png"}` (or
// `.ttf`). These are the files that must exist in the published folder. Anything that is a plain URI outside the sub-path is returned too, so it can be reported.
function assetUris(js) {
  return [...new Set([...js.matchAll(/\buri\s*:\s*["'](\/(?:[^"'?#]*\/)?assets\/[^"'?#]+)(?:[?#][^"']*)?["']/g)].map((m) => m[1]))];
}

function listFiles(dir) {
  const out = [];
  const walk = (current) => {
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name);
      if (entry.isDirectory()) walk(full);
      else out.push(full);
    }
  };
  walk(dir);
  return out;
}

// Prepares an export folder in place for GitHub Pages: noindex on the page, 404.html (the same page, so a refresh on /ProductivityPet-web/parent still
// opens the app), and an empty .nojekyll (without it GitHub's Jekyll step ignores every folder that starts with an underscore, and the app's _expo folder with it).
function prepareForPages(dir) {
  const indexPath = path.join(dir, 'index.html');
  const html = addNoindex(fs.readFileSync(indexPath, 'utf8'));
  fs.writeFileSync(indexPath, html);
  fs.writeFileSync(path.join(dir, '404.html'), html);
  fs.writeFileSync(path.join(dir, '.nojekyll'), '');
}

// Checks a prepared folder. Returns { ok, problems, stats }; never throws for a bad folder, it says what is wrong.
function verifyForPages(dir, base = BASE) {
  const problems = [];
  const stats = { files: 0, bytes: 0, assetLinks: 0, iconFonts: 0 };
  const has = (rel) => fs.existsSync(path.join(dir, rel));
  if (!has('index.html')) return { ok: false, problems: ['index.html is missing'], stats };

  const index = fs.readFileSync(path.join(dir, 'index.html'), 'utf8');
  const bad = badBasePaths(index, base);
  if (bad.length > 0) problems.push(`index.html has links outside ${base}/: ${bad.slice(0, 4).join(', ')}`);
  if (!/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(index)) problems.push('index.html has no noindex tag');
  if (!has('.nojekyll')) problems.push('.nojekyll is missing (GitHub Pages would ignore the _expo folder)');
  if (!has('404.html')) problems.push('404.html is missing (a refresh on a deep link would not open the app)');
  else if (fs.readFileSync(path.join(dir, '404.html'), 'utf8') !== index) problems.push('404.html is not the same page as index.html');
  if (has('.gitignore')) problems.push('a .gitignore is present: it could hide the node_modules-named icon font folder from git');

  const files = listFiles(dir);
  stats.files = files.length;
  stats.bytes = files.reduce((sum, file) => sum + fs.statSync(file).size, 0);

  // every script the page loads exists
  for (const match of index.matchAll(/\bsrc=["']([^"']+\.js)["']/g)) {
    if (match[1].startsWith(`${base}/`) && !has(match[1].slice(base.length + 1))) problems.push(`the script ${match[1]} is missing`);
  }

  // every file the bundle loads by address exists in the folder, and carries the sub-path
  const bundles = files.filter((file) => /_expo[\\/]static[\\/]js[\\/].*\.js$/.test(file));
  if (bundles.length === 0) problems.push('no JavaScript bundle found under _expo/static/js');
  const uris = new Set();
  for (const bundle of bundles) for (const uri of assetUris(fs.readFileSync(bundle, 'utf8'))) uris.add(uri);
  stats.assetLinks = uris.size;
  if (bundles.length > 0 && uris.size === 0) problems.push('the bundle names no asset files at all: the check found nothing to verify (has the export format changed?)');
  const missing = [];
  for (const uri of uris) {
    if (!uri.startsWith(`${base}/`)) {
      problems.push(`the bundle loads ${uri}, which is outside ${base}/`);
      continue;
    }
    let rel;
    try {
      rel = decodeURIComponent(uri.slice(base.length + 1));
    } catch {
      rel = uri.slice(base.length + 1);
    }
    if (!has(rel)) missing.push(uri);
  }
  if (missing.length > 0) problems.push(`${missing.length} asset file(s) the bundle loads are missing, for example ${missing.slice(0, 3).join(', ')}`);

  // the icon fonts (they live in a folder named node_modules, which version control tools like to skip)
  const fonts = files.filter((file) => /vector-icons[\\/].*Fonts[\\/].*\.ttf$/.test(file));
  stats.iconFonts = fonts.length;
  if (!fonts.some((file) => /MaterialCommunityIcons/.test(file))) problems.push('the MaterialCommunityIcons font is missing');
  if (!fonts.some((file) => /Ionicons/.test(file))) problems.push('the Ionicons font is missing');

  return { ok: problems.length === 0, problems, stats };
}

module.exports = { BASE, NOINDEX, addNoindex, badBasePaths, assetUris, listFiles, prepareForPages, verifyForPages };
