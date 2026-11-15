// The pet's greeting bubble sits 14 px higher above her at every window size, moved with a transform so nothing around her shifts.
test('the greeting bubble is lifted with a transform, not margins, so the pet does not move', () => {
  const code = require('fs').readFileSync(require('path').resolve('src/components/pet-placeholder.tsx'), 'utf8') as string;
  const bubble = code.slice(code.indexOf('  bubble: {'), code.indexOf('  petWrap: {')).replace(/\/\/.*$/gm, '');
  expect(bubble).toMatch(/transform:\s*\[\{\s*translateY:\s*-14\s*\}\]/);
  expect(bubble).toMatch(/marginBottom:\s*Spacing\.one \+ 40/); // the old margin is unchanged
});
