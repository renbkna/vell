import { expect, test } from 'bun:test';

import {
  apcaContrast,
  gamutRelativeRichness,
  hexToOklch,
  hkApcaContrast,
  maximumSrgbChroma,
  oklchToHex,
} from '../../scripts/colorScience.mjs';
import { GAMUT_MARGIN, solveSyntaxPigments } from '../../scripts/syntaxSolver.mjs';

const hierarchy = [
  { tier: 'lead', pigments: ['syntax:control', 'syntax:function'], minimumStepOverNext: 4 },
  {
    tier: 'support',
    pigments: ['syntax:data', 'syntax:string'],
    minimumStepOverNext: 6,
    maximumChromaShareOfLead: 0.8,
  },
  { tier: 'quiet', pigments: ['syntax:comment'] },
];
const hues: Record<string, number> = {
  'syntax:control': 322,
  'syntax:function': 262,
  'syntax:data': 342,
  'syntax:string': 146,
  'syntax:comment': 301,
  'syntax:variable': 306,
};
const contrast = { lead: 55.5, support: 49.5, quiet: 35, plain: 77 };

function solve(
  canvas: string,
  appearance: 'dark' | 'light',
  measure: 'chroma' | 'richness',
  saturation: number,
  maximumRichness?: number
) {
  const solved = solveSyntaxPigments({
    appearance,
    canvas,
    coloredPigments: new Set(['syntax:control', 'syntax:function', 'syntax:data', 'syntax:string']),
    hierarchy,
    hue: (pigment) => hues[pigment] ?? null,
    maximumRichness,
    measure,
    owner: 'Fixture',
    plainPigment: 'syntax:variable',
    targets: {
      saturation,
      contrast,
      chroma: { 'syntax:comment': 0.05, 'syntax:variable': 0.02 },
    },
  });
  return Object.fromEntries(
    Object.entries(solved).map(([pigment, [L, C]]) => [
      pigment,
      oklchToHex({ L, C, h: hues[pigment] ?? 0 }),
    ])
  ) as Record<string, string>;
}

const tierOf = (pigment: string) =>
  pigment === 'syntax:variable'
    ? 'plain'
    : (hierarchy.find(({ pigments }) => pigments.includes(pigment))!.tier as keyof typeof contrast);

test('solved syntax colors meet their H-K APCA targets and plain text meets standard APCA', () => {
  for (const [canvas, appearance] of [
    ['#010004', 'dark'],
    ['#F6F4FD', 'light'],
  ] as const) {
    const colors = solve(canvas, appearance, 'richness', 0.88);
    for (const [pigment, color] of Object.entries(colors)) {
      const actual =
        pigment === 'syntax:variable' ? apcaContrast(color, canvas) : hkApcaContrast(color, canvas);
      expect(Math.abs(actual - contrast[tierOf(pigment)])).toBeLessThan(0.5);
    }
  }
});

test('capped pigments render at most their share of the most colorful lead', () => {
  const colors = solve('#010004', 'dark', 'richness', 0.88);
  const chroma = (pigment: string) => hexToOklch(colors[pigment]!).C;
  const ceiling = 0.8 * Math.max(chroma('syntax:control'), chroma('syntax:function'));
  // Support pigments stay under the lead chroma ceiling; rose hits the ceiling while green stops at band richness.
  for (const pigment of ['syntax:data', 'syntax:string']) {
    expect(chroma(pigment)).toBeLessThanOrEqual(ceiling);
  }
  expect(chroma('syntax:data')).toBeGreaterThan(0.95 * ceiling);
  expect(gamutRelativeRichness(colors['syntax:string']!)).toBeCloseTo(0.88, 1);
  expect(gamutRelativeRichness(colors['syntax:control']!)).toBeCloseTo(0.88, 1);
});

test('the chroma measure never pushes a pigment outside sRGB', () => {
  // Blue at pastel lightness cannot hold 0.2 chroma; the solver keeps it inside the gamut.
  const colors = solve('#1E1C29', 'dark', 'chroma', 0.2);
  expect(hexToOklch(colors['syntax:function']!).C).toBeLessThan(0.2);
});

test('maximumRichness caps narrow-gamut chroma hues at a matte ceiling instead of neon gamut edge', () => {
  const uncapped = solve('#07070B', 'dark', 'chroma', 0.17);
  const matte = solve('#07070B', 'dark', 'chroma', 0.17, 0.84);
  expect(gamutRelativeRichness(uncapped['syntax:function']!)).toBeGreaterThan(0.9);
  expect(gamutRelativeRichness(matte['syntax:function']!)).toBeLessThanOrEqual(0.84);
  expect(gamutRelativeRichness(matte['syntax:function']!)).toBeGreaterThan(0.8);
});

