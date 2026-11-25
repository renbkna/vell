// @ts-check

import { opaqueHex, parseHexColor, toHexByte } from './colorUtils.mjs';

/** OKLCH chroma at or below which a color has no meaningful hue. */
export const ACHROMATIC_CHROMA = 0.000004;
/** OKLCH chroma beyond this lies outside sRGB at every lightness and hue. */
export const SRGB_MAXIMUM_CHROMA = 0.4;
/** Polarity-agnostic APCA-W3 0.0.98G-4g contrast floor range (black-on-white max is 106.04). */
export const APCA_FLOOR_RANGE = Object.freeze(/** @type {const} */ ([15, 106]));
/** Upper bound of APCA-W3 0.0.98G-4g contrast (white-on-black max is 107.88). */
export const APCA_MAXIMUM_LC = 108;
const GAMUT_EPSILON = 1e-7;
const GAMUT_BISECTION_ITERATIONS = 32;
const DIAGNOSTIC_SIGNIFICANT_DIGITS = 9;
/**
 * Small-field (code glyph) Helmholtz–Kohlrausch brightness scale calibrated
 * against Fairchild & Pirrotta (1991) hue sensitivity: ~35% of full large-patch
 * VAC, keeping deep saturated blues/violets from washing out under achromatic Y.
 */
const HK_GLYPH_SCALE = 3.5;

/**
 * Ottosson OKLab forward matrices (single source of truth). Inverse matrices
 * are derived to full IEEE-754 precision so sRGB gamut corners round-trip
 * without drift.
 * @typedef {readonly [readonly [number, number, number], readonly [number, number, number], readonly [number, number, number]]} Matrix3x3
 */
/** @type {Matrix3x3} */
const OKLAB_LMS_FROM_RGB = Object.freeze(
  /** @type {const} */ ([
    Object.freeze(/** @type {const} */ ([0.4122214708, 0.5363325363, 0.0514459929])),
    Object.freeze(/** @type {const} */ ([0.2119034982, 0.6806995451, 0.1073969566])),
    Object.freeze(/** @type {const} */ ([0.0883024619, 0.2817188376, 0.6299787005])),
  ])
);
/** @type {Matrix3x3} */
const OKLAB_FROM_LMS_ROOT = Object.freeze(
  /** @type {const} */ ([
    Object.freeze(/** @type {const} */ ([0.2104542553, 0.793617785, -0.0040720468])),
    Object.freeze(/** @type {const} */ ([1.9779984951, -2.428592205, 0.4505937099])),
    Object.freeze(/** @type {const} */ ([0.0259040371, 0.7827717662, -0.808675766])),
  ])
);
const RGB_FROM_OKLAB_LMS = invert3x3(OKLAB_LMS_FROM_RGB);
const LMS_ROOT_FROM_OKLAB = invert3x3(OKLAB_FROM_LMS_ROOT);

/**
 * @typedef {{ L: number; a: number; b: number }} Oklab
 * @typedef {{ C: number; L: number; h: number }} Oklch
 * @typedef {{ background?: string; left: string; right: string }} ColorComparisonInput
 * @typedef {{
 *   contrastLeft?: number;
 *   oklabDelta: number;
 * }} ColorComparison
 * @typedef {{
 *   contrast?: number;
 *   oklab: Oklab;
 *   oklch: Oklch;
 * }} ColorMetrics
 */

/**
 * Policy-free observations for one rendered sRGB color. Translucent colors
 * require the backdrop that owns their composition.
 * @param {string} color
 * @param {string} [background]
 * @returns {ColorMetrics}
 */
export function colorMetrics(color, background) {
  const hex = opaqueHex(color, background);

  return {
    contrast: background ? contrastRatio(hex, opaqueHex(background)) : undefined,
    oklab: hexToOklab(hex),
    oklch: hexToOklch(hex),
  };
}

/** @param {ColorComparisonInput} input @returns {ColorComparison} */
export function compareColors(input) {
  const left = colorMetrics(input.left, input.background);
  const right = colorMetrics(input.right, input.background);

  return {
    contrastLeft: left.contrast,
    oklabDelta: oklabDelta(left.oklab, right.oklab),
  };
}

