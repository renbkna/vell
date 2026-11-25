// @ts-check

import { opaqueHex, parseHexColor, toHexByte } from './colorUtils.mjs';

/** OKLCH chroma at or below which a color has no meaningful hue. */
export const ACHROMATIC_CHROMA = 0.000004;
/** OKLCH chroma beyond this lies outside sRGB at every lightness and hue. */
export const SRGB_MAXIMUM_CHROMA = 0.4;
/** CAM16 colorfulness (M) beyond this lies outside sRGB under editor viewing conditions. */
export const SRGB_MAXIMUM_COLORFULNESS = 120;
/** Polarity-agnostic APCA-W3 0.0.98G-4g contrast floor range (black-on-white max is 106.04). */
export const APCA_FLOOR_RANGE = Object.freeze(/** @type {const} */ ([15, 106]));
/** Upper bound of APCA-W3 0.0.98G-4g contrast (white-on-black max is 107.88). */
export const APCA_MAXIMUM_LC = 108;
const GAMUT_EPSILON = 1e-7;
const GAMUT_BISECTION_ITERATIONS = 32;
const DIAGNOSTIC_SIGNIFICANT_DIGITS = 9;
const ACHROMATIC_CAM16_CHROMA = 1e-4;
const CAM16_CACHE_LIMIT = 64;
// CIE 248:2022 Gill extension below the cone response toe. The upper extension
// starts at 150, beyond the adapted cone responses of this sRGB display model.
const CAM16_RESPONSE_TOE = 0.26;
/** Ottosson OKLr revised lightness toe constants (shadow spacing matching CIE L*). */
const OKLR_K1 = 0.206;
const OKLR_K2 = 0.03;
const OKLR_K3 = (1 + OKLR_K1) / (1 + OKLR_K2);
/**
 * Small-field (code glyph) Helmholtz–Kohlrausch scale applied to Hellwig &
 * Fairchild (2022) J_HK: 35% of full large-patch H-K, keeping deep saturated
 * blues, cyans, and violets from washing out under achromatic APCA Y.
 */
const HK_GLYPH_SCALE = 0.35;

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
 * Linear sRGB [0, 1] -> CIE XYZ (Y in [0, 100]), derived to full IEEE-754
 * precision from IEC 61966-2-1 primaries R(0.64,0.33), G(0.30,0.60),
 * B(0.15,0.06) and CIE D65 white (0.3127, 0.3290) so Y sums to exact 100.
 * @type {Matrix3x3}
 */
const XYZ_FROM_SRGB = Object.freeze(
  /** @type {const} */ ([
    Object.freeze(
      /** @type {const} */ ([41.239079926595934, 35.7584339383878, 18.048078840183422])
    ),
    Object.freeze(/** @type {const} */ ([21.263900587151028, 71.5168678767756, 7.21923153607337])),
    Object.freeze(
      /** @type {const} */ ([1.9330818715591822, 11.919477979462597, 95.05321522496605])
    ),
  ])
);
/** CIE D65 reference white tristimulus derived from `XYZ_FROM_SRGB` (single source of truth). */
const D65_WHITE_XYZ = Object.freeze(
  /** @type {readonly [number, number, number]} */ (multiply3x3(XYZ_FROM_SRGB, [1, 1, 1]))
);
/** CIE 248:2022 CAM16 sharpened cone matrix M_16. @type {Matrix3x3} */
const CAM16_M16 = Object.freeze(
  /** @type {const} */ ([
    Object.freeze(/** @type {const} */ ([0.401288, 0.650173, -0.051461])),
    Object.freeze(/** @type {const} */ ([-0.250268, 1.204414, 0.045854])),
    Object.freeze(/** @type {const} */ ([-0.002079, 0.048952, 0.953127])),
  ])
);
/**
 * CIE 248:2022 CAM16 surround anchors (dark, dim, average) paired with their
 * background luminance (`Yb`) and adapting-field luminance (`La`, cd/m²)
 * knots. Interpolating continuously in log(Yb) avoids step jumps in M and J.
 */
