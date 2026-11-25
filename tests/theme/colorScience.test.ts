import { expect, test } from 'bun:test';

import {
  apcaContrast,
  colorMetrics,
  compareColors,
  contrastRatio,
  gamutRelativeRichness,
  hexToOklab,
  hexToOklch,
  hkApcaContrast,
  oklchToHex,
  oklabDelta,
  quantizeDiagnosticNumber,
} from '../../scripts/colorScience.mjs';
import { opaqueHex } from '../../scripts/colorUtils.mjs';

test('color science helpers expose stable policy-free observations', () => {
  expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
  expect(contrastRatio('#777777', '#FFFFFF')).toBeCloseTo(4.478, 3);

  const redLab = hexToOklab('#FF0000');
  expect(redLab.L).toBeCloseTo(0.627955364, 6);
  expect(redLab.a).toBeCloseTo(0.224863068, 6);
  expect(redLab.b).toBeCloseTo(0.125846277, 6);

  const red = hexToOklch('#FF0000');
  expect(red.L).toBeCloseTo(0.628, 3);
  expect(red.C).toBeCloseTo(0.258, 3);
  expect(red.h).toBeCloseTo(29.2, 1);
  expect(oklchToHex(red)).toBe('#FF0000');
  expect(oklchToHex(hexToOklch('#A66CFF'))).toBe('#A66CFF');
  // Gamut corners and achromatic colors round-trip directly with zero residual chroma.
  const white = hexToOklch('#FFFFFF');
  expect(white.C).toBe(0);
  expect(white.h).toBeNaN();
  expect(oklchToHex(white)).toBe('#FFFFFF');
  const black = hexToOklch('#000000');
  expect(black.C).toBe(0);
  expect(oklchToHex(black)).toBe('#000000');
  expect(oklchToHex(hexToOklch('#808080'))).toBe('#808080');
  expect(() => oklchToHex({ L: 0.5, C: 0, h: 400 })).toThrow('OKLCH hue');
  expect(() => oklchToHex({ L: 0.7, C: 0.5, h: 120 })).toThrow('outside the sRGB gamut');
  expect(oklabDelta(hexToOklab('#000000'), hexToOklab('#FFFFFF'))).toBeCloseTo(100, 5);

  const metrics = colorMetrics('#A66CFF', '#0A0910');
  expect(metrics.oklch.L).toBeCloseTo(0.661, 3);
  expect(metrics.contrast).toBeGreaterThan(4.5);

  const comparison = compareColors({
    background: '#0A0910',
    left: '#A66CFF',
    right: '#C98BC8',
  });
  expect(comparison.oklabDelta).toBeGreaterThan(10);
  expect(comparison.contrastLeft).toBeGreaterThan(4.5);

  expect(gamutRelativeRichness('#000000')).toBe(0);
  expect(gamutRelativeRichness('#FF0000')).toBeCloseTo(1, 5);
  expect(gamutRelativeRichness('#A66CFF')).toBeGreaterThan(0.7);
  expect(quantizeDiagnosticNumber(0.1234567894)).toBe(0.123456789);
  expect(quantizeDiagnosticNumber(0.06025065814868918)).toBe(
    quantizeDiagnosticNumber(0.06025065814868934)
  );
});

test('APCA contrast reproduces the APCA-W3 0.0.98G-4g reference values in both polarities', () => {
  expect(apcaContrast('#888888', '#FFFFFF')).toBeCloseTo(63.056, 2);
  expect(apcaContrast('#FFFFFF', '#888888')).toBeCloseTo(68.541, 2);
  expect(apcaContrast('#000000', '#AAAAAA')).toBeCloseTo(58.146, 2);
  expect(apcaContrast('#AAAAAA', '#000000')).toBeCloseTo(56.24, 1);
  expect(apcaContrast('#777777', '#777777')).toBe(0);
});

test('H-K APCA reduces to APCA on achromatic and light-mode text, and boosts dark-mode blue/violet', () => {
  expect(hkApcaContrast('#AAAAAA', '#040408')).toBe(apcaContrast('#AAAAAA', '#040408'));
  expect(hkApcaContrast('#2A4896', '#F6F4FD')).toBe(apcaContrast('#2A4896', '#F6F4FD'));
  // Saturated blue/violet on dark gets a stronger H-K brightness boost than yellow at equal L and C.
  const blue = oklchToHex({ L: 0.65, C: 0.11, h: 270 });
  const yellow = oklchToHex({ L: 0.65, C: 0.11, h: 100 });
  const blueBoost = hkApcaContrast(blue, '#040408') - apcaContrast(blue, '#040408');
  const yellowBoost = hkApcaContrast(yellow, '#040408') - apcaContrast(yellow, '#040408');
  expect(blueBoost).toBeGreaterThan(4);
  expect(blueBoost).toBeGreaterThan(yellowBoost * 1.8);
});

test('translucent observations require the owning backdrop', () => {
  expect(opaqueHex('#FFFFFF80', '#000000')).toBe('#808080');
  expect(() => opaqueHex('#FFFFFF80')).toThrow('requires an explicit opaque background');
  expect(() => opaqueHex('#FFFFFF80', '#00000080')).toThrow("Backdrop '#00000080' must be opaque");
  expect(() => contrastRatio('#FFFFFF80', '#000000')).toThrow(
    'requires an explicit opaque background'
  );
  expect(() => colorMetrics('#FFFFFF80')).toThrow('requires an explicit opaque background');
  expect(() => hexToOklch('#FFFFFF80')).toThrow('requires an explicit opaque background');
});
