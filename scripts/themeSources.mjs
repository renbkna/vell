// @ts-check

import fs from 'node:fs';
import path from 'node:path';
import {
  cam16Colorfulness,
  gamutRelativeRichness,
  hexToOklch,
  hkApcaContrast,
  hueDistance,
} from './colorScience.mjs';
import {
  CANVAS_ROLE,
  loadThemeDefinitionContext,
  resolveThemeRecipe,
  themeColor,
  validateThemeRecipe,
} from './themeDefinition.mjs';
import { auditThemePigmentPolicy, readThemePigmentPolicy } from './themePigmentPolicy.mjs';
import { auditThemeSafety, readThemeSafetyContract } from './themeSafety.mjs';
import { loadSourceModule } from './sourceModule.mjs';
import { evaluateSyntaxSaturationBand, syntaxColorfulnessCeilings } from './syntaxSolver.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');

/**
 * @typedef {import('./themeDefinition.mjs').ThemeAppearance} ThemeAppearance
 * @typedef {import('./themeDefinition.mjs').ThemeDefinition} ThemeDefinition
 * @typedef {import('./themeDefinition.mjs').ThemeRecipe} ThemeRecipe
 * @typedef {{
 *   appearance: ThemeAppearance;
 *   isDefault: boolean;
 *   isTerminalDefault: boolean;
 *   islandCssFile: string;
 *   islandEffects: string;
 *   label: string;
 *   paletteName: string;
 *   slug: string;
 *   vscodeUiTheme: 'vs' | 'vs-dark';
 * }} ThemeSource
 * @typedef {{
 *   definition: import('./themeDefinition.mjs').ThemeDefinitionContext;
 *   recipes: ReadonlyMap<string, ThemeRecipe>;
 *   root: string;
 *   sources: ReadonlyArray<ThemeSource>;
 *   themes: ReadonlyMap<string, ThemeDefinition>;
 * }} ThemeSnapshot
 * @typedef {ThemeSnapshot & { policy: 'admitted' }} ThemeRepository
 *   Palettes that satisfy hard safety and pigment policy; the only input generators accept.
 * @typedef {ThemeSnapshot & { policy: 'inspection' }} ThemeInspectionRepository
 *   Structurally valid palettes whose policy violations are reported, not rejected.
 * @typedef {{
 *   slug: string;
 *   safety: ReturnType<typeof auditThemeSafety>;
 *   pigment: ReturnType<typeof auditThemePigmentPolicy>;
 * }} ThemePolicyAudit
 */

/**
 * Loads the palettes admitted for generation. Throws on any hard policy violation.
 * @param {string} [root]
 * @returns {ThemeRepository}
 */
export function loadThemeRepository(root = repoRoot) {
  const snapshot = loadThemeSnapshot(root);
  for (const audit of auditThemeSnapshot(snapshot)) {
    if (audit.safety.length > 0) {
      throw new Error(
        `Theme '${audit.slug}' violates theme safety policy: ${JSON.stringify(audit.safety)}.`
      );
    }
    if (audit.pigment.length > 0) {
      throw new Error(
        `Theme '${audit.slug}' violates theme pigment policy: ${JSON.stringify(audit.pigment)}.`
      );
    }
  }
  return { ...snapshot, policy: 'admitted' };
}

/**
 * Loads structurally valid palettes without rejecting policy violations, so the
 * color audit can describe them.
 * @param {string} [root]
 * @returns {ThemeInspectionRepository}
 */
export function loadThemeInspectionRepository(root = repoRoot) {
  return { ...loadThemeSnapshot(root), policy: 'inspection' };
}

/**
 * The one hard-policy evaluation shared by production admission and the color audit.
 * @param {ThemeSnapshot} snapshot
 * @returns {ThemePolicyAudit[]}
 */
export function auditThemeSnapshot(snapshot) {
  const safetyContract = readThemeSafetyContract(snapshot.definition);
  const pigmentPolicy = readThemePigmentPolicy(snapshot.definition);
  return snapshot.sources.map(({ slug }) => {
    const theme = requireTheme(snapshot, slug);
    return {
      slug,
      safety: auditThemeSafety(theme, safetyContract),
      pigment: auditThemePigmentPolicy(theme, pigmentPolicy),
    };
  });
}