const CAM16_ANCHORS = Object.freeze({
  dark: Object.freeze({ La: 12, Nc: 0.8, Yb: 1.5, c: 0.525 }),
  dim: Object.freeze({ La: 20, Nc: 0.9, Yb: 20, c: 0.59 }),
  average: Object.freeze({ La: 64, Nc: 1, Yb: 50, c: 0.69 }),
});

/**
 * @typedef {'apca' | 'hk-apca' | 'wcag'} ContrastMetric
 * @typedef {{ L: number; a: number; b: number }} Oklab
 * @typedef {{ C: number; L: number; h: number }} Oklch
 * @typedef {{ C: number; J: number; M: number; h: number; s: number }} Cam16Correlates
 * @typedef {Cam16Correlates & { Jhk: number }} Cam16
 * @typedef {Cam16Correlates & { opponentMagnitude: number }} Cam16Sample
 * @typedef {{
 *   Aw: number;
 *   Db: number;
 *   Dg: number;
 *   Dr: number;
 *   Fl: number;
 *   Nbb: number;
 *   Nc: number;
 *   c: number;
 *   linW: number;
 *   n: number;
 *   z: number;
 * }} Cam16ViewingConditions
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

/** @type {Map<string, Cam16ViewingConditions>} */
const cam16ViewingCache = new Map();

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
 * Single owner of contrast metric dispatch across safety contracts and
 * consumer projections.
 * @param {ContrastMetric} metric
 * @param {string} foreground
 * @param {string} background
 */
export function measureContrast(metric, foreground, background) {
  if (metric === 'apca') return apcaContrast(foreground, background);
  if (metric === 'hk-apca') return hkApcaContrast(foreground, background);
  if (metric === 'wcag') return contrastRatio(foreground, background);
  throw new Error(`Unsupported contrast metric '${String(metric)}'.`);
}

/**
 * Signed APCA-W3 0.0.98G-4g lightness contrast (Lc): positive for dark text on
 * a light background (BoW), negative for light text on a dark background (WoB).
 * @param {string} text
 * @param {string} background
 */
export function signedApcaContrast(text, background) {
  const textY = apcaLuminance(opaqueHex(text));
  const backgroundY = apcaLuminance(opaqueHex(background));
  return signedApcaContrastFromLuminance(textY, backgroundY);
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
  return Math.abs(signedApcaContrast(text, background));
}

/**
 * Signed Helmholtz–Kohlrausch-compensated APCA contrast: negative for light
 * chromatic text on dark backgrounds (with Hellwig, Stolitzka & Fairchild 2022
 * H-K lightness lift scaled for code glyphs and anchored on actual APCA
 * luminance), and identical to `signedApcaContrast` for achromatic text and
 * dark-on-light polarity.
 * @param {string} text
 * @param {string} background
 */
export function signedHkApcaContrast(text, background) {
  const opaqueText = opaqueHex(text);
  const opaqueBackground = opaqueHex(background);
  const rawTextLuminance = apcaUnclampedLuminance(opaqueText);
  const textY = apcaSoftClamp(rawTextLuminance);
  const backgroundY = apcaLuminance(opaqueBackground);
  const raw = signedApcaContrastFromLuminance(textY, backgroundY);
  if (textY <= backgroundY) return raw;

  const vc = cam16ViewingConditions(opaqueBackground);
  const cam = cam16FromLinearRgb(hexToLinearRgb(opaqueText), vc);
  if (cam.C === 0 || !Number.isFinite(cam.h) || cam.J <= 0) return raw;

  const deltaJ = HK_GLYPH_SCALE * hellwigHkLift(cam, vc);
  if (deltaJ <= 0) return raw;
  const baseAchromaticY = cam16AchromaticLuminance(cam.J, vc);
  const boostedAchromaticY = cam16AchromaticLuminance(Math.min(100, cam.J + deltaJ), vc);
  const effectiveLuminance =
    baseAchromaticY > 0
      ? Math.min(1, rawTextLuminance * (boostedAchromaticY / baseAchromaticY))
      : rawTextLuminance;
  return signedApcaContrastFromLuminance(apcaSoftClamp(effectiveLuminance), backgroundY);
}

