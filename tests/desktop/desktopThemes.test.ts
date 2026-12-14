import { loadThemeRepository } from '../../scripts/themeSources.mjs';
import { readSourceData, writeSourceData } from '../support/sourceData.js';
import { SOURCE_THEMES, sourceTheme } from '../support/themes.js';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { apcaContrast, contrastRatio, hexToOklch } from '../../scripts/colorScience.mjs';
import { opaqueHex, opaqueHexDigits, parseHexColor } from '../../scripts/colorUtils.mjs';
import {
  buildDesktopThemeAssets,
  caelestiaFlavour,
  kdeThemeId,
} from '../../scripts/desktopThemes.mjs';
import { themeColor } from '../../scripts/themeDefinition.mjs';
import { flattenCssFile, UNION_SOURCE_ENTRY } from '../../scripts/union/flattenCss.mjs';
import { GENERATED_FORBIDDEN_TEXT } from '../../scripts/union/lintUnionCss.mjs';

type ThemeDefinition = import('../../scripts/themeDefinition.mjs').ThemeDefinition;

const assets = new Map(buildDesktopThemeAssets().map((asset) => [asset.path, asset.content]));
const UNION_STATIC_TEMPLATE = flattenCssFile(UNION_SOURCE_ENTRY).replace(
  /\/\*[\s\S]*?\*\/\n\n:root \{\n\s*\/\* TYRIAN_GENERATED_TOKENS \*\/\n\}\n\n/u,
  ''
);
const UNION_TOKEN_CONTRACT = [
  '--tyrian-background:',
  '--tyrian-foreground:',
  '--tyrian-accent:',
  '--tyrian-on-accent:',
  '--tyrian-control-bg: var(--tyrian-surface-low);',
  '--tyrian-row-selected-bg: var(--tyrian-selection);',
  '--tyrian-indicator-checked-bg: var(--tyrian-accent);',
  '--tyrian-radius-small: 4px;',
  '--tyrian-radius-medium: 5px;',
  '--tyrian-radius-large: 10px;',
  '--tyrian-scrollbar-size:',
];
const UNION_FORBIDDEN_CONTRACT = [
  ...GENERATED_FORBIDDEN_TEXT,
  // Tokens removed from the generator must not come back.
  '--tyrian-corner-radius:',
  '--tyrian-hover:',
  '--tyrian-surface-highest:',
  '--tyrian-accent-hover:',
  '--tyrian-icon-large:',
];

test('desktop theme assets match the neutral theme definitions', () => {
  for (const [assetPath, content] of assets) {
    expect(fs.readFileSync(assetPath, 'utf8')).toBe(content);
  }
});

test('desktop generation resolves catalog identity from the injected repository root', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-desktop-root-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/tyrian-night.cjs');
    const theme = readSourceData(themePath) as Record<string, unknown>;
    theme.name = 'Injected Desktop Night';
    writeSourceData(themePath, theme);

    const generated = new Map(
      buildDesktopThemeAssets(loadThemeRepository(root)).map((asset) => [asset.path, asset.content])
    );
    expect(generated.get('desktop/kde/color-schemes/TyrianNight.colors')).toContain(
      'Name=Injected Desktop Night'
    );
    expect(generated.has('desktop/noctalia/palettes/Injected Desktop Night.json')).toBe(true);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('KDE color schemes consume neutral surface, accent, and text roles', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const schemeId = kdeThemeId(source.slug);
    const colorScheme = requiredAsset(`desktop/kde/color-schemes/${schemeId}.colors`);

    expect(kdeSection(colorScheme, 'General')).toMatchObject({
      ColorScheme: schemeId,
      Name: theme.name,
    });
    for (const name of ['Colors:View', 'Colors:Window']) {
      expect(kdeSection(colorScheme, name)).toMatchObject({
        BackgroundNormal: kdeRgb(sourceColor(theme, 'ui:surface.canvas')),
        DecorationFocus: kdeRgb(sourceColor(theme, 'ui:accent.focus')),
        ForegroundNormal: kdeRgb(sourceColor(theme, 'ui:text.primary')),
      });
    }
    expect(kdeSection(colorScheme, 'Colors:Complementary')).toMatchObject({
      BackgroundAlternate: kdeRgb(sourceColor(theme, 'ui:surface.raised')),
      BackgroundNormal: kdeRgb(sourceColor(theme, 'ui:surface.hover')),
    });
    // The schemes once derived from Breeze's Monochrome; nothing of it may return.
    expect(colorScheme).not.toContain('Monochrome');
  }
});

