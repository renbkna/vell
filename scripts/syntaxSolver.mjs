// @ts-check

import {
  cam16Colorfulness,
  cam16ColorfulnessAtOklch,
  gamutRelativeRichness,
  hexToOklch,
  maximumSrgbChroma,
  oklchToHex,
  signedApcaContrast,
  signedHkApcaContrast,
} from './colorScience.mjs';

/**
 * Syntax colors are derived, not authored. A recipe states an APCA contrast
 * target for each syntax tier (CAM16 + Hellwig 2022 H-K compensated) and for
 * plain text (standard APCA-W3), a perceptual colorfulness level in CAM16 M,
 * and the OKLCH chroma of its near-neutral pigments. The solver finds the OKLCH
 * lightness and chroma at each pigment's family hue that meet its prominence
 * and colorfulness targets, capped by its tier's colorfulness ceiling and matte
 * sRGB gamut margin so 8-bit encoding never pushes a pigment over it.
 *
 * @typedef {{
 *   saturation: number;
 *   contrast: Record<string, number>;
 *   chroma: Record<string, number>;
 * }} SyntaxTargets
 * @typedef {import('./themeDefinition.mjs').SaturationBand} SaturationBand
 * @typedef {import('./themeDefinition.mjs').SyntaxHierarchyTier} SyntaxHierarchyTier
 * @typedef {import('./themeDefinition.mjs').ThemeAppearance} ThemeAppearance
 */

/** Colored pigments stay this far inside sRGB so encoding never clips them. */
export const GAMUT_MARGIN = 0.97;
const LIGHTNESS_ITERATIONS = 32;
const COLORFULNESS_ITERATIONS = 20;
/** Each retry lowers a capped pigment's target colorfulness by 0.5% until it renders under ceiling. */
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
 * Evaluates one rendered colored syntax pigment against its CAM16 colorfulness
 * band and optional tier ceiling, returning its measured `M` and effective
 * `[minimum, maximum]` bounds.
 * @param {string} renderedHex
 * @param {string} canvas
 * @param {SaturationBand} band
 * @param {number} [ceiling] tier colorfulness ceiling in CAM16 M
 */
export function evaluateSyntaxSaturationBand(
  renderedHex,
  canvas,
  band,
  ceiling = Number.POSITIVE_INFINITY
) {
  const value = cam16Colorfulness(renderedHex, canvas);
  const oklch = hexToOklch(renderedHex);
  const gamutMargin = effectiveGamutMargin(band.maximumRichness);
  const gamutBound = Number.isFinite(oklch.h)
    ? cam16ColorfulnessAtOklch(
        { C: gamutMargin * maximumSrgbChroma(oklch.L, oklch.h), L: oklch.L, h: oklch.h },
        canvas
      )
    : Number.POSITIVE_INFINITY;
  const maximum = Math.min(band.maximum, ceiling, gamutBound);
  return {
    gamutBound,
    maximum,
    minimum: (maximum * band.minimum) / band.maximum,
    value,
  };
}

/**
 * The CAM16 colorfulness ceiling of each pigment in a capped tier: its tier's
 * share of the reference colorfulness `M`.
 * @param {readonly SyntaxHierarchyTier[]} hierarchy
 * @param {number} referenceColorfulness
 * @returns {Map<string, number>}
 */
export function syntaxColorfulnessCeilings(hierarchy, referenceColorfulness) {
  const [lead, ...lowerTiers] = hierarchy;
  if (!lead) return new Map();
  return new Map(
    lowerTiers.flatMap(({ pigments, maximumColorfulnessShareOfLead }) =>
      maximumColorfulnessShareOfLead === undefined
        ? []
        : pigments.map((pigment) => [
            pigment,
            maximumColorfulnessShareOfLead * referenceColorfulness,
          ])
    )
  );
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
 *   band?: SaturationBand;
 *   owner: string;
 * }} input
 * @returns {Record<string, [number, number]>}
 */