/**
 * Unsigned Helmholtz–Kohlrausch-compensated APCA contrast for chromatic code on
 * dark backgrounds. Reduces identically to `apcaContrast` for achromatic text
 * and dark-on-light polarity.
 * @param {string} text
 * @param {string} background
 */
export function hkApcaContrast(text, background) {
  return Math.abs(signedHkApcaContrast(text, background));
}

/**
 * CIE 248:2022 CAM16 + Hellwig & Fairchild (2022) appearance correlates for an
 * opaque color viewed against `background`.
 * @param {string} color
 * @param {string} background
 * @returns {Cam16}
 */
export function hexToCam16(color, background) {
  const vc = cam16ViewingConditions(opaqueHex(background));
  const sample = cam16FromLinearRgb(hexToLinearRgb(color), vc);
  const { C, J, M, h, s } = sample;
  return { C, J, Jhk: J + hellwigHkLift(sample, vc), M, h, s };
}

/**
 * CAM16 perceptual colorfulness `M` of an opaque color viewed on `background`.
 * @param {string} color
 * @param {string} background
 */
export function cam16Colorfulness(color, background) {
  return cam16FromLinearRgb(hexToLinearRgb(color), cam16ViewingConditions(opaqueHex(background))).M;
}

/**
 * Continuous CAM16 perceptual colorfulness `M` at an OKLCH coordinate on
 * `background` (without 8-bit hex quantization).
 * @param {Oklch} color
 * @param {string} background
 */
export function cam16ColorfulnessAtOklch(color, background) {
  return cam16FromLinearRgb(
    oklchToInGamutLinearRgb(color),
    cam16ViewingConditions(opaqueHex(background))
  ).M;
}

/**
 * Interpolates CIE 248:2022 surround (`c`, `Nc`) and adapting luminance (`La`)
 * continuously in `log(Yb)` between the dark, dim, and average display anchors.
 * @param {number} Yb
 */
function interpolateCam16Anchor(Yb) {
  const { dark, dim, average } = CAM16_ANCHORS;
  if (Yb <= dark.Yb) return { La: dark.La, Nc: dark.Nc, c: dark.c };
  if (Yb >= average.Yb) return { La: average.La, Nc: average.Nc, c: average.c };
  const [low, high] = Yb < dim.Yb ? [dark, dim] : [dim, average];
  const t = (Math.log(Yb) - Math.log(low.Yb)) / (Math.log(high.Yb) - Math.log(low.Yb));
  return {
    La: Math.exp(Math.log(low.La) + (Math.log(high.La) - Math.log(low.La)) * t),
    Nc: low.Nc + (high.Nc - low.Nc) * t,
    c: low.c + (high.c - low.c) * t,
  };
}

/**
 * Builds and caches CIE 248:2022 CAM16 viewing conditions for one opaque canvas.
 * @param {string} background
 * @returns {Cam16ViewingConditions}
 */
function cam16ViewingConditions(background) {
  const cached = cam16ViewingCache.get(background);
  if (cached) return cached;

  const [, bgY] = multiply3x3(XYZ_FROM_SRGB, hexToLinearRgb(background));
  // Near-black displays still have ~1.5% ambient flare floor; avoids Nbb singularity at Yb = 0.
  const Yb = Math.max(CAM16_ANCHORS.dark.Yb, Math.min(98, bgY));
  const { La, Nc, c } = interpolateCam16Anchor(Yb);
  const [Rw, Gw, Bw] = multiply3x3(CAM16_M16, D65_WHITE_XYZ);
  // Self-luminous sRGB display white is the viewer's adapted white (discounting the illuminant,
  // D = 1), so neutral sRGB grays are strictly achromatic (a = b = C = M = 0).
  const Dr = 100 / Rw;
  const Dg = 100 / Gw;
  const Db = 100 / Bw;
  const k = 1 / (5 * La + 1);
  const k4 = k ** 4;
  const Fl = 0.2 * k4 * (5 * La) + 0.1 * (1 - k4) ** 2 * (5 * La) ** (1 / 3);
  const n = Yb / D65_WHITE_XYZ[1];
  const z = 1.48 + Math.sqrt(n);
  const Nbb = 0.725 * n ** -0.2;
  const Aw =
    (2 * cam16Compress(Dr * Rw, Fl) +
      cam16Compress(Dg * Gw, Fl) +
      0.05 * cam16Compress(Db * Bw, Fl)) *
    Nbb;
  const RaW = (20 * Aw) / (61 * Nbb);
  const linW = cam16Uncompress(RaW, Fl);
  const vc = {
    Aw,
    Db,
    Dg,
    Dr,
    Fl,
    Nbb,
    Nc,
    c,
    linW,
    n,
    z,
  };
  if (cam16ViewingCache.size >= CAM16_CACHE_LIMIT) cam16ViewingCache.clear();
  cam16ViewingCache.set(background, vc);
  return vc;
}

