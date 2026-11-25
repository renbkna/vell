import { expect, test } from 'bun:test';

import {
  apcaContrast,
  cam16Colorfulness,
  cam16ColorfulnessAtOklch,
  colorMetrics,
  compareColors,
  contrastRatio,
  gamutRelativeRichness,
  hexToCam16,
  hexToOklab,
  hexToOklch,
  hkApcaContrast,
  hueInsideRange,
  maximumSrgbChroma,
  measureContrast,
  oklabDelta,
  oklabToOklr,
  oklchToHex,
  oklrToOklab,
  quantizeDiagnosticNumber,
  signedApcaContrast,
  signedHkApcaContrast,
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
  // Every sRGB gamut corner and achromatic color round-trips without gamut drift.
  for (const corner of [
    '#000000',
    '#FF0000',
    '#00FF00',
    '#0000FF',
    '#FFFF00',
    '#00FFFF',
    '#FF00FF',
    '#FFFFFF',
  ]) {
    expect(oklchToHex(hexToOklch(corner))).toBe(corner);
  }
  const white = hexToOklch('#FFFFFF');
  expect(white.C).toBe(0);
  expect(white.h).toBeNaN();
  const black = hexToOklch('#000000');
  expect(black.C).toBe(0);
  expect(oklchToHex(hexToOklch('#808080'))).toBe('#808080');
  expect(maximumSrgbChroma(0, 0)).toBe(0);
  expect(maximumSrgbChroma(1, 0)).toBe(0);
  expect(maximumSrgbChroma(0.001, 0)).toBeLessThan(maximumSrgbChroma(0.01, 0));
  // OKLr toe anchors endpoints and round-trips through its inverse.
  expect(oklabToOklr(0)).toBe(0);
  expect(oklabToOklr(1)).toBeCloseTo(1, 10);
  for (const lightness of [0.05, 0.2, 0.5, 0.85]) {
    expect(oklrToOklab(oklabToOklr(lightness))).toBeCloseTo(lightness, 10);
  }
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
  // Signed APCA-W3 0.0.98G-4g: positive for dark-on-light (BoW), negative for light-on-dark (WoB).
  expect(signedApcaContrast('#888888', '#FFFFFF')).toBeCloseTo(63.056, 2);
  expect(signedApcaContrast('#FFFFFF', '#888888')).toBeCloseTo(-68.541, 2);
  expect(signedHkApcaContrast('#A66CFF', '#040408')).toBeLessThan(
    signedApcaContrast('#A66CFF', '#040408')
  );
  expect(measureContrast('apca', '#FFFFFF', '#040408')).toBe(apcaContrast('#FFFFFF', '#040408'));
  expect(measureContrast('hk-apca', '#A66CFF', '#040408')).toBe(
    hkApcaContrast('#A66CFF', '#040408')
  );
  expect(measureContrast('wcag', '#FFFFFF', '#000000')).toBeCloseTo(21, 5);
  expect(() => measureContrast('unknown' as any, '#FFFFFF', '#000000')).toThrow(
    "Unsupported contrast metric 'unknown'"
  );
});

