// @ts-check

import {
  apcaContrast,
  gamutRelativeRichness,
  hexToOklch,
  hkApcaContrast,
  maximumSrgbChroma,
  oklchToHex,
  SRGB_MAXIMUM_CHROMA,
} from './colorScience.mjs';

/**
 * Syntax colors are derived, not authored. A recipe states an APCA contrast
 * target for each syntax tier (H-K compensated) and for plain text (standard
 * APCA-W3), a saturation level in its band's measure, and the chroma of its
 * neutral pigments. The solver finds the OKLCH lightness that meets each target
 * against the editor canvas. Colored pigments take their chroma from the
 * saturation model, capped by their tier's colorfulness ceiling and gamut
 * margin, checked on the rendered 8-bit hex so encoding cannot push a pigment
 * over its ceiling.
 *
 * @typedef {{
 *   saturation: number;
 *   contrast: Record<string, number>;
 *   chroma: Record<string, number>;
 * }} SyntaxTargets
 * @typedef {import('./themeDefinition.mjs').SaturationBand} SaturationBand
 * @typedef {import('./themeDefinition.mjs').SyntaxHierarchyTier} SyntaxHierarchyTier
 * @typedef {'chroma' | 'richness'} SaturationMeasure
 * @typedef {import('./themeDefinition.mjs').ThemeAppearance} ThemeAppearance
 */

/**
 * Each saturation measure: how it reads a rendered color, the OKLCH chroma a
 * saturation level asks for at one lightness and hue, and the largest level it
 * admits.
 * @type {Readonly<Record<SaturationMeasure, {
 *   of: (color: string) => number;
 *   chromaAt: (level: number, lightness: number, hue: number) => number;
 *   ceiling: number;
 * }>>}
 */
export const SATURATION_MEASURES = Object.freeze({
  chroma: {
    of: (color) => hexToOklch(color).C,
    chromaAt: (level) => level,
    ceiling: SRGB_MAXIMUM_CHROMA,
  },
  richness: {
    of: gamutRelativeRichness,
    chromaAt: (level, lightness, hue) => level * maximumSrgbChroma(lightness, hue),
    ceiling: 1,
  },
});

/** Colored pigments stay this far inside sRGB so encoding never clips them. */
export const GAMUT_MARGIN = 0.97;
const LIGHTNESS_ITERATIONS = 40;
/** Each retry lowers a capped pigment's chroma by 0.5% until it renders under its ceiling. */
const CEILING_RETRY_FACTOR = 0.995;
const CEILING_RETRIES = 200;
/** The contrast target key for plain text, beside the hierarchy tier names. */
export const PLAIN_TARGET = 'plain';

/**
 * Effective sRGB gamut share for colored syntax pigments: a band's optional
 * matte richness ceiling, always kept within `GAMUT_MARGIN`.
 * @param {number | undefined} maximumRichness
 */
export function effectiveGamutMargin(maximumRichness) {
  return maximumRichness === undefined ? GAMUT_MARGIN : Math.min(GAMUT_MARGIN, maximumRichness);
}

/**
 * Evaluates one rendered colored syntax pigment against its saturation band and
 * optional tier chroma ceiling, returning its measured value and effective
 * `[minimum, maximum]` bounds in the band's measure.
 * @param {string} renderedHex
 * @param {SaturationBand} band
 * @param {number} [ceiling] rendered-chroma ceiling for capped tiers
 */
export function evaluateSyntaxSaturationBand(
  renderedHex,
  band,
  ceiling = Number.POSITIVE_INFINITY
) {
  const value = SATURATION_MEASURES[band.measure].of(renderedHex);
  const oklch = hexToOklch(renderedHex);
  // Richness scales with chroma at fixed lightness and hue, so value / chroma converts.
  const ceilingInMeasure =
    band.measure === 'chroma' ? ceiling : oklch.C > 0 ? (ceiling * value) / oklch.C : band.maximum;
  const gamutMargin = effectiveGamutMargin(band.maximumRichness);
  const gamutBoundInMeasure =
    band.measure === 'chroma' && Number.isFinite(oklch.h)
      ? gamutMargin * maximumSrgbChroma(oklch.L, oklch.h)
      : Number.POSITIVE_INFINITY;
  const maximum = Math.min(band.maximum, ceilingInMeasure, gamutBoundInMeasure);
  return {
    maximum,
    minimum: (maximum * band.minimum) / band.maximum,
    value,
  };
}

