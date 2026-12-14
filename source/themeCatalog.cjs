/** @type {import('../scripts/themeSources.mjs', { with: { 'resolution-mode': 'import' } }).ThemeCatalogEntry[]} */
const themeCatalog = [
  {
    slug: 'tyrian-nocturne',
    terminalDefault: true,
    islandEffects: 'neutral-dark',
  },
  {
    slug: 'tyrian-indigo',
    islandEffects: 'neutral-dark',
  },
  {
    slug: 'tyrian-night',
    islandEffects: 'neutral-dark',
  },
  {
    slug: 'tyrian-pastel',
    islandEffects: 'pastel',
  },
  {
    slug: 'tyrian-dawn',
    terminalDefault: true,
    islandEffects: 'dawn',
  },
];

module.exports = themeCatalog;