test('H-K APCA reduces to APCA on achromatic and light-mode text, and follows Hellwig 2022 hue sensitivity', () => {
  expect(hkApcaContrast('#AAAAAA', '#040408')).toBe(apcaContrast('#AAAAAA', '#040408'));
  expect(hkApcaContrast('#2A4896', '#F6F4FD')).toBe(apcaContrast('#2A4896', '#F6F4FD'));
  // Dark-on-light polarity in APCA luminance must reduce to APCA even when OKLab L is higher.
  expect(hkApcaContrast('#2F1BF7', '#585858')).toBe(apcaContrast('#2F1BF7', '#585858'));
  // Hellwig & Fairchild (2022) H-K hue sensitivity: minimum near yellow (~90° CAM16 / ~100° OKLCH),
  // strongest in cool blues/cyans and violets.
  const boostAt = (h: number) => {
    const color = oklchToHex({ L: 0.65, C: 0.1, h });
    return hkApcaContrast(color, '#040408') - apcaContrast(color, '#040408');
  };
  const yellowBoost = boostAt(90);
  const greenBoost = boostAt(146);
  const blueBoost = boostAt(240);
  const violetBoost = boostAt(280);
  expect(greenBoost).toBeGreaterThan(yellowBoost);
  expect(blueBoost).toBeGreaterThan(yellowBoost * 3);
  expect(violetBoost).toBeGreaterThan(yellowBoost * 2.5);

  // D65 white maps to J = 100 and achromatic grays map to M = 0.
  for (const bg of ['#040408', '#F6F4FD']) {
    const whiteCam = hexToCam16('#FFFFFF', bg);
    expect(whiteCam.J).toBe(100);
    expect(whiteCam.C).toBe(0);
    expect(whiteCam.M).toBe(0);
  }
  const grayCam = hexToCam16('#808080', '#040408');
  expect(grayCam.C).toBe(0);
  expect(grayCam.M).toBe(0);
  expect(grayCam.h).toBeNaN();
  const purpleCam = hexToCam16('#A66CFF', '#040408');
  expect(purpleCam.M).toBeGreaterThan(50);

  // CAM16 viewing conditions vary continuously with canvas luminance (no step jump at bgY = 2 or 50).
  expect(
    Math.abs(cam16Colorfulness('#A66CFF', '#272727') - cam16Colorfulness('#A66CFF', '#262626'))
  ).toBeLessThan(1);
  expect(
    Math.abs(cam16Colorfulness('#A66CFF', '#BCBCBC') - cam16Colorfulness('#A66CFF', '#BBBBBB'))
  ).toBeLessThan(1);
  // Out-of-gamut OKLCH coordinates are rejected rather than silently clipped.
  expect(() => cam16ColorfulnessAtOklch({ L: 0.7, C: 0.4, h: 262 }, '#010004')).toThrow(
    'outside the sRGB gamut'
  );
  // Hue range checks normalize finite hues and reject invalid bounds.
  expect(hueInsideRange(370, 0, 20)).toBe(true);
  expect(hueInsideRange(-10, 340, 20)).toBe(true);
  expect(hueInsideRange(Number.NaN, 100, 200)).toBe(false);
  expect(() => hueInsideRange(10, -1, 20)).toThrow('Hue minimum');
});

test('CAM16 uses the CIE near-black response and the H-K fit uses revised chroma', () => {
  // CIE 248:2022, Gill extension, with the dark editor viewing conditions.
  expect(hexToCam16('#040408', '#040408').M).toBeCloseTo(19.29505, 4);
  // Hellwig–Fairchild Appendix A and Hellwig et al. equations 8–9.
  expect(hexToCam16('#3593BA', '#040408').Jhk).toBeCloseTo(67.89398, 4);
  expect(hkApcaContrast('#3593BA', '#040408')).toBeCloseTo(42.75799, 4);
});

test('a blue chroma ray stops at its first sRGB exit', () => {
  // This sRGB color lies on the outer segment after the ray re-enters the gamut.
  const { L, h, C } = hexToOklch('#0200FF');
  const innerMaximum = maximumSrgbChroma(L, h);
  expect(innerMaximum).toBeCloseTo(0.279755, 5);
  expect(oklchToHex({ L, h, C })).toBe('#0200FF');
  expect(() => oklchToHex({ L, h, C: C * 0.9 })).toThrow('outside the sRGB gamut');
  expect(() => oklchToHex({ L, h, C: innerMaximum * 0.9 })).not.toThrow();
});

test('translucent observations require the owning backdrop', () => {
  expect(opaqueHex('#FFFFFF80', '#000000')).toBe('#808080');
  expect(() => opaqueHex('#FFFFFF80')).toThrow('requires an explicit opaque background');
  expect(() => opaqueHex('#FFFFFF80', '#00000080')).toThrow("Backdrop '#00000080' must be opaque");
  expect(() => opaqueHex('#FFFFFF', '#00000080')).toThrow("Backdrop '#00000080' must be opaque");
  expect(() => contrastRatio('#FFFFFF80', '#000000')).toThrow(
    'requires an explicit opaque background'
  );
  expect(() => apcaContrast('#FFFFFF80', '#000000')).toThrow(
    'requires an explicit opaque background'
  );
  expect(() => hkApcaContrast('#FFFFFF80', '#000000')).toThrow(
    'requires an explicit opaque background'
  );
  expect(() => colorMetrics('#FFFFFF80')).toThrow('requires an explicit opaque background');
  expect(() => hexToOklch('#FFFFFF80')).toThrow('requires an explicit opaque background');
});
