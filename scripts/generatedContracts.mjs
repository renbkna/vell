// @ts-check

import { readOwnedGeneratedFile, syncGeneratedAssets } from './generatedAssets.mjs';
import { getDefaultThemeSource } from './themeSources.mjs';
import { VSCODE_PACKAGE_COPIED_FILES } from './vscodePackageAssets.mjs';
import {
  inVscodePackage,
  VSCODE_BUNDLE_FILES,
  VSCODE_GENERATED_SOURCE_DIRECTORY,
  VSCODE_ISLAND_DIRECTORY,
  VSCODE_PACKAGE_ICON,
  VSCODE_PACKAGE_MANIFEST,
  vscodeIslandCssFile,
  vscodeThemeFile,
} from './vscodePackageLayout.mjs';

const themeCatalogOutputPath = inVscodePackage(
  `${VSCODE_GENERATED_SOURCE_DIRECTORY}/themeCatalog.ts`
);
const packageLayoutOutputPath = inVscodePackage(
  `${VSCODE_GENERATED_SOURCE_DIRECTORY}/packageLayout.ts`
);
const vscodePackagePath = inVscodePackage(VSCODE_PACKAGE_MANIFEST);
const GENERATED_CONTRACT_OWNERSHIP = [
  { directory: inVscodePackage(VSCODE_GENERATED_SOURCE_DIRECTORY) },
  { file: vscodePackagePath },
];

/**
 * @typedef {{ label: string; path: string; uiTheme: string }} VscodeThemeContribution
 */

/**
 * @param {ReadonlyArray<import('./themeSources.mjs').ThemeSource>} sourceThemes
 * @returns {VscodeThemeContribution[]}
 */
function vscodeThemeContributions(sourceThemes) {
  return sourceThemes.map((theme) => ({
    label: theme.label,
    uiTheme: theme.vscodeUiTheme,
    path: `./${vscodeThemeFile(theme.slug)}`,
  }));
}

/**
 * @param {ReadonlyArray<import('./themeSources.mjs').ThemeSource>} sourceThemes
 * @returns {string}
 */
function buildThemeCatalogTs(sourceThemes) {
  const defaultSourceTheme = getDefaultThemeSource(sourceThemes);

  return `export const THEME_CATALOG = [
${sourceThemes.map((theme) => `${formatThemeEntry(theme)},`).join('\n')}
] as const;

export type ThemeCatalogEntry = (typeof THEME_CATALOG)[number];
export type CatalogThemeLabel = ThemeCatalogEntry['label'];

export const DEFAULT_THEME_LABEL = ${formatTsString(defaultSourceTheme.label)};

export function isCatalogThemeLabel(theme: string | undefined): theme is CatalogThemeLabel {
  return theme !== undefined && THEME_CATALOG.some(({ label }) => label === theme);
}

export function getIslandCssFileForTheme(theme: string): string | undefined {
  return THEME_CATALOG.find(({ label }) => label === theme)?.islandCssFile;
}

// Resolve pre-rename preferences only when the corresponding style still ships.
export function resolveIslandCssFile(cssFile: string): string | undefined {
  const current = cssFile.replace(/^tyrian-/u, 'vell-');
  return THEME_CATALOG.find(({ islandCssFile }) => islandCssFile === current)?.islandCssFile;
}
`;
}

/** @returns {string} */
function buildPackageLayoutTs() {
  return `/** Package-relative path of the bundled Island CLI the extension runs. */
export const ISLAND_CLI_BUNDLE_PATH = ${formatTsString(VSCODE_BUNDLE_FILES.islandCli)};

/** Package-relative directory of the generated Island stylesheets. */
export const ISLAND_CSS_DIRECTORY = ${formatTsString(VSCODE_ISLAND_DIRECTORY)};
`;
}

/**
 * @param {import('./themeSources.mjs').ThemeSource} theme
 * @returns {string}
 */
function formatThemeEntry(theme) {
  return `  {
    label: ${formatTsString(theme.label)},
    slug: ${formatTsString(theme.slug)},
    isDefault: ${theme.isDefault},
    islandCssFile: ${formatTsString(theme.islandCssFile)},
  }`;
}

/**
 * @param {string} value
 * @returns {string}
 */
function formatTsString(value) {
  return `'${value.replaceAll('\\', '\\\\').replaceAll("'", "\\'")}'`;
}

/**
 * @param {ReadonlyArray<import('./themeSources.mjs').ThemeSource>} sourceThemes
 * @param {string} root
 * @returns {{ content: string; path: string }}
 */
function buildPackageThemeContractAsset(sourceThemes, root) {
  const packageJson =
    /** @type {{ contributes?: { themes?: VscodeThemeContribution[] }; files?: string[]; icon?: string; main?: string }} */ (
      JSON.parse(readOwnedGeneratedFile(root, vscodePackagePath).toString('utf8'))
    );
  const expectedContributions = vscodeThemeContributions(sourceThemes);
  const expectedFiles = [
    'README.md',
    ...Object.keys(VSCODE_PACKAGE_COPIED_FILES),
    ...Object.values(VSCODE_BUNDLE_FILES),
    ...sourceThemes.map(({ islandCssFile }) => vscodeIslandCssFile(islandCssFile)),
    ...sourceThemes.map(({ slug }) => vscodeThemeFile(slug)),
  ];

  packageJson.main = `./${VSCODE_BUNDLE_FILES.extension}`;
  packageJson.icon = VSCODE_PACKAGE_ICON;
  packageJson.contributes ??= {};
  packageJson.contributes.themes = expectedContributions;
  packageJson.files = expectedFiles;
  return {
    path: vscodePackagePath,
    content: `${JSON.stringify(packageJson, null, 2)}\n`,
  };
}

/**
 * @param {import('./themeSources.mjs').ThemeRepository} repository
 * @param {{ check?: boolean }} [options]
 * @returns {string[]}
 */
export function syncGeneratedContracts(repository, options = {}) {
  const check = options.check ?? false;
  const sourceThemes = repository.sources;
  const generatedContracts = [
    { path: themeCatalogOutputPath, content: buildThemeCatalogTs(sourceThemes) },
    { path: packageLayoutOutputPath, content: buildPackageLayoutTs() },
    buildPackageThemeContractAsset(sourceThemes, repository.root),
  ];

  return syncGeneratedAssets(generatedContracts, repository.root, {
    check,
    ownership: GENERATED_CONTRACT_OWNERSHIP,
  });
}