/**
 * @param {{
 *   canvas: string;
 *   appearance: ThemeAppearance;
 *   hue: (pigment: string) => number | null;
 *   targets: SyntaxTargets;
 *   hierarchy: readonly SyntaxHierarchyTier[];
 *   plainPigment: string;
 *   coloredPigments: ReadonlySet<string>;
 *   measure: SaturationMeasure;
 *   bandMaximum?: number;
 *   maximumRichness?: number;
 *   owner: string;
 * }} input
 * @returns {Record<string, [number, number]>}
 */
export function solveSyntaxPigments(input) {
  const { canvas, appearance, targets, hierarchy, plainPigment, coloredPigments, owner } = input;
  const canvasLightness = hexToOklch(canvas).L;
  const margin = effectiveGamutMargin(input.maximumRichness);
  // Allow 8-bit quantization up to the band's upper bound without ever clamping
  // an out-of-band recipe target down to pass family validation.
  const saturationUpperBound = Math.max(
    targets.saturation,
    input.bandMaximum ?? targets.saturation
  );

  /**
   * @param {string} pigment
   * @param {number} target
   * @param {{
   *   targetCap?: number;
   *   ceiling?: number;
   *   measureContrast?: (text: string, background: string) => number;
   * }} [options]
   * @returns {[number, number]}
   */
  const solve = (pigment, target, options = {}) => {
    const {
      targetCap = Number.POSITIVE_INFINITY,
      ceiling = Number.POSITIVE_INFINITY,
      measureContrast = hkApcaContrast,
    } = options;
    const hue = input.hue(pigment);
    const model = chromaModel(pigment, input);
    const isColored = coloredPigments.has(pigment);
    const chromaCeiling =
      isColored && input.measure === 'chroma' ? Math.min(ceiling, saturationUpperBound) : ceiling;
    const richnessCeiling = isColored
      ? input.measure === 'richness'
        ? Math.min(margin, saturationUpperBound)
        : margin
      : Number.POSITIVE_INFINITY;
    let cap = Math.min(targetCap, chromaCeiling);
    for (let retry = 0; retry <= CEILING_RETRIES; retry += 1) {
      /** @param {number} lightness */
      const chromaAt = (lightness) => Math.min(model(lightness), cap);
      const lightness = solveLightness({
        appearance,
        canvas,
        canvasLightness,
        chromaAt,
        hue: hue ?? 0,
        measureContrast,
        owner,
        pigment,
        target,
      });
      const chroma = chromaAt(lightness);
      const renderedHex = oklchToHex({ C: chroma, L: lightness, h: hue ?? 0 });
      const rendered = hexToOklch(renderedHex);
      const richnessOk =
        !Number.isFinite(richnessCeiling) || gamutRelativeRichness(renderedHex) <= richnessCeiling;
      if (rendered.C <= chromaCeiling && richnessOk) return [lightness, chroma];
      cap = Math.min(cap, chroma) * CEILING_RETRY_FACTOR;
    }
    throw new Error(`${owner} syntax pigment '${pigment}' cannot render under its chroma ceiling.`);
  };

  /** @type {Record<string, [number, number]>} */
  const solved = {};
  const [lead, ...lowerTiers] = hierarchy;
  if (!lead) throw new Error(`${owner} syntax hierarchy has no lead tier.`);
  for (const pigment of lead.pigments) {
    solved[pigment] = solve(pigment, tierTarget(targets, lead.tier, owner));
  }
  const targetCeilings = syntaxChromaCeilings(
    hierarchy,
    (pigment) => renderedChroma(pigment, solved, input),
    input.measure === 'chroma' ? targets.saturation : undefined
  );
  const contractCeilings = syntaxChromaCeilings(
    hierarchy,
    (pigment) => renderedChroma(pigment, solved, input),
    input.measure === 'chroma' ? saturationUpperBound : undefined
  );
  for (const { tier, pigments } of lowerTiers) {
    for (const pigment of pigments) {
      const colored = coloredPigments.has(pigment);
      solved[pigment] = solve(pigment, tierTarget(targets, tier, owner), {
        ceiling: colored ? (contractCeilings.get(pigment) ?? Number.POSITIVE_INFINITY) : Infinity,
        targetCap: colored ? (targetCeilings.get(pigment) ?? Number.POSITIVE_INFINITY) : Infinity,
      });
    }
  }
  solved[plainPigment] = solve(plainPigment, tierTarget(targets, PLAIN_TARGET, owner), {
    measureContrast: apcaContrast,
  });
  return solved;
}

