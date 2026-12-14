// @ts-check

import { measureContrast } from './colorScience.mjs';
import { opaqueHex } from './colorUtils.mjs';
import { syncGeneratedAssets } from './generatedAssets.mjs';
import { loadThemeRepository, readSourceTheme } from './themeSources.mjs';
import { qualifyRole, THEME_ROLE_NAMESPACES, themeColor } from './themeDefinition.mjs';
import {
  inVscodePackage,
  VSCODE_THEMES_DIRECTORY,
  vscodeThemeFile,
} from './vscodePackageLayout.mjs';
import { loadVscodeProjection } from './vscodeProjection.mjs';

/**
 * @param {import('./themeDefinition.mjs').ThemeDefinition} theme
 * @param {import('./vscodeProjection.mjs').VscodeProjection} projection
 */
export function buildVscodeTheme(theme, projection) {
  /** @type {Record<string, string>} */
  const colors = {};
  for (const namespace of THEME_ROLE_NAMESPACES) {
    projectColors(colors, projection[namespace], (role) =>
      themeColor(theme, qualifyRole(namespace, role))
    );
  }
  enforceContrastContract(colors, projection.contrastPairs, theme.name);

  const tokenColors = projection.tokenColors.map((token) => ({
    scope: token.scope,
    settings: {
      foreground: themeColor(theme, token.role),
      ...(token.fontStyle ? { fontStyle: token.fontStyle } : {}),
    },
  }));

  const semanticTokenColors = Object.fromEntries(
    projection.semanticTokenColors.map(({ selector, role, ...style }) => [
      selector,
      { ...(role ? { foreground: themeColor(theme, role) } : {}), ...style },
    ])
  );

  return {
    name: theme.name,
    type: theme.appearance,
    semanticHighlighting: true,
    semanticTokenColors,
    colors,
    tokenColors,
  };
}

/**
 * @param {Record<string, string>} colors
 * @param {import('./vscodeProjection.mjs').VscodeProjection['contrastPairs']} pairs
 * @param {string} themeName
 */
function enforceContrastContract(colors, pairs, themeName) {
  for (const pair of pairs) {
    const backdrop = pair.backdrop ? opaqueHex(colors[pair.backdrop]) : undefined;
    const background = opaqueHex(colors[pair.background], backdrop);
    const foreground = opaqueHex(colors[pair.foreground], background);
    const actual = measureContrast(pair.metric ?? 'wcag', foreground, background);
    if (actual < pair.minimum) {
      throw new Error(
        `VS Code contrast contract failed for '${themeName}' at ` +
          `${pair.foreground}/${pair.background}: ${actual.toFixed(2)} < ${pair.minimum}.`
      );
    }
  }
}

export function collectVscodeThemeAssets(repository = loadThemeRepository()) {
  const projection = loadVscodeProjection(repository.definition);

  return repository.sources.map((source) => ({
    path: inVscodePackage(vscodeThemeFile(source.slug)),
    content: `${JSON.stringify(
      buildVscodeTheme(readSourceTheme(source, repository), projection),
      null,
      2
    )}\n`,
  }));
}

/**
 * @param {Record<string, string>} target
 * @param {Record<string, string[]>} projection
 * @param {(role: string) => string} resolve
 */
function projectColors(target, projection, resolve) {
  for (const [role, keys] of Object.entries(projection)) {
    const color = resolve(role);
    // Leave optional outlines unset so VS Code retains its native behavior.
    if (
      (role === 'editor.activeLineBorder' || role === 'tabs.active.border.top') &&
      color.endsWith('00') &&
      color.length === 9
    )
      continue;
    for (const key of keys) target[key] = color;
  }
}

/**
 * @param {import('./themeSources.mjs').ThemeRepository} repository
 * @param {{ check?: boolean }} [options]
 * @returns {string[]}
 */
export function syncVscodeThemes(repository, options = {}) {
  return syncGeneratedAssets(collectVscodeThemeAssets(repository), repository.root, {
    check: options.check,
    ownership: [{ directory: inVscodePackage(VSCODE_THEMES_DIRECTORY), match: /\.json$/u }],
  });
}