test('Plasma desktop-theme colors consume the KDE palette without owning ColorEffects', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const schemeId = kdeThemeId(source.slug);
    const plasmaColors = requiredAsset(`desktop/kde/plasma/desktoptheme/${schemeId}/colors`);

    expect(kdeSection(plasmaColors, 'General').ColorScheme).toBe(schemeId);
    expect(kdeSection(plasmaColors, 'Colors:Window')).toMatchObject({
      BackgroundNormal: kdeRgb(sourceColor(theme, 'ui:surface.canvas')),
      DecorationFocus: kdeRgb(sourceColor(theme, 'ui:accent.focus')),
    });
    expect(plasmaColors).not.toContain('[ColorEffects:');
  }
});

test('KDE ids and Caelestia flavours derive from the theme slug', () => {
  expect(kdeThemeId('tyrian-night')).toBe('TyrianNight');
  expect(caelestiaFlavour('tyrian-night')).toBe('night');
});

test('Plasma packages are Tyrian-owned, without a Monochrome base', () => {
  for (const source of SOURCE_THEMES) {
    const schemeId = kdeThemeId(source.slug);
    const theme = sourceTheme(source);
    const desktopMetadata = JSON.parse(
      requiredAsset(`desktop/kde/plasma/desktoptheme/${schemeId}/metadata.json`)
    );
    const desktopMetadataDesktop = requiredAsset(
      `desktop/kde/plasma/desktoptheme/${schemeId}/metadata.desktop`
    );

    expect(desktopMetadata.KPlugin.Id).toBe(schemeId);
    expect(desktopMetadata.KPlugin.Name).toBe(theme.name);
    expect(desktopMetadata.KPlugin.ServiceTypes).toEqual(['Plasma/Theme']);
    expect(desktopMetadataDesktop).toContain(`X-KDE-PluginInfo-Name=${schemeId}`);
    expect(`${JSON.stringify(desktopMetadata)}\n${desktopMetadataDesktop}`).not.toContain(
      'Monochrome'
    );
  }
});

test('Union CSS styles combine generated Tyrian tokens with the editable rice template', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const schemeId = kdeThemeId(source.slug);
    const unionStyle = requiredAsset(`desktop/kde/union/styles/${schemeId}/contents/css/style.css`);
    expect(
      JSON.parse(requiredAsset(`desktop/kde/union/styles/${schemeId}/metadata.json`))
    ).toMatchObject({ 'input-type': 'css', name: theme.name });

    expect(unionStyle).toContain(
      `--tyrian-focus-ring: ${sourceColor(theme, 'ui:accent.focus').toLowerCase()}`
    );
    expect(unionStyle).toStartWith(`/*\n * ${theme.name} Union CSS style.\n`);
    expect(unionStyle).toContain(
      `
 */

:root {
`
    );
    expect(unionStyle).toContain(
      `--tyrian-background: ${sourceColor(theme, 'ui:surface.canvas').toLowerCase()}`
    );
    expect(unionStyle).toContain(
      `--tyrian-accent: ${sourceColor(theme, 'ui:accent.primary').toLowerCase()}`
    );
    expect(unionStyle).toContain(
      `--tyrian-on-accent: ${sourceColor(theme, 'ui:text.onAccent').toLowerCase()}`
    );
    expect(
      apcaContrast(sourceColor(theme, 'ui:text.onAccent'), sourceColor(theme, 'ui:accent.primary'))
    ).toBeGreaterThanOrEqual(60);

    expect(unionStyle).toContain(
      `--tyrian-field-placeholder: ${sourceColor(theme, 'ui:text.muted').toLowerCase()}`
    );
    expect(unionStyle).toContain('.placeholder {\n  color: var(--tyrian-field-placeholder);');
    for (const token of UNION_TOKEN_CONTRACT) {
      expect(unionStyle).toContain(token);
    }
    for (const [token, role] of [
      ['positive', 'ui:status.successBackground'],
      ['neutral', 'ui:status.warningBackground'],
      ['negative', 'ui:status.errorBackground'],
    ]) {
      expect(unionStyle).toContain(
        `--tyrian-${token}-bg: ${themeColor(theme, role).toLowerCase()};`
      );
    }

    for (const forbidden of UNION_FORBIDDEN_CONTRACT) {
      expect(unionStyle).not.toContain(forbidden);
    }

    expect(unionStyle.endsWith(UNION_STATIC_TEMPLATE)).toBe(true);
  }
});