/**
 * The colorfulness ceiling of each pigment in a capped tier: its tier's share
 * of the reference chroma — the most colorful lead pigment's rendered OKLCH
 * chroma for `richness` bands, or the explicit chroma reference for `chroma`
 * bands so narrow-gamut lead hues do not throttle lower tiers.
 * @param {readonly import('./themeDefinition.mjs').SyntaxHierarchyTier[]} hierarchy
 * @param {(pigment: string) => number} leadChromaOf rendered chroma of a lead pigment
 * @param {number} [referenceChroma] explicit chroma reference for `chroma`-measured bands
 * @returns {Map<string, number>}
 */
export function syntaxChromaCeilings(hierarchy, leadChromaOf, referenceChroma) {
  const [lead, ...lowerTiers] = hierarchy;
  if (!lead) return new Map();
  const baseChroma = referenceChroma ?? Math.max(...lead.pigments.map(leadChromaOf));
  return new Map(
    lowerTiers.flatMap(({ pigments, maximumChromaShareOfLead }) =>
      maximumChromaShareOfLead === undefined
        ? []
        : pigments.map((pigment) => [pigment, maximumChromaShareOfLead * baseChroma])
    )
  );
}

/**
 * Chroma as a function of lightness: the saturation model for colored
 * pigments, the authored chroma for neutral ones, both kept inside sRGB.
 * When a `chroma` band declares `maximumRichness`, narrow-gamut hues stop at
 * that matte ceiling instead of clipping toward neon at `GAMUT_MARGIN`.
 * @param {string} pigment
 * @param {{
 *   hue: (pigment: string) => number | null;
 *   targets: SyntaxTargets;
 *   coloredPigments: ReadonlySet<string>;
 *   measure: SaturationMeasure;
 *   maximumRichness?: number;
 * }} input
 * @returns {(lightness: number) => number}
 */
function chromaModel(pigment, { hue: hueOf, targets, coloredPigments, measure, maximumRichness }) {
  const hue = hueOf(pigment);
  if (hue === null) return () => 0;
  /** @param {number} lightness */
  const gamut = (lightness) => GAMUT_MARGIN * maximumSrgbChroma(lightness, hue);
  if (!coloredPigments.has(pigment)) {
    const chroma = targets.chroma[pigment] ?? 0;
    return (lightness) => Math.min(chroma, gamut(lightness));
  }
  const { chromaAt } = SATURATION_MEASURES[measure];
  const margin = effectiveGamutMargin(maximumRichness);
  return (lightness) =>
    Math.min(
      chromaAt(targets.saturation, lightness, hue),
      margin * maximumSrgbChroma(lightness, hue)
    );
}

/**
 * Bisects lightness between the canvas and the far end of the text's
 * direction; APCA contrast rises monotonically along that path.
 * @param {{
 *   appearance: ThemeAppearance;
 *   canvas: string;
 *   canvasLightness: number;
 *   chromaAt: (lightness: number) => number;
 *   hue: number;
 *   measureContrast: (text: string, background: string) => number;
 *   owner: string;
 *   pigment: string;
 *   target: number;
 * }} input
 */
function solveLightness({
  appearance,
  canvas,
  canvasLightness,
  chromaAt,
  hue,
  measureContrast,
  owner,
  pigment,
  target,
}) {
  /** @param {number} lightness */
  const contrast = (lightness) =>
    measureContrast(oklchToHex({ C: chromaAt(lightness), L: lightness, h: hue }), canvas);
  let near = canvasLightness;
  let far = appearance === 'dark' ? 1 : 0;
  if (contrast(far) < target) {
    throw new Error(
      `${owner} syntax pigment '${pigment}' cannot reach APCA Lc ${target} against its canvas.`
    );
  }
  for (let index = 0; index < LIGHTNESS_ITERATIONS; index += 1) {
    const middle = (near + far) / 2;
    if (contrast(middle) >= target) far = middle;
    else near = middle;
  }
  return far;
}

/**
 * @param {SyntaxTargets} targets
 * @param {string} tier
 * @param {string} owner
 */
function tierTarget(targets, tier, owner) {
  const target = targets.contrast[tier];
  if (target === undefined) throw new Error(`${owner} has no syntax contrast target '${tier}'.`);
  return target;
}

/**
 * @param {string} pigment
 * @param {Record<string, [number, number]>} solved
 * @param {{ hue: (pigment: string) => number | null }} input
 */
function renderedChroma(pigment, solved, input) {
  const [lightness, chroma] = /** @type {[number, number]} */ (solved[pigment]);
  return hexToOklch(oklchToHex({ C: chroma, L: lightness, h: input.hue(pigment) ?? 0 })).C;
}