test('chroma bands derive lower-tier ceilings from the saturation target, not a gamut-capped lead', () => {
  // Even when every lead hue is narrow-gamut blue (h=254, matte-capped ~0.13),
  // support hues still reach 80% of the 0.18 saturation target (0.144).
  const narrowLeadHues: Record<string, number> = { ...hues, 'syntax:control': 254 };
  const solved = solveSyntaxPigments({
    appearance: 'dark',
    canvas: '#07070B',
    coloredPigments: new Set(['syntax:control', 'syntax:function', 'syntax:data', 'syntax:string']),
    hierarchy,
    hue: (pigment) => narrowLeadHues[pigment] ?? null,
    maximumRichness: 0.84,
    measure: 'chroma',
    owner: 'Fixture',
    plainPigment: 'syntax:variable',
    targets: {
      saturation: 0.18,
      contrast: { lead: 48.8, support: 45.4, quiet: 32, plain: 73 },
      chroma: { 'syntax:comment': 0.05, 'syntax:variable': 0.02 },
    },
  });
  const leadHex = oklchToHex({
    L: solved['syntax:control']![0],
    C: solved['syntax:control']![1],
    h: 254,
  });
  const dataHex = oklchToHex({
    L: solved['syntax:data']![0],
    C: solved['syntax:data']![1],
    h: 342,
  });
  const leadChroma = hexToOklch(leadHex).C;
  const dataChroma = hexToOklch(dataHex).C;
  expect(leadChroma).toBeLessThan(0.18);
  expect(dataChroma).toBeGreaterThan(0.8 * leadChroma);
  expect(dataChroma).toBeGreaterThan(0.14);
  expect(dataChroma).toBeLessThanOrEqual(0.8 * 0.18);
});

test('the chroma measure keeps quantized pigments within GAMUT_MARGIN even without maximumRichness', () => {
  // High chroma on a rose hue hits the gamut margin; 8-bit quantization must not push rendered C past it.
  const solved = solveSyntaxPigments({
    appearance: 'dark',
    canvas: '#1E1C29',
    coloredPigments: new Set(['syntax:control', 'syntax:data']),
    hierarchy: [
      { tier: 'lead', pigments: ['syntax:control'], minimumStepOverNext: 3 },
      { tier: 'support', pigments: ['syntax:data'], maximumChromaShareOfLead: 0.8 },
    ],
    hue: () => 0,
    measure: 'chroma',
    owner: 'Fixture',
    plainPigment: 'syntax:variable',
    targets: {
      saturation: 0.28,
      contrast: { lead: 55, support: 45, plain: 85 },
      chroma: { 'syntax:variable': 0.01 },
    },
  });
  const hex = oklchToHex({
    L: solved['syntax:control']![0],
    C: solved['syntax:control']![1],
    h: 0,
  });
  const rendered = hexToOklch(hex);
  expect(rendered.C).toBeLessThanOrEqual(GAMUT_MARGIN * maximumSrgbChroma(rendered.L, rendered.h));
});

test('the richness measure never lets 8-bit quantization exceed bandMaximum', () => {
  const solved = solveSyntaxPigments({
    appearance: 'dark',
    bandMaximum: 0.9,
    canvas: '#010004',
    coloredPigments: new Set(['syntax:control', 'syntax:data']),
    hierarchy: [
      { tier: 'lead', pigments: ['syntax:control'], minimumStepOverNext: 3 },
      { tier: 'support', pigments: ['syntax:data'], maximumChromaShareOfLead: 0.8 },
    ],
    hue: () => 0,
    measure: 'richness',
    owner: 'Fixture',
    plainPigment: 'syntax:variable',
    targets: {
      saturation: 0.9,
      contrast: { lead: 55, support: 45, plain: 85 },
      chroma: { 'syntax:variable': 0.01 },
    },
  });
  const hex = oklchToHex({
    L: solved['syntax:control']![0],
    C: solved['syntax:control']![1],
    h: 0,
  });
  expect(gamutRelativeRichness(hex)).toBeLessThanOrEqual(0.9);
});

test('an unreachable contrast target fails with the pigment named', () => {
  expect(() => solve('#AAAAAA', 'dark', 'richness', 0.5)).toThrow(
    "Fixture syntax pigment 'syntax:control' cannot reach APCA Lc 55.5 against its canvas."
  );
});
