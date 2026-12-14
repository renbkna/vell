import {
  SOURCE_THEMES,
  sourceTheme,
  THEME_REPOSITORY,
  VSCODE_PROJECTION,
} from '../support/themes.js';
import { expect, test } from 'bun:test';

import { contrastRatio, hexToOklch, hueDistance } from '../../scripts/colorScience.mjs';
import { opaqueHex } from '../../scripts/colorUtils.mjs';
import { meanSemanticColorfulness, readSourceTheme } from '../../scripts/themeSources.mjs';
import { themeColor } from '../../scripts/themeDefinition.mjs';
import { buildVscodeTheme } from '../../scripts/vscodeThemes.mjs';
import { buildZedThemeFamily } from '../../scripts/zedTheme.mjs';

test('the family has five palettes with distinct canvases', () => {
  expect(SOURCE_THEMES.map(({ slug }) => slug)).toEqual([
    'tyrian-nocturne',
    'tyrian-indigo',
    'tyrian-night',
    'tyrian-pastel',
    'tyrian-dawn',
  ]);

  const themes = SOURCE_THEMES.map((source) => sourceTheme(source));
  expect(new Set(themes.map((theme) => themeColor(theme, 'ui:surface.canvas'))).size).toBe(
    themes.length
  );
});

test('the family contract fixes hue identity and proves each declared energy tier', () => {
  const repository = THEME_REPOSITORY;
  const family = repository.definition.familyContract;
  expect(family.canonical).toBe('tyrian-nocturne');
  expect(family.energyLine.hueProfile).toBe('core');
  expect(
    Object.values(family.energyLine.variants).every((variant) => !('hueProfile' in variant))
  ).toBe(true);
  expect(family.semanticPigments).toEqual([
    'ui:accent.primary',
    'syntax:control',
    'syntax:function',
    'syntax:type',
    'syntax:data',
    'syntax:string',
    'syntax:literal',
  ]);
  const themes = Object.fromEntries(
    repository.sources.map((source) => [source.slug, readSourceTheme(source, repository)])
  );
  const semanticColors = (slug: string) => {
    const theme = themes[slug];
    return family.semanticPigments.map((pigment) => themeColor(theme, pigment));
  };
  // The loader bounds the contract hues; the rendered branch colors must stay inside the
  // same limit. (Energy variants share the canonical hue profile, and their rendered hue
  // drifts with 8-bit quantization at low chroma, so rendered hue cannot prove them.)
  const canonicalHues = semanticColors(family.canonical).map((color) => hexToOklch(color).h);
  for (const [slug, branch] of Object.entries(family.branches)) {
    const hueDistances = semanticColors(slug).map((color, index) =>
      hueDistance(canonicalHues[index], hexToOklch(color).h)
    );
    expect(Math.max(...hueDistances)).toBeLessThan(branch.maximumSemanticHueDistance);
  }

  // The loader enforces the band and canvas order; mean semantic CAM16 colorfulness must follow it.
  const energyOrder = family.energyLine.canvasLightnessOrder;
  for (const [index, lighter] of energyOrder.slice(1).entries()) {
    expect(meanSemanticColorfulness(themes[lighter]!, family.semanticPigments)).toBeLessThan(
      meanSemanticColorfulness(themes[energyOrder[index]!]!, family.semanticPigments)
    );
  }
});

test('VS Code status and validation foregrounds bind to primary text', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const primary = theme.ui['text.primary'];
    expect(theme.vscode['chrome.statusBar.offlineForeground']).toBe(primary);
    const vscode = buildVscodeTheme(theme, VSCODE_PROJECTION).colors;
    for (const key of [
      'statusBarItem.offlineForeground',
      'inputValidation.errorForeground',
      'inputValidation.infoForeground',
      'inputValidation.warningForeground',
    ]) {
      expect(vscode[key]).toBe(primary);
    }
  }
});