export function solveSyntaxPigments(input) {
  const { band, canvas, appearance, targets, hierarchy, plainPigment, coloredPigments, owner } =
    input;
  const canvasLightness = hexToOklch(canvas).L;
  const margin = effectiveGamutMargin(band?.maximumRichness);
  const inBand =
    band !== undefined && targets.saturation >= band.minimum && targets.saturation <= band.maximum;

  /**
   * @param {string} pigment
   * @param {number} target
   * @param {{
   *   targetM?: number;
   *   tierCeilingM?: number;
   *   bandCeilingM?: number;
   *   measureSignedContrast?: (text: string, background: string) => number;
   * }} [options]
   * @returns {[number, number]}
   */
  const solve = (pigment, target, options = {}) => {
    const {
      targetM = targets.saturation,
      tierCeilingM = Number.POSITIVE_INFINITY,
      bandCeilingM = Number.POSITIVE_INFINITY,
      measureSignedContrast = signedHkApcaContrast,
    } = options;
    const hue = input.hue(pigment);
    const isColored = coloredPigments.has(pigment);
    // Out-of-band recipes keep their authored target so family validation
    // rejects drift rather than seeing a silently clamped palette.
    const strictUpperM = isColored
      ? Math.min(tierCeilingM, inBand && band ? band.maximum : Number.POSITIVE_INFINITY)
      : Number.POSITIVE_INFINITY;

    let capM = Math.min(targetM, strictUpperM);
    let gamutCap = margin;
    let relaxedTierCap = false;
    for (let retry = 0; retry <= CEILING_RETRIES; retry += 1) {
      const chromaAt = buildChromaModel({
        canvas,
        capM,
        colored: isColored,
        gamutCap,
        hue,
        pigment,
        targets,
      });
      const lightness = solveLightness({
        appearance,
        canvas,
        canvasLightness,
        chromaAt,
        hue: hue ?? Number.NaN,
        measureSignedContrast,
        owner,
        pigment,
        target,
      });
      const chroma = chromaAt(lightness);
      if (!isColored) return [lightness, chroma];
      const renderedHex = oklchToHex({ C: chroma, L: lightness, h: hue ?? Number.NaN });
      const richnessOk = gamutRelativeRichness(renderedHex) <= margin;
      if (band === undefined) {
        const renderedM = cam16Colorfulness(renderedHex, canvas);
        if (richnessOk && renderedM <= strictUpperM) return [lightness, chroma];
        if (!richnessOk) gamutCap *= CEILING_RETRY_FACTOR;
        if (renderedM > strictUpperM) capM *= CEILING_RETRY_FACTOR;
        continue;
      }

      const evaluated = evaluateSyntaxSaturationBand(renderedHex, canvas, band, bandCeilingM);
      const upperBoundM = inBand ? evaluated.maximum : evaluated.gamutBound;
      const upperCeilingM = relaxedTierCap ? upperBoundM : Math.min(strictUpperM, upperBoundM);
      const upperOk = evaluated.value <= upperCeilingM;
      const floorOk = !inBand || evaluated.value >= evaluated.minimum;
      if (richnessOk && upperOk && floorOk) return [lightness, chroma];
      if (!richnessOk || !upperOk) {
        if (!richnessOk) gamutCap *= CEILING_RETRY_FACTOR;
        if (!upperOk) capM *= CEILING_RETRY_FACTOR;
      } else {
        // When targets.saturation sits at band.minimum, 8-bit quantization can
        // round just below the band floor; nudge upward inside the band.
        relaxedTierCap = true;
        capM /= CEILING_RETRY_FACTOR;
      }
    }
    throw new Error(
      `${owner} syntax pigment '${pigment}' cannot render under its colorfulness ceiling.`
    );
  };

  /** @type {Record<string, [number, number]>} */
  const solved = {};
  const [lead, ...lowerTiers] = hierarchy;
  if (!lead) throw new Error(`${owner} syntax hierarchy has no lead tier.`);
  for (const pigment of lead.pigments) {
    solved[pigment] = solve(pigment, tierTarget(targets, lead.tier, owner));
  }
  const targetCeilings = syntaxColorfulnessCeilings(hierarchy, targets.saturation);
  const bandCeilings =
    band === undefined ? new Map() : syntaxColorfulnessCeilings(hierarchy, band.maximum);
  for (const { tier, pigments } of lowerTiers) {
    for (const pigment of pigments) {
      const colored = coloredPigments.has(pigment);
      const tierCeiling = targetCeilings.get(pigment);
      solved[pigment] = solve(pigment, tierTarget(targets, tier, owner), {
        bandCeilingM: colored ? (bandCeilings.get(pigment) ?? Number.POSITIVE_INFINITY) : Infinity,
        targetM: colored ? (tierCeiling ?? targets.saturation) : 0,
        tierCeilingM: colored ? (tierCeiling ?? Number.POSITIVE_INFINITY) : Infinity,
      });
    }
  }
  solved[plainPigment] = solve(plainPigment, tierTarget(targets, PLAIN_TARGET, owner), {
    measureSignedContrast: signedApcaContrast,
  });
  return solved;
}

/**
 * OKLCH chroma as a function of lightness: finds the chroma delivering `capM`
 * in CAM16 colorfulness for colored pigments, or the authored chroma for
 * neutral ones, both kept inside sRGB.
 * @param {{
 *   canvas: string;
 *   capM: number;
 *   colored: boolean;
 *   gamutCap: number;
 *   hue: number | null;
 *   pigment: string;
 *   targets: SyntaxTargets;
 * }} input
 * @returns {(lightness: number) => number}
 */
function buildChromaModel({ canvas, capM, colored, gamutCap, hue, pigment, targets }) {
  if (hue === null) return () => 0;
  if (!colored) {
    const chroma = targets.chroma[pigment] ?? 0;
    return (lightness) => Math.min(chroma, GAMUT_MARGIN * maximumSrgbChroma(lightness, hue));
  }
  return (lightness) => {
    const maxC = gamutCap * maximumSrgbChroma(lightness, hue);
    if (maxC <= 0 || capM <= 0) return 0;
    if (cam16ColorfulnessAtOklch({ C: maxC, L: lightness, h: hue }, canvas) <= capM) {
      return maxC;
    }
    let lower = 0;
    let upper = maxC;
    for (let index = 0; index < COLORFULNESS_ITERATIONS; index += 1) {
      const middle = (lower + upper) / 2;
      if (cam16ColorfulnessAtOklch({ C: middle, L: lightness, h: hue }, canvas) >= capM) {
        upper = middle;
      } else {
        lower = middle;
      }
    }
    return upper;
  };
}

/**
 * Bisects lightness between the canvas and the far end of the text's
 * direction; directed signed APCA contrast rises monotonically in the target
 * polarity (wrong-polarity candidates evaluate <= 0).
 * @param {{
 *   appearance: ThemeAppearance;
 *   canvas: string;
 *   canvasLightness: number;
 *   chromaAt: (lightness: number) => number;
 *   hue: number;
 *   measureSignedContrast: (text: string, background: string) => number;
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
  measureSignedContrast,
  owner,
  pigment,
  target,
}) {
  const polaritySign = appearance === 'dark' ? -1 : 1;
  /** @param {number} lightness */
  const contrast = (lightness) =>
    polaritySign *
    measureSignedContrast(oklchToHex({ C: chromaAt(lightness), L: lightness, h: hue }), canvas);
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
