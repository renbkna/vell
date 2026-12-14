export const THEME_CATALOG = [
  {
    label: 'Indigo',
    slug: 'vell-indigo',
    isDefault: true,
    islandCssFile: 'vell-indigo.css',
  },
  {
    label: 'Iris',
    slug: 'vell-iris',
    isDefault: false,
    islandCssFile: 'vell-iris.css',
  },
  {
    label: 'Pastel',
    slug: 'vell-pastel',
    isDefault: false,
    islandCssFile: 'vell-pastel.css',
  },
  {
    label: 'Dawn',
    slug: 'vell-dawn',
    isDefault: false,
    islandCssFile: 'vell-dawn.css',
  },
] as const;

export type ThemeCatalogEntry = (typeof THEME_CATALOG)[number];
export type CatalogThemeLabel = ThemeCatalogEntry['label'];

export const DEFAULT_THEME_LABEL = 'Indigo';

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