test('Plasma widget skin derives popup, search, task, and row surfaces from Tyrian colors', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const schemeId = kdeThemeId(source.slug);
    const background = sourceColor(theme, 'ui:surface.canvas');
    const surface = sourceColor(theme, 'ui:surface.hover');
    const surfaceLow = sourceColor(theme, 'ui:surface.sidebar');
    const selection = sourceColor(theme, 'ui:selection.active');
    const accent = sourceColor(theme, 'ui:accent.primary');
    const focus = sourceColor(theme, 'ui:accent.focus');
    const launcherBackground = requiredAsset(
      `desktop/kde/plasma/desktoptheme/${schemeId}/dialogs/background.svg`
    );
    const lineEdit = requiredAsset(
      `desktop/kde/plasma/desktoptheme/${schemeId}/widgets/lineedit.svg`
    );
    const viewItem = requiredAsset(
      `desktop/kde/plasma/desktoptheme/${schemeId}/widgets/viewitem.svg`
    );
    const listItem = requiredAsset(
      `desktop/kde/plasma/desktoptheme/${schemeId}/widgets/listitem.svg`
    );
    const glowbar = requiredAsset(
      `desktop/kde/plasma/desktoptheme/${schemeId}/widgets/glowbar.svg`
    );
    const tasks = requiredAsset(`desktop/kde/plasma/desktoptheme/${schemeId}/widgets/tasks.svg`);

    expect(launcherBackground).toContain(`id="center"`);
    expect(launcherBackground).toContain(`fill="${background}"`);
    expect(launcherBackground).toContain(`fill="${accent}"`);
    // Breeze's literal colors, which these skins replaced, must not come back.
    expect(launcherBackground).not.toContain('#1e1e20');
    expect(svgFill(lineEdit, 'base-center')).toBe(surfaceLow);
    expect(svgFill(lineEdit, 'focus-center')).toBe(surface);
    expect(svgFill(lineEdit, 'focus-top')).toBe(focus);
    expect(viewItem).toContain(`id="selected-center"`);
    expect(viewItem).toContain(`fill="${selection}"`);
    expect(viewItem).toContain(`fill="${surface}"`);
    expect(listItem).toContain(`id="section-center"`);
    expect(listItem).toContain(`fill="${selection}"`);
    expect(glowbar).toContain(`id="top"`);
    expect(glowbar).toContain(`stop-color="${accent}"`);
    expect(glowbar).not.toContain('stop-color="#fff"');
    expect(glowbar).not.toContain('stop-color="#6e6e70"');
    expect(tasks).toContain(`id="normal-center"`);
    expect(tasks).toContain(`id="minimized-center"`);
    expect(tasks).toContain(`id="focus-center"`);
    expect(tasks).toContain(`id="progress-center"`);
    expect(tasks).toContain(`id="attention-center"`);
    expect(tasks).toContain(`id="north-focus-center"`);
    expect(tasks).toContain(`id="west-focus-center"`);
    expect(tasks).toContain(`id="east-focus-center"`);
    expect(tasks).toContain(`fill="${accent}"`);
    expect(tasks).toContain(
      `id="focus-top" x="15" y="68" width="30" height="3" fill="${focus}" opacity=".95"`
    );
    expect(tasks).toContain(
      `id="focus-left" x="12" y="71" width="3" height="14" fill="${focus}" opacity="0"`
    );
    expect(tasks).toContain(
      `id="focus-right" x="45" y="71" width="3" height="14" fill="${focus}" opacity="0"`
    );
    expect(tasks).toContain(
      `id="north-focus-bottom" x="63" y="85" width="30" height="3" fill="${focus}" opacity=".95"`
    );
    expect(tasks).toContain(
      `id="west-focus-right" x="141" y="71" width="3" height="14" fill="${focus}" opacity=".95"`
    );
    expect(tasks).toContain(
      `id="east-focus-left" x="156" y="71" width="3" height="14" fill="${focus}" opacity=".95"`
    );
    expect(tasks).not.toContain('fill="#fff"');
    expect(tasks).not.toContain('fill="#6e6e70"');
    expect(tasks).not.toContain('color="#3daee9"');
  }
});

