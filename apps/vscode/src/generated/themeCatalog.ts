export const TYRIAN_THEME_CATALOG = [
  {
    label: 'Indigo',
    slug: 'tyrian-indigo',
    isDefault: true,
    islandCssFile: 'tyrian-indigo.css',
  },
  {
    label: 'Iris',
    slug: 'tyrian-iris',
    isDefault: false,
    islandCssFile: 'tyrian-iris.css',
  },
  {
    label: 'Pastel',
    slug: 'tyrian-pastel',
    isDefault: false,
    islandCssFile: 'tyrian-pastel.css',
  },
  {
    label: 'Dawn',
    slug: 'tyrian-dawn',
    isDefault: false,
    islandCssFile: 'tyrian-dawn.css',
  },
] as const;

export type TyrianThemeCatalogEntry = (typeof TYRIAN_THEME_CATALOG)[number];
export type TyrianThemeLabel = TyrianThemeCatalogEntry['label'];

export const DEFAULT_TYRIAN_THEME_LABEL = 'Indigo';

export function isTyrianThemeLabel(theme: string | undefined): theme is TyrianThemeLabel {
  return theme !== undefined && TYRIAN_THEME_CATALOG.some(({ label }) => label === theme);
}

export function getIslandCssFileForTheme(theme: string): string | undefined {
  return TYRIAN_THEME_CATALOG.find(({ label }) => label === theme)?.islandCssFile;
}

export function isTyrianIslandCssFile(cssFile: string): boolean {
  return TYRIAN_THEME_CATALOG.some(({ islandCssFile }) => islandCssFile === cssFile);
}
