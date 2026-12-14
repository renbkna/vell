import {
  SOURCE_THEMES,
  sourceTheme,
  THEME_REPOSITORY,
  VSCODE_PROJECTION,
} from '../support/themes.js';
import { expect, test } from 'bun:test';

import { contrastRatio, hexToOklch, hueDistance } from '../../scripts/colorScience.mjs';
import { opaqueHex } from '../../scripts/colorUtils.mjs';
import { themeColor } from '../../scripts/themeDefinition.mjs';
import { buildVscodeTheme } from '../../scripts/vscodeThemes.mjs';
import { buildZedThemeFamily } from '../../scripts/zedTheme.mjs';

test('Indigo and Iris share the ink recipe and neutral surfaces with distinct accents and syntax', () => {
  const { recipes, themes } = THEME_REPOSITORY;
  expect([...themes.keys()]).toEqual([
    'tyrian-indigo',
    'tyrian-iris',
    'tyrian-pastel',
    'tyrian-dawn',
  ]);
  const indigo = themes.get('tyrian-indigo')!;
  const iris = themes.get('tyrian-iris')!;
  expect(recipes.get('tyrian-iris')).toBe(recipes.get('tyrian-indigo'));
  for (const role of [
    'surface.canvas',
    'surface.chrome',
    'surface.sidebar',
    'surface.raised',
    'text.primary',
    'border.default',
  ]) {
    expect(iris.ui[role]).toBe(indigo.ui[role]);
  }
  expect(iris.ui['accent.primary']).toBe('#8159CF');
  expect(iris.ui['selection.row']).toBe('#2B194B');
  // The accent alone disappears in ordinary code. Keep the whole syntax
  // palette distinct when both editors show the same unselected file.
  const colors = {
    control: '#D074D0',
    function: '#A482EF',
    type: '#6B8EDA',
    data: '#D27495',
    string: '#5DA15D',
    literal: '#D47D45',
  };
  for (const [role, color] of Object.entries(colors)) {
    expect(iris.syntax[role]).toBe(color);
    expect(iris.syntax[role]).not.toBe(indigo.syntax[role]);
  }
  for (const role of ['ansi.blue', 'ansi.magenta', 'ansi.yellow', 'ansi.green', 'ansi.cyan']) {
    expect(iris.terminal[role]).not.toBe(indigo.terminal[role]);
  }
  expect(new Set([...themes.values()].map((theme) => theme.ui['surface.canvas'])).size).toBe(3);
});

test('rendered semantic hues remain within each theme’s declared limits after quantization', () => {
  const { definition, themes } = THEME_REPOSITORY;
  const { semanticHues } = definition.familyContract;
  expect(Object.keys(semanticHues)).toEqual([
    'ui:accent.primary',
    'syntax:control',
    'syntax:function',
    'syntax:type',
    'syntax:data',
    'syntax:string',
    'syntax:literal',
  ]);
  for (const [slug, entry] of definition.catalog) {
    for (const [role, reference] of Object.entries(semanticHues)) {
      const rendered = hexToOklch(themeColor(themes.get(slug)!, role));
      expect(hueDistance(reference, rendered.h)).toBeLessThan(entry.maximumSemanticHueDistance);
    }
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
    } else if (theme === themes.get('tyrian-iris')) {
      expect(search).toBe('#8159CF70');
      expect(theme.ui['search.match.passive']).toBe('#8159CF3D');
      expect(colors['editor.lineHighlightBorder']).toBe('#252731');
      expect(colors['tab.activeBorderTop']).toBe('#8159CF');
      expect(colors['list.activeSelectionBackground']).toBe('#2B194B');
    } else {
      expect(search.slice(0, 7)).not.toBe(selection.slice(0, 7));
      expect(colors['editor.lineHighlightBorder']).toBeUndefined();
      expect(colors['tab.activeBorderTop']).toBeUndefined();
    }
    expect(colors['tab.activeBorder']).toBe(theme.ui['accent.primary']);
  }
});