/** @param {string} foreground @param {string} background */
export function contrastRatio(foreground, background) {
  const foregroundLuminance = relativeLuminance(opaqueHex(foreground));
  const backgroundLuminance = relativeLuminance(opaqueHex(background));
  const lighter = Math.max(foregroundLuminance, backgroundLuminance);
  const darker = Math.min(foregroundLuminance, backgroundLuminance);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * APCA-W3 0.0.98G-4g lightness contrast (Lc) of text on its background, as an
 * absolute value: dark-on-light and light-on-dark text both report a positive
 * Lc. WCAG 2 ratios overrate light text on dark backgrounds; Lc tracks
 * perceived readability in both polarities.
 * @param {string} text
 * @param {string} background
 */
export function apcaContrast(text, background) {
  const textY = apcaLuminance(opaqueHex(text));
  const backgroundY = apcaLuminance(opaqueHex(background));
  return apcaContrastFromLuminance(textY, backgroundY);
}

/**
 * Helmholtz–Kohlrausch-compensated APCA contrast for chromatic code on dark
 * backgrounds, using Fairchild & Pirrotta (1991) hue sensitivity (minimum at
 * OKLCH yellow 100°, maximum at blue/indigo 280°) anchored on the text color's
 * actual APCA luminance rather than OKLab L^3. Reduces identically to
 * `apcaContrast` for achromatic text and dark-on-light polarity.
 * @param {string} text
 * @param {string} background
 */
export function hkApcaContrast(text, background) {
  const opaqueText = opaqueHex(text);
  const opaqueBackground = opaqueHex(background);
  const rawTextLuminance = apcaUnclampedLuminance(opaqueText);
  const textY = apcaSoftClamp(rawTextLuminance);
  const backgroundY = apcaLuminance(opaqueBackground);
  const raw = apcaContrastFromLuminance(textY, backgroundY);
  const textOklch = hexToOklch(opaqueText);
  if (textOklch.C === 0 || !Number.isFinite(textOklch.h) || textY <= backgroundY) {
    return raw;
  }
  const baseL = Math.cbrt(rawTextLuminance);
  const hueFactor = 0.085 + 0.116 * Math.abs(Math.sin(((textOklch.h - 100) * Math.PI) / 360));
  const effectiveL = Math.min(1, baseL + (1 - baseL) * HK_GLYPH_SCALE * hueFactor * textOklch.C);
  return apcaContrastFromLuminance(apcaSoftClamp(effectiveL ** 3), backgroundY);
}

/** @param {number} textY @param {number} backgroundY */
function apcaContrastFromLuminance(textY, backgroundY) {
  if (Math.abs(backgroundY - textY) < 0.0005) return 0;
  const strength =
    backgroundY > textY
      ? (backgroundY ** 0.56 - textY ** 0.57) * 1.14
      : (textY ** 0.62 - backgroundY ** 0.65) * 1.14;
  return strength < 0.1 ? 0 : (strength - 0.027) * 100;
}

/** APCA screen luminance with its soft black clamp. @param {string} color */
function apcaLuminance(color) {
  return apcaSoftClamp(apcaUnclampedLuminance(color));
}

/** Unclamped APCA-W3 0.0.98G-4g screen luminance. @param {string} color */
function apcaUnclampedLuminance(color) {
  const { red, green, blue } = parseHexColor(color);
  return (
    0.2126729 * (red / 255) ** 2.4 +
    0.7151522 * (green / 255) ** 2.4 +
    0.072175 * (blue / 255) ** 2.4
  );
}

/** APCA soft black clamp. @param {number} luminance */
function apcaSoftClamp(luminance) {
  return luminance < 0.022 ? luminance + (0.022 - luminance) ** 1.414 : luminance;
}

/** @param {string} color @returns {Oklab} */
export function hexToOklab(color) {
  const linear = hexToLinearRgb(color);
  const [long, medium, short] = multiply3x3(OKLAB_LMS_FROM_RGB, linear);
  const roots = /** @type {const} */ ([Math.cbrt(long), Math.cbrt(medium), Math.cbrt(short)]);
  const [L, a, b] = multiply3x3(OKLAB_FROM_LMS_ROOT, roots);
  return { L, a, b };
}

/** @param {string} color @returns {Oklch} */
export function hexToOklch(color) {
  const lab = hexToOklab(color);
  const chroma = Math.hypot(lab.a, lab.b);
  const achromatic = chroma <= ACHROMATIC_CHROMA;
  const hue = radiansToDegrees(Math.atan2(lab.b, lab.a));
  const wrapped = hue < 0 ? hue + 360 : hue;
  return {
    C: achromatic ? 0 : chroma,
    L: lab.L,
    h: achromatic ? Number.NaN : wrapped >= 360 ? 0 : wrapped,
  };
}

/** @param {Oklch} color @returns {string} */
export function oklchToHex(color) {
  const channels = oklchToLinearRgb(color);
  if (channels.some((channel) => channel < -GAMUT_EPSILON || channel > 1 + GAMUT_EPSILON)) {
    throw new Error(`OKLCH color ${JSON.stringify(color)} is outside the sRGB gamut.`);
  }

  return `#${channels
    .map((channel) => toHexByte(linearToSrgbChannel(Math.min(1, Math.max(0, channel))) * 255))
    .join('')}`;
}

/**
 * Fraction of the available sRGB chroma occupied at the color's exact OKLCH
 * lightness and hue. This is an authoring observation, not a salience,
 * comfort, or aesthetic score.
 * @param {string} color
 */
export function gamutRelativeRichness(color) {
  const { C, L, h } = hexToOklch(color);
  // An achromatic color has no hue, so `h` is NaN for it.
  if (!Number.isFinite(h)) return 0;
  const maximum = maximumSrgbChroma(L, h);
  return maximum <= ACHROMATIC_CHROMA ? 0 : Math.min(1, C / maximum);
}

/** @param {Oklab} left @param {Oklab} right */
export function oklabDelta(left, right) {
  return Math.hypot(left.L - right.L, left.a - right.a, left.b - right.b) * 100;
}

/** @param {string} color */
function relativeLuminance(color) {
  const [red, green, blue] = hexToLinearRgb(color);
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** @param {number} value */
export function quantizeDiagnosticNumber(value) {
  return Number(value.toPrecision(DIAGNOSTIC_SIGNIFICANT_DIGITS));
}

/** @param {number} left @param {number} right */
export function hueDistance(left, right) {
  if (!Number.isFinite(left) || !Number.isFinite(right)) return Number.NaN;
  const distance = Math.abs(left - right) % 360;
  return Math.min(distance, 360 - distance);
}

/** @param {number} hue @param {number} minimum @param {number} maximum */
export function hueInsideRange(hue, minimum, maximum) {
  return minimum <= maximum ? hue >= minimum && hue <= maximum : hue >= minimum || hue <= maximum;
}

/**
 * The largest OKLCH chroma whose continuous ray `[0, C]` stays strictly inside
 * sRGB at one lightness and hue (star-shaped inner hull, so any fraction of it
 * is guaranteed in-gamut even near the concave pure-blue corner).
 * @param {number} lightness @param {number} hue
 */
export function maximumSrgbChroma(lightness, hue) {
  requireUnit(lightness, 'OKLCH lightness');
  requireFiniteRange(hue, 0, 360, 'OKLCH hue', true);
  if (lightness === 0 || lightness === 1) return 0;
  let lower = 0;
  let upper = 0.5;
  for (let index = 0; index < GAMUT_BISECTION_ITERATIONS; index += 1) {
    const middle = (lower + upper) / 2;
    if (isOklchStrictlyInSrgbGamut({ C: middle, L: lightness, h: hue })) lower = middle;
    else upper = middle;
  }
  return lower;
}

/** @param {Oklch} color */
function isOklchStrictlyInSrgbGamut(color) {
  return oklchToLinearRgb(color).every((channel) => channel >= 0 && channel <= 1);
}

/** @param {Oklch} color @returns {[number, number, number]} */
function oklchToLinearRgb(color) {
  requireUnit(color.L, 'OKLCH lightness');
  requireFiniteRange(color.C, 0, 0.5, 'OKLCH chroma');
  if (color.C === 0) {
    if (!Number.isNaN(color.h)) requireFiniteRange(color.h, 0, 360, 'OKLCH hue', true);
    const gray = color.L ** 3;
    return [gray, gray, gray];
  }
  requireFiniteRange(color.h, 0, 360, 'OKLCH hue', true);
  const radians = degreesToRadians(color.h);
  const a = color.C * Math.cos(radians);
  const b = color.C * Math.sin(radians);
  const [longRoot, mediumRoot, shortRoot] = multiply3x3(LMS_ROOT_FROM_OKLAB, [color.L, a, b]);
  return multiply3x3(RGB_FROM_OKLAB_LMS, [longRoot ** 3, mediumRoot ** 3, shortRoot ** 3]);
}

/**
 * @param {Matrix3x3} matrix
 * @param {readonly [number, number, number]} vector
 * @returns {[number, number, number]}
 */
function multiply3x3(matrix, [x, y, z]) {
  return [
    matrix[0][0] * x + matrix[0][1] * y + matrix[0][2] * z,
    matrix[1][0] * x + matrix[1][1] * y + matrix[1][2] * z,
    matrix[2][0] * x + matrix[2][1] * y + matrix[2][2] * z,
  ];
}

/**
 * Exact cofactor inverse of a 3×3 matrix.
 * @param {Matrix3x3} matrix
 * @returns {Matrix3x3}
 */
function invert3x3([[a, b, c], [d, e, f], [g, h, i]]) {
  const c00 = e * i - f * h;
  const c01 = -(d * i - f * g);
  const c02 = d * h - e * g;
  const c10 = -(b * i - c * h);
  const c11 = a * i - c * g;
  const c12 = -(a * h - b * g);
  const c20 = b * f - c * e;
  const c21 = -(a * f - c * d);
  const c22 = a * e - b * d;
  const determinant = a * c00 + b * c01 + c * c02;
  return Object.freeze(
    /** @type {const} */ ([
      Object.freeze(
        /** @type {const} */ ([c00 / determinant, c10 / determinant, c20 / determinant])
      ),
      Object.freeze(
        /** @type {const} */ ([c01 / determinant, c11 / determinant, c21 / determinant])
      ),
      Object.freeze(
        /** @type {const} */ ([c02 / determinant, c12 / determinant, c22 / determinant])
      ),
    ])
  );
}

/** Linear sRGB channels of an opaque hex color. @param {string} color @returns {[number, number, number]} */
export function hexToLinearRgb(color) {
  const { red, green, blue } = parseHexColor(opaqueHex(color));
  return [
    srgbToLinearChannel(red / 255),
    srgbToLinearChannel(green / 255),
    srgbToLinearChannel(blue / 255),
  ];
}

/** @param {number} value */
function srgbToLinearChannel(value) {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** @param {number} value */
export function linearToSrgbChannel(value) {
  return value <= 0.0031308 ? value * 12.92 : 1.055 * value ** (1 / 2.4) - 0.055;
}

/** @param {number} degrees */
function degreesToRadians(degrees) {
  return (degrees * Math.PI) / 180;
}

/** @param {number} radians */
function radiansToDegrees(radians) {
  return (radians * 180) / Math.PI;
}

/** @param {number} value @param {string} owner */
function requireUnit(value, owner) {
  requireFiniteRange(value, 0, 1, owner);
}

/** @param {number} value @param {number} minimum @param {number} maximum @param {string} owner @param {boolean} [maximumExclusive] */
function requireFiniteRange(value, minimum, maximum, owner, maximumExclusive = false) {
  if (
    !Number.isFinite(value) ||
    value < minimum ||
    (maximumExclusive ? value >= maximum : value > maximum)
  ) {
    throw new Error(
      `${owner} must be within ${minimum}..${maximum}${maximumExclusive ? ' (exclusive)' : ''}.`
    );
  }
}
