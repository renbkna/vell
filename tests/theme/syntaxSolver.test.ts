import { expect, test } from 'bun:test';

import {
  apcaContrast,
  cam16Colorfulness,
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
    maximumColorfulnessShareOfLead: 0.8,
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
  saturation: number,
  maximumRichness?: number,
  bandMaximum?: number
) {
  const solved = solveSyntaxPigments({
    appearance,
    bandMaximum,
    canvas,
    coloredPigments: new Set(['syntax:control', 'syntax:function', 'syntax:data', 'syntax:string']),
    hierarchy,
    hue: (pigment) => hues[pigment] ?? null,
    maximumRichness,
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
    const colors = solve(canvas, appearance, appearance === 'dark' ? 68 : 48, 0.88);
    for (const [pigment, color] of Object.entries(colors)) {
      const actual =
        pigment === 'syntax:variable' ? apcaContrast(color, canvas) : hkApcaContrast(color, canvas);
      expect(Math.abs(actual - contrast[tierOf(pigment)])).toBeLessThan(0.5);
    }
  }
});

test('lower tiers cap perceptual colorfulness M at their share of the saturation target', () => {
  const canvas = '#010004';
  const colors = solve(canvas, 'dark', 68, 0.88);
  const ceiling = 0.8 * 68;
  // Support pigments stay under 80% of the lead colorfulness M without a gamut-capped blue lead throttling them.
  for (const pigment of ['syntax:data', 'syntax:string']) {
    const m = cam16Colorfulness(colors[pigment]!, canvas);
    expect(m).toBeLessThanOrEqual(ceiling);
    expect(m).toBeGreaterThan(0.95 * ceiling);
  }
  expect(cam16Colorfulness(colors['syntax:control']!, canvas)).toBeCloseTo(68, 0);
});

test('narrow-gamut hues stay inside sRGB and respect GAMUT_MARGIN even without maximumRichness', () => {
  // High colorfulness M on rose and blue hues hits the sRGB margin; 8-bit quantization must stay within GAMUT_MARGIN.
  const canvas = '#1E1C29';
  const colors = solve(canvas, 'dark', 95);
  for (const pigment of ['syntax:control', 'syntax:function']) {
    const hex = colors[pigment]!;
    const rendered = hexToOklch(hex);
    expect(rendered.C).toBeLessThanOrEqual(
      GAMUT_MARGIN * maximumSrgbChroma(rendered.L, rendered.h)
    );
  }
});

test('maximumRichness caps narrow-gamut hues at a matte ceiling instead of neon gamut edge', () => {
  const uncapped = solve('#040408', 'dark', 60);
  const matte = solve('#040408', 'dark', 60, 0.84);
  expect(gamutRelativeRichness(uncapped['syntax:function']!)).toBeGreaterThan(0.9);
  expect(gamutRelativeRichness(matte['syntax:function']!)).toBeLessThanOrEqual(0.84);
  expect(gamutRelativeRichness(matte['syntax:function']!)).toBeGreaterThan(0.8);
});

test('8-bit quantization never pushes rendered colorfulness M past bandMaximum', () => {
  const canvas = '#010004';
  const colors = solve(canvas, 'dark', 72, 0.9, 72);
  expect(cam16Colorfulness(colors['syntax:control']!, canvas)).toBeLessThanOrEqual(72);
});

test('an unreachable contrast target fails with the pigment named', () => {
  expect(() => solve('#AAAAAA', 'dark', 40)).toThrow(
    "Fixture syntax pigment 'syntax:control' cannot reach APCA Lc 55.5 against its canvas."
  );
});