/**
 * @param {ThemeSource} source
 * @param {ThemeRepository} repository
 * @returns {ThemeDefinition}
 */
export function readSourceTheme(source, repository) {
  return requireTheme(repository, source.slug);
}

/**
 * @param {ThemeSnapshot} snapshot
 * @param {string} slug
 * @returns {ThemeDefinition}
 */
function requireTheme(snapshot, slug) {
  const theme = snapshot.themes.get(slug);
  if (!theme) throw new Error(`Theme '${slug}' is not part of this repository.`);
  return theme;
}

/**
 * @param {string} root
 * @returns {ThemeSnapshot}
 */
function loadThemeSnapshot(root) {
  const resolvedRoot = path.resolve(root);
  const definition = loadThemeDefinitionContext(resolvedRoot);
  const themesDirectory = path.join(resolvedRoot, 'source/themes');
  /** @type {Map<string, ThemeDefinition>} */
  const themes = new Map();
  /** @type {Map<string, ThemeRecipe>} */
  const recipes = new Map();
  /** @type {ThemeSource[]} */
  const sources = [];
  /** @type {Map<string, ThemeRecipe>} */
  const loaded = new Map();
  for (const [slug, entry] of definition.catalog) {
    const file = `${entry.recipe}.cjs`;
    let recipe = loaded.get(file);
    if (!recipe) {
      recipe = /** @type {ThemeRecipe} */ (loadSourceModule(path.join(themesDirectory, file)));
      loaded.set(file, recipe);
    }
    validateThemeRecipe(recipe, slug, definition);
    recipes.set(slug, recipe);
    const theme = resolveThemeRecipe(recipe, slug, definition);
    validateResolvedTheme(slug, theme, recipe, entry, definition.familyContract);
    themes.set(slug, theme);
    sources.push({
      slug,
      label: entry.name,
      appearance: entry.appearance,
      isDefault: entry.appearance === 'dark' && entry.default === true,
      isTerminalDefault: entry.default === true,
      islandCssFile: `${slug}.css`,
      islandEffects: entry.islandEffects,
      paletteName: slug.replaceAll('-', '_'),
      vscodeUiTheme: entry.appearance === 'light' ? 'vs' : 'vs-dark',
    });
  }
  const orphanFiles = fs
    .readdirSync(themesDirectory, { withFileTypes: true })
    .filter((entry) => entry.name.endsWith('.cjs') && !loaded.has(entry.name))
    .map(({ name }) => name)
    .toSorted();

  if (orphanFiles.length > 0) {
    throw new Error(`Source theme files are absent from the catalog: ${orphanFiles.join(', ')}.`);
  }

  return { definition, recipes, root: resolvedRoot, sources, themes };
}

/**
 * @param {ReadonlyArray<ThemeSource>} sourceThemes
 * @returns {ThemeSource}
 */
export function getDefaultThemeSource(sourceThemes) {
  return requireSingleThemeRole(
    sourceThemes.filter((theme) => theme.isDefault),
    'default source theme'
  );
}

/**
 * @param {ThemeAppearance} appearance
 * @param {ReadonlyArray<ThemeSource>} sourceThemes
 * @returns {ThemeSource}
 */
export function getTerminalDefaultThemeSource(appearance, sourceThemes) {
  return requireSingleThemeRole(
    sourceThemes.filter((theme) => theme.appearance === appearance && theme.isTerminalDefault),
    `${appearance} terminal default source theme`
  );
}

/**
 * @param {ThemeSource[]} themes
 * @param {string} role
 * @returns {ThemeSource}
 */
function requireSingleThemeRole(themes, role) {
  const [theme, ...extra] = themes;
  if (!theme || extra.length > 0) {
    throw new Error(`Expected exactly one ${role}, found ${themes.length}.`);
  }

  return theme;
}