/**
 * @param {readonly [number, number, number]} linearRgb
 * @param {Cam16ViewingConditions} vc
 * @returns {Cam16Sample}
 */
function cam16FromLinearRgb(linearRgb, vc) {
  const [R, G, B] = multiply3x3(CAM16_M16, multiply3x3(XYZ_FROM_SRGB, linearRgb));
  const Ra = cam16Compress(vc.Dr * R, vc.Fl);
  const Ga = cam16Compress(vc.Dg * G, vc.Fl);
  const Ba = cam16Compress(vc.Db * B, vc.Fl);
  const a = Ra - (12 * Ga) / 11 + Ba / 11;
  const b = (Ra + Ga - 2 * Ba) / 9;
  const u = (20 * Ra + 20 * Ga + 21 * Ba) / 20;
  const A = ((40 * Ra + 20 * Ga + Ba) / 20) * vc.Nbb;
  const J = A <= 0 ? 0 : 100 * (A / vc.Aw) ** (vc.c * vc.z);
  const hue = (radiansToDegrees(Math.atan2(b, a)) + 360) % 360;
  const eT = 0.25 * (Math.cos(degreesToRadians(hue) + 2) + 3.8);
  const opponentMagnitude = Math.hypot(a, b);
  const t =
    u + 0.305 <= 0 ? 0 : ((50000 / 13) * vc.Nc * vc.Nbb * eT * opponentMagnitude) / (u + 0.305);
  const alpha = t ** 0.9 * (1.64 - 0.29 ** vc.n) ** 0.73;
  const chroma = alpha * Math.sqrt(J / 100);
  if (chroma <= ACHROMATIC_CAM16_CHROMA) {
    return { C: 0, J, M: 0, h: Number.NaN, opponentMagnitude: 0, s: 0 };
  }
  const M = chroma * vc.Fl ** 0.25;
  const s = J > 0 ? 50 * Math.sqrt((alpha * vc.c) / (vc.Aw + 4)) : 0;
  return { C: chroma, J, M, h: hue >= 360 ? 0 : hue, opponentMagnitude, s };
}

/** @param {Cam16Sample} sample @param {Cam16ViewingConditions} vc */
function hellwigHkLift({ h, opponentMagnitude }, vc) {
  if (opponentMagnitude === 0) return 0;
  // The H-K fit uses revised chroma. Palette colorfulness uses CIE 248:2022 M.
  const revisedColorfulness = 43 * vc.Nc * hellwigEccentricity(h) * opponentMagnitude;
  const revisedChroma = (35 * revisedColorfulness) / (vc.Aw / vc.Nbb);
  return hellwigHkHueFactor(h) * revisedChroma ** 0.587;
}

/** Hellwig & Fairchild (2022), Appendix A. @param {number} hue */
function hellwigEccentricity(hue) {
  const h = degreesToRadians(hue);
  return (
    1 -
    0.0582 * Math.cos(h) -
    0.0258 * Math.cos(2 * h) -
    0.1347 * Math.cos(3 * h) +
    0.0289 * Math.cos(4 * h) -
    0.1475 * Math.sin(h) -
    0.0308 * Math.sin(2 * h) +
    0.0385 * Math.sin(3 * h) +
    0.0096 * Math.sin(4 * h)
  );
}

