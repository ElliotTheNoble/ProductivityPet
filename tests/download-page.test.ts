// The ProductivityPet download page (download/index.html): a static page that sits beside the app, never part of it. See docs/PROFESSOR-DEMO.md.
const fs = require('fs');
const path = require('path');

const html: string = fs.readFileSync(path.resolve('download/index.html'), 'utf8');
const APK_LINK = 'https://github.com/ElliotTheNoble/ProductivityPet/releases/download/demo-v1.0.0/ProductivityPet-Demo-v1.0.0.apk';
const PLAY_LINK = 'https://elliotthenoble.github.io/ProductivityPet-web/';
const section = (id: string) => html.slice(html.indexOf(`id="${id}"`), html.indexOf('</section>', html.indexOf(`id="${id}"`)));

describe('the download page', () => {
  test('it is a complete mobile-friendly page titled ProductivityPet (the same title and address as before)', () => {
    expect(html).toMatch(/^<!doctype html>/i);
    expect(html).toMatch(/<html lang="en">/);
    expect(html).toMatch(/<meta name="viewport" content="width=device-width, initial-scale=1">/);
    expect(html).toMatch(/<title>ProductivityPet<\/title>/);
    expect(html).toMatch(/<h1>ProductivityPet<\/h1>/);
    expect(html).toMatch(/grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 320px\), 1fr\)\)/); // wraps to one column on a phone
    expect(html).toMatch(/prefers-color-scheme: dark/);
  });

  test('the Android button points at the permanent GitHub Release APK, in exactly ONE place (easy to replace)', () => {
    const links = html.match(/https:\/\/(?:github\.com|expo\.dev)\/[^"'\s<)]*/g) ?? [];
    expect(links).toEqual([APK_LINK]); // nowhere else on the page, and no temporary Expo link any more
    expect(html).not.toMatch(/expo\.dev/);
    expect(html).toMatch(new RegExp(`<a class="btn btn-secondary" id="android-link" href="${APK_LINK}">Download for Android</a>`)); // the same permanent link and label, now the secondary look
    expect(html).toMatch(/TO PUBLISH A NEWER ANDROID BUILD, CHANGE ONLY THE TWO THINGS BELOW/);
    expect(html).toMatch(/id="android-build"/);
  });

  test('Android instructions say the APK is installed outside Google Play', () => {
    expect(html).toMatch(/outside Google Play/i);
    expect(html).toMatch(/Allow from this source/); // the normal permission, with how to grant it and carry on
    expect(html).toMatch(/not allowed to install apps/);
    expect(html).toMatch(/if Play Protect says this app is <strong>harmful<\/strong>, do not override that warning and do not install it/);
    expect(html).not.toMatch(/Install anyway/i); // users are never told to click past a warning
    expect(html).not.toMatch(/contact the person|to verify the download/i); // testers do not have to contact anyone
    expect(html).toMatch(/ProductivityPet Demo/);
  });

  test('Play Online is the first and primary choice: it links to the playable site, with the one large solid button', () => {
    expect(html.indexOf('id="play"')).toBeGreaterThan(-1);
    expect(html.indexOf('id="play"')).toBeLessThan(html.indexOf('id="android"')); // above the Android card
    expect(html.indexOf('id="play"')).toBeLessThan(html.indexOf('id="iphone"'));
    const play = section('play');
    expect(play).toMatch(new RegExp(`<a class="btn btn-large" id="play-link" href="${PLAY_LINK}">Play Online</a>`));
    expect(play).toMatch(/nothing to download or install/i);
    expect(play).toMatch(/iPhone, iPad, Android phone or computer/);
    // exactly one solid (primary) button: the Android and iPhone / iPad buttons are the outlined, secondary look
    expect([...html.matchAll(/<a class="btn( [a-z-]+)?" id="/g)].map((m) => (m[1] ?? '').trim())).toEqual(['btn-large', 'btn-secondary', 'btn-secondary']);
  });

  test('the Play Online button is a deep enough pink for its white text (at least 3:1, the minimum for large bold text; the pale pink it replaces was about 2.3:1)', () => {
    const hex = html.match(/--pink-button: (#[0-9A-Fa-f]{6});/)?.[1] as string;
    expect(hex).toBeTruthy();
    expect(html).toMatch(/\.btn-large \{[^}]*background: var\(--pink-button\)/);
    const luminance = (h: string) => {
      const [r, g, b] = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4)));
      return 0.2126 * r + 0.7152 * g + 0.0722 * b;
    };
    const ratio = (luminance('#FFFFFF') + 0.05) / (luminance(hex) + 0.05);
    expect(ratio).toBeGreaterThanOrEqual(3);
    expect((luminance('#FFFFFF') + 0.05) / (luminance('#F28DAE') + 0.05)).toBeLessThan(3); // the old colour did not reach it
    // the dark theme does not redefine it, so the white text keeps the same contrast there too
    const dark = html.slice(html.indexOf('prefers-color-scheme: dark'), html.indexOf('}', html.indexOf('prefers-color-scheme: dark') + 40));
    expect(dark).not.toMatch(/--pink-button/);
  });

  test('the playable site address appears exactly twice (the Play Online button and the iPhone / iPad card), never a different address', () => {
    expect((html.match(/https:\/\/elliotthenoble\.github\.io\/ProductivityPet-web\/?/g) ?? []).length).toBe(2);
    expect(html.match(/https:\/\/elliotthenoble\.github\.io\/[^"'\s<)]*/g)).toEqual([PLAY_LINK, PLAY_LINK]);
  });

  test('iPhone and iPad are sent to Play Online: no iOS app is offered, no "coming soon", no TestFlight or App Store address', () => {
    const iphone = section('iphone');
    expect(iphone).toMatch(/iPhone &amp; iPad/);
    expect(iphone).toMatch(/There is no iPhone or iPad app to download/);
    expect(iphone).toMatch(new RegExp(`<a class="btn btn-secondary" id="iphone-play-link" href="${PLAY_LINK}">Play Online on iPhone &amp; iPad</a>`));
    expect(iphone).not.toMatch(/Coming Soon|aria-disabled/i);
    expect(html).not.toMatch(/Coming Soon|coming soon/);
    expect(html).not.toMatch(/testflight\.apple\.com|apps\.apple\.com|itunes\.apple\.com|app store|testflight/i);
  });

  test('the classroom-demo note is friendly and says what it must: saved in this browser, no syncing yet, fictional names for Family Mode', () => {
    const note = section('play');
    expect(note).toMatch(/id="classroom-note"/);
    expect(note).toMatch(/A note for our classroom demo/);
    expect(note).toMatch(/saved in the browser you are using, on this device only/);
    expect(note).toMatch(/does not sync between devices yet/);
    expect(note).toMatch(/In Family Mode, please use fictional names for the children/);
    expect(html).not.toMatch(/uninstalling the app erases it/); // the old "Things to try" line only described the Android app
    expect(html).toMatch(/Use made-up names for the children/);
  });

  test('it is self-contained and private: no external scripts, fonts, trackers or forms', () => {
    expect(html).not.toMatch(/<script/i); // no script of any kind: the page needs no JavaScript
    expect(html).not.toMatch(/<script[^>]+src=/i);
    expect(html).not.toMatch(/<link[^>]+rel="stylesheet"/i);
    expect(html).not.toMatch(/google-analytics|googletagmanager|facebook|fonts\.googleapis|<form|<iframe/i);
    expect(html).toMatch(/<meta name="robots" content="noindex, nofollow">/); // a demo page: kept out of search engines for now
  });

  test('it does not touch the app: it lives outside src/, and no app file refers to it', () => {
    expect(fs.existsSync(path.resolve('download/index.html'))).toBe(true);
    const walk = (dir: string): string[] => fs.readdirSync(dir, { withFileTypes: true }).flatMap((e: { name: string; isDirectory(): boolean }) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
    const mentions = walk(path.resolve('src')).filter((f) => /\.(ts|tsx)$/.test(f) && fs.readFileSync(f, 'utf8').includes('download/index.html'));
    expect(mentions).toEqual([]);
  });
});
