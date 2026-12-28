import assert from 'node:assert/strict';
import { test } from 'node:test';

import { palettes, type Palette } from './palettes.ts';
import { ON_DEEP, PROFILE_COLORS, profileColor } from './profile.ts';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

const PAIRS: [text: keyof Palette, behind: keyof Palette][] = [
  ...(['background', 'surface', 'sunken', 'tintWash', 'promoWash'] as const).flatMap(
    (bg): [keyof Palette, keyof Palette][] => [['ink', bg], ['inkSoft', bg]],
  ),
  ['inkFaint', 'background'],
  ['inkFaint', 'sunken'],
  ['ink', 'tint'],
  ['ink', 'low'],
  ['onPrimary', 'primary'],
  ['onPrimarySoft', 'primary'],
  ['primaryText', 'background'],
  ['primaryText', 'tintWash'],
  ['onMid', 'mid'],
  ['onPromo', 'promo'],
  ['onPromo', 'promoWash'],
  ['danger', 'background'],
];

for (const [name, palette] of Object.entries(palettes)) {
  test(`${name}: every text pairing is readable`, () => {
    const failing = PAIRS.map(([t, b]) => ({ pair: `${t} on ${b}`, ratio: contrast(palette[t], palette[b]) }))
      .filter((p) => p.ratio < 4.5)
      .map((p) => `${p.pair} ${p.ratio.toFixed(2)}`);
    assert.deepEqual(failing, []);
  });
}

test('profile colors are readable', () => {
  for (const [name, { cover, deep }] of Object.entries(PROFILE_COLORS)) {
    assert.ok(contrast(ON_DEEP, deep) >= 4.5, `${name}: initials`);
    assert.ok(contrast(deep, cover) >= 3, `${name}: icon on cover`);
  }
});

test('a profile color is the one picked, or else always the same one', () => {
  assert.equal(profileColor({ id: 'a', color: 'sage' }), 'sage');
  assert.equal(profileColor({ id: 'abc' }), profileColor({ id: 'abc', color: 'from-a-newer-app' }));
});