/** Hellwig & Fairchild (2022) H-K hue-angle dependency f_HK(h) (CAM16 hue degrees). @param {number} hue */
function hellwigHkHueFactor(hue) {
  const radians = degreesToRadians(hue);
  return (
    -0.16 * Math.cos(radians) +
    0.132 * Math.cos(2 * radians) -
    0.405 * Math.sin(radians) +
    0.08 * Math.sin(2 * radians) +
    0.792
  );
}

/** @param {number} value @param {number} Fl */
function cam16Compress(value, Fl) {
  const p = ((Fl * Math.max(value, CAM16_RESPONSE_TOE)) / 100) ** 0.42;
  const response = (400 * p) / (p + 27.13);
  return value < CAM16_RESPONSE_TOE ? (value / CAM16_RESPONSE_TOE) * response : response;
}

/** @param {number} response @param {number} Fl */
function cam16Uncompress(response, Fl) {
  const toe = cam16Compress(CAM16_RESPONSE_TOE, Fl);
  return response <= toe
    ? (response / toe) * CAM16_RESPONSE_TOE
    : (100 / Fl) * ((27.13 * response) / (400 - response)) ** (1 / 0.42);
}

/** Relative luminance [0, 1] of an achromatic D65 stimulus with CAM16 lightness `J`. @param {number} J @param {Cam16ViewingConditions} vc */
function cam16AchromaticLuminance(J, vc) {
  if (J <= 0) return 0;
  if (J >= 100) return 1;
  const A = vc.Aw * (J / 100) ** (1 / (vc.c * vc.z));
  const Ra = (20 * A) / (61 * vc.Nbb);
  if (Ra >= 400) return 1;
  const lin = cam16Uncompress(Ra, vc.Fl);
  return Math.min(1, Math.max(0, lin / vc.linW));
}