/**
 * Check each rendered theme independently, even when two share a recipe.
 * @param {string} slug
 * @param {ThemeDefinition} theme
 * @param {ThemeRecipe} recipe
 * @param {import('./themeDefinition.mjs').ThemeCatalogEntry} entry
 * @param {import('./themeDefinition.mjs').ThemeFamilyContract} family
 */
function validateResolvedTheme(slug, theme, recipe, entry, family) {
  const hierarchy = family.syntaxHierarchy;
  const canvas = themeColor(theme, CANVAS_ROLE);
  /** @param {readonly string[]} pigments */
  const contrasts = (pigments) =>
    pigments.map((pigment) => hkApcaContrast(themeColor(theme, pigment), canvas));
  const band = entry.syntaxSaturation;
  const colorfulnessCeilings = syntaxColorfulnessCeilings(hierarchy, recipe.syntax.saturation);
  for (const [index, upper] of hierarchy.slice(0, -1).entries()) {
    const lower = hierarchy[index + 1];
    requireMetricRange(
      Math.min(...contrasts(upper.pigments)) - Math.max(...contrasts(lower.pigments)),
      {
        minimum: /** @type {number} */ (upper.minimumStepOverNext),
        maximum: Number.POSITIVE_INFINITY,
      },
      `Theme '${slug}' syntax tier '${upper.tier}' over '${lower.tier}' Lc step`
    );
  }
  for (const pigment of family.diagnostics.pigments) {
    requireMetricRange(
      gamutRelativeRichness(themeColor(theme, pigment)),
      { minimum: family.diagnostics.minimumRichness, maximum: 1 },
      `Theme '${slug}' diagnostic '${pigment}' richness`
    );
  }
  const stage = hexToOklch(themeColor(theme, CANVAS_ROLE)).L;
  for (const surface of family.editorStage.frame) {
    if (hexToOklch(themeColor(theme, surface)).L > stage) {
      throw new Error(
        `Theme '${slug}' frame surface '${surface}' is lighter than the editor stage.`
      );
    }
  }
  for (const pigment of family.syntaxSaturation.pigments) {
    const { value, minimum, maximum } = evaluateSyntaxSaturationBand(
      themeColor(theme, pigment),
      canvas,
      band,
      colorfulnessCeilings.get(pigment)
    );
    requireMetricRange(
      value,
      { minimum, maximum },
      `Theme '${slug}' syntax pigment '${pigment}' colorfulness`
    );
  }
  for (const [pigment, reference] of Object.entries(family.semanticHues)) {
    const hue = /** @type {number} */ (family.pigmentHues[pigment][entry.id]);
    if (hueDistance(reference, hue) > entry.maximumSemanticHueDistance) {
      throw new Error(
        `Theme '${slug}' moves semantic pigment '${pigment}' outside its family hue limit.`
      );
    }
  }
}

/**
 * @param {import('./themeDefinition.mjs').ThemeDefinition} theme
 * @param {readonly string[]} semanticPigments
 */
export function meanSemanticColorfulness(theme, semanticPigments) {
  const canvas = themeColor(theme, CANVAS_ROLE);
  return mean(
    semanticPigments.map((pigment) => cam16Colorfulness(themeColor(theme, pigment), canvas))
  );
}

/**
 * @param {import('./themeDefinition.mjs').ThemeDefinition} theme
 * @param {readonly string[]} semanticPigments
 */
export function meanSemanticContrast(theme, semanticPigments) {
  const canvas = themeColor(theme, CANVAS_ROLE);
  return mean(
    semanticPigments.map((pigment) => hkApcaContrast(themeColor(theme, pigment), canvas))
  );
}

/** @param {number[]} values */
function mean(values) {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

/**
 * @param {number} value
 * @param {{ maximum: number; minimum: number }} range
 * @param {string} owner
 */
function requireMetricRange(value, range, owner) {
  const tolerance = 1e-9;
  if (
    !Number.isFinite(value) ||
    !Number.isFinite(range.minimum) ||
    Number.isNaN(range.maximum) ||
    value < range.minimum - tolerance ||
    value > range.maximum + tolerance
  ) {
    throw new Error(`${owner} ${value.toFixed(4)} is outside ${range.minimum}..${range.maximum}.`);
  }
}