test('DMS themes project the Caelestia Material roles for the source appearance', () => {
  for (const source of SOURCE_THEMES) {
    const mode = source.appearance === 'light' ? 'light' : 'dark';
    const dms = JSON.parse(requiredAsset(`desktop/dms/themes/${source.slug}.json`));
    const { colours } = JSON.parse(
      requiredAsset(`desktop/caelestia/state/${source.slug}.scheme.json`)
    );

    expect(Object.keys(dms)).toEqual([mode]);
    const theme = dms[mode];
    for (const [dmsRole, materialRole] of [
      ['primary', 'primary'],
      ['primaryText', 'onPrimary'],
      ['surface', 'surface'],
      ['surfaceText', 'onSurface'],
      ['background', 'background'],
      ['backgroundText', 'onBackground'],
      ['surfaceContainerHighest', 'surfaceContainerHighest'],
      ['error', 'error'],
    ]) {
      expect(theme[dmsRole]).toBe(`#${colours[materialRole]}`);
    }
    for (const [role, value] of Object.entries(theme)) {
      if (role !== 'name' && role !== 'matugen_type') expect(value).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(theme.matugen_type).toBe('scheme-fidelity');
  }
});

test('Noctalia palettes pair each dark variant with Dawn in Format 2 and satisfy contrast', () => {
  const lightSource = SOURCE_THEMES.find((source) => source.appearance === 'light');
  if (!lightSource) throw new Error('Expected a light source theme');
  const dawn = sourceTheme(lightSource);
  const darkSources = SOURCE_THEMES.filter((source) => source.appearance === 'dark');
  const noctaliaPaths = [...assets.keys()].filter((assetPath) =>
    assetPath.startsWith('desktop/noctalia/palettes/')
  );

  expect(noctaliaPaths.toSorted()).toEqual(
    darkSources
      .map((source) => `desktop/noctalia/palettes/${sourceTheme(source).name}.json`)
      .toSorted()
  );

  const coreRoles = [
    'primary',
    'on_primary',
    'secondary',
    'on_secondary',
    'tertiary',
    'on_tertiary',
    'error',
    'on_error',
    'surface',
    'on_surface',
    'surface_container',
    'on_surface_variant',
    'outline_variant',
    'shadow',
    'hover',
    'on_hover',
  ];
  const ansiNames = ['black', 'red', 'green', 'yellow', 'blue', 'magenta', 'cyan', 'white'];

  for (const source of darkSources) {
    const dark = sourceTheme(source);
    const palette = JSON.parse(requiredAsset(`desktop/noctalia/palettes/${dark.name}.json`));

    expect(palette.version).toBe(2);
    expect(palette.base).toBe('Tyrian');
    expect(Object.keys(palette)).toEqual(['version', 'base', 'dark', 'light']);

    for (const [variant, theme] of [
      [palette.dark, dark],
      [palette.light, dawn],
    ] as const) {
      expect(Object.keys(variant)).toEqual([...coreRoles, 'terminal']);
      for (const role of coreRoles) {
        expect(variant[role]).toMatch(/^#[0-9a-f]{6}$/u);
      }

      expect(variant.primary).toBe(sourceColor(theme, 'ui:accent.primary').toLowerCase());
      expect(variant.on_primary).toBe(sourceColor(theme, 'ui:text.onAccent').toLowerCase());
      expect(variant.surface).toBe(sourceColor(theme, 'ui:surface.canvas').toLowerCase());
      expect(variant.on_surface).toBe(sourceColor(theme, 'ui:text.primary').toLowerCase());
      expect(variant.surface_container).toBe(sourceColor(theme, 'ui:surface.raised').toLowerCase());
      expect(variant.on_surface_variant).toBe(sourceColor(theme, 'ui:text.sidebar').toLowerCase());
      expect(variant.outline_variant).toBe(sourceColor(theme, 'ui:border.default').toLowerCase());
      expect(variant.hover).toBe(sourceColor(theme, 'ui:surface.hover').toLowerCase());
      expect(variant.on_hover).toBe(sourceColor(theme, 'ui:text.primary').toLowerCase());
      expect(variant.surface).not.toBe(variant.surface_container);
      expect(variant.surface_container).not.toBe(variant.hover);

      const { terminal } = variant;
      expect(terminal.background).toBe(sourceColor(theme, 'terminal:background').toLowerCase());
      expect(terminal.foreground).toBe(sourceColor(theme, 'terminal:foreground').toLowerCase());
      expect(terminal.cursor).toBe(sourceColor(theme, 'terminal:cursor').toLowerCase());
      expect(terminal.cursor_text).toBe(sourceColor(theme, 'ui:accent.cursorText').toLowerCase());
      expect(terminal.selection_fg).toBe(sourceColor(theme, 'terminal:foreground').toLowerCase());
      expect(terminal.selection_bg).toBe(
        opaqueHex(
          themeColor(theme, 'terminal:selection'),
          themeColor(theme, 'terminal:background')
        ).toLowerCase()
      );
      expect(Object.keys(terminal.normal)).toEqual(ansiNames);
      expect(Object.keys(terminal.bright)).toEqual(ansiNames);
      expect(terminal.normal.magenta).toBe(
        sourceColor(theme, 'terminal:ansi.magenta').toLowerCase()
      );
      expect(terminal.bright.magenta).toBe(
        sourceColor(theme, 'terminal:ansi.brightMagenta').toLowerCase()
      );
      for (const value of [
        terminal.background,
        terminal.foreground,
        terminal.cursor,
        terminal.cursor_text,
        terminal.selection_bg,
        terminal.selection_fg,
        ...Object.values(terminal.normal),
        ...Object.values(terminal.bright),
      ]) {
        expect(value).toMatch(/^#[0-9a-f]{6}$/u);
      }

      for (const [backgroundRole, foregroundRole] of [
        ['primary', 'on_primary'],
        ['secondary', 'on_secondary'],
        ['tertiary', 'on_tertiary'],
        ['error', 'on_error'],
      ]) {
        expect(
          apcaContrast(variant[foregroundRole], variant[backgroundRole])
        ).toBeGreaterThanOrEqual(55);
      }
      for (const [backgroundRole, foregroundRole] of [
        ['surface', 'on_surface'],
        ['surface_container', 'on_surface'],
        ['surface', 'on_surface_variant'],
        ['surface_container', 'on_surface_variant'],
        ['hover', 'on_hover'],
      ]) {
        expect(
          contrastRatio(variant[foregroundRole], variant[backgroundRole])
        ).toBeGreaterThanOrEqual(4.5);
      }
      expect(contrastRatio(terminal.foreground, terminal.background)).toBeGreaterThanOrEqual(4.5);
    }
  }
});

test('Caelestia schemes consume neutral Material and terminal roles', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const flavour = caelestiaFlavour(source.slug);
    const mode = source.appearance === 'light' ? 'light' : 'dark';
    const scheme = requiredAsset(`desktop/caelestia/schemes/tyrian/${flavour}/${mode}.txt`);
    const hypr = requiredAsset(`desktop/caelestia/hypr/${source.slug}.conf`);
    const hyprLua = requiredAsset(`desktop/caelestia/hypr/${source.slug}.lua`);
    const state = JSON.parse(requiredAsset(`desktop/caelestia/state/${source.slug}.scheme.json`));
    const background = opaqueHexDigits(sourceColor(theme, 'ui:surface.canvas')).toLowerCase();
    const primary = opaqueHexDigits(sourceColor(theme, 'ui:accent.primary')).toLowerCase();
    const foreground = opaqueHexDigits(sourceColor(theme, 'ui:text.primary')).toLowerCase();

    expect(scheme).toContain(`background ${background}`);
    expect(scheme).toContain(`onBackground ${foreground}`);
    expect(scheme).toContain(`primary ${primary}`);
    expect(scheme).toContain(
      `term5 ${opaqueHexDigits(sourceColor(theme, 'terminal:ansi.magenta')).toLowerCase()}`
    );
    expect(scheme).not.toContain('#');
    expect(hypr).toContain(`$background = ${background}`);
    expect(hypr).toContain(`$primary = ${primary}`);
    expect(hyprLua).toContain(`background = "${background}"`);
    expect(hyprLua).toContain(`primary = "${primary}"`);
    expect(hyprLua).toStartWith('return {\n');
    expect(state.name).toBe('tyrian');
    expect(state.flavour).toBe(flavour);
    expect(state.mode).toBe(mode);
    expect(state.colours.background).toBe(background);
    expect(state.colours.primary).toBe(primary);
    expect(state.colours.surfaceContainer).toBe(
      opaqueHexDigits(sourceColor(theme, 'ui:surface.raised')).toLowerCase()
    );
    expect(state.colours.surfaceContainerHigh).toBe(
      opaqueHexDigits(sourceColor(theme, 'ui:surface.hover')).toLowerCase()
    );
    expect(state.colours.surfaceContainerHighest).toBe(
      opaqueHexDigits(sourceColor(theme, 'ui:border.default')).toLowerCase()
    );
    expect(hexToOklch(`#${state.colours.surfaceBright}`).L).toBeGreaterThan(
      hexToOklch(`#${state.colours.surfaceDim}`).L
    );

    for (const [backgroundRole, foregroundRole] of [
      ['primary', 'onPrimary'],
      ['primaryContainer', 'onPrimaryContainer'],
      ['primaryFixed', 'onPrimaryFixed'],
      ['primaryFixedDim', 'onPrimaryFixedVariant'],
      ['secondary', 'onSecondary'],
      ['secondaryContainer', 'onSecondaryContainer'],
      ['secondaryFixed', 'onSecondaryFixed'],
      ['secondaryFixedDim', 'onSecondaryFixedVariant'],
      ['tertiary', 'onTertiary'],
      ['tertiaryContainer', 'onTertiaryContainer'],
      ['tertiaryFixed', 'onTertiaryFixed'],
      ['tertiaryFixedDim', 'onTertiaryFixedVariant'],
      ['error', 'onError'],
      ['errorContainer', 'onErrorContainer'],
      ['success', 'onSuccess'],
      ['successContainer', 'onSuccessContainer'],
    ]) {
      expect(
        apcaContrast(`#${state.colours[foregroundRole]}`, `#${state.colours[backgroundRole]}`)
      ).toBeGreaterThanOrEqual(55);
    }
  }
});

function requiredAsset(assetPath: string): string {
  const content = assets.get(assetPath);

  if (content === undefined) {
    throw new Error(`Missing generated asset '${assetPath}'`);
  }

  return content;
}

function kdeSection(scheme: string, name: string): Record<string, string> {
  const body = scheme.split(/\n\n(?=\[)/u).find((block) => block.startsWith(`[${name}]\n`));
  if (body === undefined) throw new Error(`Missing KDE section '[${name}]'`);

  return Object.fromEntries(
    body
      .split('\n')
      .slice(1)
      .map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)])
  );
}

function svgFill(svg: string, id: string): string | undefined {
  return svg.match(new RegExp(`<rect id="${id}"[^>]* fill="([^"]+)"`, 'u'))?.[1];
}

function kdeRgb(color: string): string {
  const { red, green, blue } = parseHexColor(opaqueHex(color));

  return `${red},${green},${blue}`;
}

function sourceColor(theme: ThemeDefinition, qualifiedRole: string): string {
  return opaqueHex(themeColor(theme, qualifiedRole), themeColor(theme, 'ui:surface.canvas'));
}