/** @param {number} textY @param {number} backgroundY */
function signedApcaContrastFromLuminance(textY, backgroundY) {
  if (Math.abs(backgroundY - textY) < 0.0005) return 0;
  const darkOnLight = backgroundY > textY;
  const strength = darkOnLight
    ? (backgroundY ** 0.56 - textY ** 0.57) * 1.14
    : (textY ** 0.62 - backgroundY ** 0.65) * 1.14;
  if (strength < 0.1) return 0;
  const magnitude = (strength - 0.027) * 100;
  return darkOnLight ? magnitude : -magnitude;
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
  const channels = oklchToInGamutLinearRgb(color);
  return `#${channels.map((channel) => toHexByte(linearToSrgbChannel(channel) * 255)).join('')}`;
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

/**
 * Ottosson revised OKLab lightness `L_r` (`toe`), stretching dark-end shadow
 * steps to match perceptual lightness spacing near black.
 * @param {number} lightness OKLab L in 0..1
 */
export function oklabToOklr(lightness) {
  requireUnit(lightness, 'OKLab lightness');
  const shifted = OKLR_K3 * lightness - OKLR_K1;
  return 0.5 * (shifted + Math.sqrt(shifted ** 2 + 4 * OKLR_K2 * OKLR_K3 * lightness));
}

/**
 * Inverse of `oklabToOklr`: maps revised lightness `L_r` back to OKLab `L`.
 * @param {number} revisedLightness OKLr in 0..1
 */
export function oklrToOklab(revisedLightness) {
  requireUnit(revisedLightness, 'OKLr lightness');
  return (
    (revisedLightness * revisedLightness + OKLR_K1 * revisedLightness) /
    (OKLR_K3 * (revisedLightness + OKLR_K2))
  );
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
  requireFiniteRange(minimum, 0, 360, 'Hue minimum', true);
  requireFiniteRange(maximum, 0, 360, 'Hue maximum', true);
  if (!Number.isFinite(hue)) return false;
  const normalized = ((hue % 360) + 360) % 360;
  return minimum <= maximum
    ? normalized >= minimum && normalized <= maximum
    : normalized >= minimum || normalized <= maximum;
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
  let upper = SRGB_MAXIMUM_CHROMA;
  // Each RGB channel is cubic along a fixed-L, fixed-hue ray. Between channel
  // extrema all channels are monotone, so the first failing endpoint brackets
  // the first exit even if a later interval re-enters the gamut.
  const extrema = gamutRayExtrema(lightness, hue);
  for (const endpoint of [...extrema, upper]) {
    if (!isOklchStrictlyInSrgbGamut({ C: endpoint, L: lightness, h: hue })) {
      upper = endpoint;
      break;
    }
    lower = endpoint;
  }
  for (let index = 0; index < GAMUT_BISECTION_ITERATIONS; index += 1) {
    const middle = (lower + upper) / 2;
    if (isOklchStrictlyInSrgbGamut({ C: middle, L: lightness, h: hue })) lower = middle;
    else upper = middle;
  }
  return lower;
}

/** @param {number} lightness @param {number} hue */
function gamutRayExtrema(lightness, hue) {
  const angle = degreesToRadians(hue);
  const base = multiply3x3(LMS_ROOT_FROM_OKLAB, [lightness, 0, 0]);
  const ray = multiply3x3(LMS_ROOT_FROM_OKLAB, [0, Math.cos(angle), Math.sin(angle)]);
  const linear = multiply3x3(RGB_FROM_OKLAB_LMS, [
    3 * base[0] ** 2 * ray[0],
    3 * base[1] ** 2 * ray[1],
    3 * base[2] ** 2 * ray[2],
  ]);
  const quadratic = multiply3x3(RGB_FROM_OKLAB_LMS, [
    3 * base[0] * ray[0] ** 2,
    3 * base[1] * ray[1] ** 2,
    3 * base[2] * ray[2] ** 2,
  ]);
  const cubic = multiply3x3(RGB_FROM_OKLAB_LMS, [ray[0] ** 3, ray[1] ** 3, ray[2] ** 3]);
  return linear
    .flatMap((a, channel) => quadraticRoots(3 * cubic[channel], 2 * quadratic[channel], a))
    .filter((chroma) => chroma > 0 && chroma < SRGB_MAXIMUM_CHROMA)
    .sort((left, right) => left - right);
}

/** @param {number} a @param {number} b @param {number} c */
function quadraticRoots(a, b, c) {
  if (a === 0) return b === 0 ? [] : [-c / b];
  const discriminant = b * b - 4 * a * c;
  if (discriminant <= 0) return [];
  const q = -0.5 * (b + (b < 0 ? -1 : 1) * Math.sqrt(discriminant));
  return [q / a, c / q];
}

/** @param {Oklch} color */
function isOklchStrictlyInSrgbGamut(color) {
  return oklchToLinearRgb(color).every((channel) => channel >= 0 && channel <= 1);
}

/**
 * Converts an OKLCH coordinate to linear sRGB inside `[0, 1]`, rejecting
 * colors outside the sRGB gamut beyond floating-point epsilon.
 * @param {Oklch} color
 * @returns {[number, number, number]}
 */
function oklchToInGamutLinearRgb(color) {
  const channels = oklchToLinearRgb(color);
  if (channels.some((channel) => channel < -GAMUT_EPSILON || channel > 1 + GAMUT_EPSILON)) {
    throw new Error(`OKLCH color ${JSON.stringify(color)} is outside the sRGB gamut.`);
  }
  return [
    Math.min(1, Math.max(0, channels[0])),
    Math.min(1, Math.max(0, channels[1])),
    Math.min(1, Math.max(0, channels[2])),
  ];
}

/** @param {Oklch} color @returns {[number, number, number]} */
function oklchToLinearRgb(color) {
  requireUnit(color.L, 'OKLCH lightness');
  if (!Number.isFinite(color.C) || color.C < 0) {
    throw new Error('OKLCH chroma must be finite and non-negative.');
  }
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
