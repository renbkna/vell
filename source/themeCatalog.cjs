// Indigo and Iris share the ink recipe and contrast and colorfulness targets. Only their hues differ.
const ink = /** @type {const} */ ({
  appearance: 'dark',
  recipe: 'ink',
  islandEffects: 'neutral-dark',
  maximumSemanticHueDistance: 60,
  syntaxSaturation: { minimum: 50, maximum: 58, maximumRichness: 0.84 },
});

/** @type {import('../scripts/themeDefinition.mjs', { with: { 'resolution-mode': 'import' } }).ThemeCatalogEntry[]} */
const themeCatalog = [
  { ...ink, id: 'indigo', name: 'Indigo', default: true },
  { ...ink, id: 'iris', name: 'Iris' },
  {
    id: 'pastel',
    name: 'Pastel',
    appearance: 'dark',
    recipe: 'pastel',
    islandEffects: 'pastel',
    maximumSemanticHueDistance: 12,
    syntaxSaturation: { minimum: 30, maximum: 36, maximumRichness: 0.9 },
  },
  {
    id: 'dawn',
    name: 'Dawn',
    appearance: 'light',
    default: true,
    recipe: 'dawn',
    islandEffects: 'dawn',
    maximumSemanticHueDistance: 12,
    syntaxSaturation: { minimum: 44, maximum: 52, maximumRichness: 0.78 },
  },
];

module.exports = themeCatalog;
