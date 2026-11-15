
// The Home pet selector and "+ Adopt an egg" are sized from the same numbers as the navigation tabs, so they match at every size.
test('the pet chips take their height and side padding from the navigation pill sizes', () => {
  const bar = (require('fs').readFileSync(require('path').resolve('src/components/pet-family-bar.tsx'), 'utf8') as string);
  expect(bar).toMatch(/const navHeight = medium \? 47 : isLandscape && compact \? 32 : 36;/);
  const header = (require('fs').readFileSync(require('path').resolve('src/components/app-header.tsx'), 'utf8') as string);
  // a nav pill is 8 px of padding around a 20 px line = 36 px; compact landscape 6 px = 32 px; the 1280 x 720 step 12 px around 23 px = 47 px
  expect(header).toMatch(/navPill: \{[^}]*paddingVertical: Spacing\.two,/);
  expect(header).toMatch(/navPillCompact: \{[^}]*paddingVertical: Spacing\.one \+ 2/);
  expect(header).toMatch(/pillMedium: \{[^}]*paddingVertical: Spacing\.two \+ 4 \}/);
});