test('VS Code placeholders, Peek descriptions and inlay hints meet the text floor on their surfaces', () => {
  for (const themeSource of SOURCE_THEMES) {
    const colors = buildVscodeTheme(sourceTheme(themeSource), VSCODE_PROJECTION).colors;
    for (const [foregroundKey, backgroundKey] of [
      ['input.placeholderForeground', 'input.background'],
      ['inlineChatInput.placeholderForeground', 'inlineChatInput.background'],
      ['peekViewTitleDescription.foreground', 'peekViewTitle.background'],
      ['editorInlayHint.foreground', 'editorInlayHint.background'],
      ['editorInlayHint.parameterForeground', 'editorInlayHint.parameterBackground'],
      ['editorInlayHint.typeForeground', 'editorInlayHint.typeBackground'],
    ] as const) {
      const background = opaqueHex(colors[backgroundKey]!, colors['editor.background']);
      const foreground = opaqueHex(colors[foregroundKey]!, background);
      expect(contrastRatio(foreground, background)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('all editor projections share the current semantic bindings', () => {
  const family = buildZedThemeFamily() as {
    themes: Array<{
      name: string;
      style: { syntax: Record<string, { color: string; font_style?: string }> };
    }>;
  };
  const projections = SOURCE_THEMES.map((source) => {
    const theme = sourceTheme(source);
    const zed = family.themes.find(({ name }) => name === theme.name)!;
    return { theme, zed, vscode: buildVscodeTheme(theme, VSCODE_PROJECTION) };
  });
  const grammarColor = (theme: ReturnType<typeof buildVscodeTheme>, scope: string) =>
    theme.tokenColors.find((token) => token.scope.includes(scope))!.settings.foreground;

  for (const { zed, vscode, theme } of projections) {
    expect(zed.style.syntax.link_uri.color).not.toBe(zed.style.syntax.type.color);
    expect(grammarColor(vscode, 'markup.underline.link')).toBe(themeColor(theme, 'syntax:file'));
    const literal = themeColor(theme, 'syntax:literal');
    const secondary = themeColor(theme, 'ui:text.secondary');
    const control = themeColor(theme, 'syntax:control');
    const declaration = themeColor(theme, 'syntax:declaration');
    for (const capture of ['constant.builtin', 'boolean', 'number', 'string.regex']) {
      expect(zed.style.syntax[capture]!.color).toBe(literal);
    }
    for (const scope of ['constant.language', 'constant.numeric', 'string.regexp']) {
      expect(grammarColor(vscode, scope)).toBe(literal);
    }
    expect(zed.style.syntax.operator.color).toBe(secondary);
    expect(grammarColor(vscode, 'keyword.operator')).toBe(secondary);
    expect(zed.style.syntax['keyword.control']!.color).toBe(control);
    expect(zed.style.syntax['keyword.control']!.font_style).toBe('italic');
    expect(grammarColor(vscode, 'keyword.control')).toBe(control);
    expect(
      vscode.tokenColors.find((token) => token.scope.includes('keyword.control'))!.settings
        .fontStyle
    ).toBe('italic');
    expect(zed.style.syntax.keyword.color).toBe(declaration);
    for (const scope of ['keyword', 'keyword.control.import', 'keyword.operator.expression']) {
      expect(grammarColor(vscode, scope)).toBe(declaration);
    }
    expect(grammarColor(vscode, 'variable.other.constant')).toBe(
      themeColor(theme, 'syntax:variable')
    );
    // One role per concept across both editors.
    const parity: Array<[string, string, string]> = [
      ['keyword.control.directive', 'preproc', 'syntax:declaration'],
      ['support.type.property-name.json', 'property.json_key', 'syntax:variable'],
      ['string.other.link', 'link_text', 'syntax:file'],
      ['entity.name.namespace', 'namespace', 'ui:text.secondary'],
      ['meta.decorator', 'function.decorator', 'syntax:type'],
    ];
    for (const [scope, capture, role] of parity) {
      expect(grammarColor(vscode, scope)).toBe(themeColor(theme, role));
      expect(zed.style.syntax[capture]!.color).toBe(themeColor(theme, role));
    }
  }
});

test('the two dark palettes and the white counterpart keep their design anchors', () => {
  const { themes } = THEME_REPOSITORY;
  const indigo = themes.get('tyrian-indigo')!;
  expect(indigo.ui['surface.canvas']).toBe('#040408');
  expect(indigo.ui['text.primary']).toBe('#E3E3E9');
  expect(indigo.ui['accent.focus']).toBe('#4F6ADB');
  expect(indigo.ui['link.primary']).toBe('#56A3E8');
  expect(indigo.ui['accent.cursor']).toBe('#648BEF');
  expect(themes.get('tyrian-dawn')!.ui['surface.canvas']).toBe('#FFFFFF');
  for (const theme of themes.values()) {
    const search = theme.ui['search.match.active']!;
    const selection = theme.ui['selection.primary']!;
    const colors = buildVscodeTheme(theme, VSCODE_PROJECTION).colors;
    if (theme === indigo) {
      expect(search).toBe('#4F6ADB70');
      expect(theme.ui['search.match.passive']).toBe('#4F6ADB3D');
      expect(colors['editor.lineHighlightBorder']).toBe('#252731');
      expect(colors['tab.activeBorderTop']).toBe('#4F6ADB');
      expect(colors['list.activeSelectionBackground']).toBe('#1A1F50');
    } else {
      expect(search.slice(0, 7)).not.toBe(selection.slice(0, 7));
      expect(colors['editor.lineHighlightBorder']).toBeUndefined();
      expect(colors['tab.activeBorderTop']).toBeUndefined();
    }
    expect(colors['tab.activeBorder']).toBe(theme.ui['accent.primary']);
  }
});
