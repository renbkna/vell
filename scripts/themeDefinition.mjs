// @ts-check

import path from 'node:path';
import {
  APCA_MAXIMUM_LC,
  oklchToHex,
  SRGB_MAXIMUM_CHROMA,
  SRGB_MAXIMUM_COLORFULNESS,
} from './colorScience.mjs';
import { loadSourceModule } from './sourceModule.mjs';
import { GAMUT_MARGIN, PLAIN_TARGET, solveSyntaxPigments } from './syntaxSolver.mjs';

const repoRoot = path.resolve(import.meta.dirname, '..');

/** Ids of policy entries (safety constraints, pigment reservations) are kebab-case. */
export const POLICY_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/u;

/** The editor canvas: syntax is solved against it and contrast measured on it. */
export const CANVAS_ROLE = 'ui:surface.canvas';

/** Theme role namespaces; the role contract has exactly these keys. */
export const THEME_ROLE_NAMESPACES = Object.freeze(
  /** @type {const} */ (['brackets', 'ui', 'syntax', 'terminal', 'vscode'])
);

/** @typedef {(typeof THEME_ROLE_NAMESPACES)[number]} ThemeRoleNamespace */
/** @typedef {'dark' | 'light'} ThemeAppearance */
/**
 * @typedef {{ appearance: ThemeAppearance; name: string } & Record<ThemeRoleNamespace, Record<string, string>>} ThemeDefinition
 */
/**
 * @typedef {{ pigment: string; opacity: string }} DerivedThemeColorBinding
 * @typedef {string | DerivedThemeColorBinding} ThemeColorBinding
 * @typedef {{
 *   bindings: Record<ThemeRoleNamespace, Record<string, ThemeColorBinding>>;
 * }} ThemeColorBindings
 * @typedef {{ aliases: Record<string, string>; derived: Record<string, string> }} ThemeColorBindingContractSource
 */
/**
 * A recipe authors every pigment except syntax and bracket colors, which the
 * syntax solver derives from `syntax` targets.
 * @typedef {{
 *   accentSearch?: { active: string; passive: string };
 *   activeOutlines?: { line: readonly [number, number, number] };
 *   oklch: Record<string, readonly [number, number]>;
 *   syntax: import('./syntaxSolver.mjs').SyntaxTargets;
 * }} OklchThemeRecipe
 */
/** @typedef {OklchThemeRecipe} ThemeRecipe */
/** @typedef {{ maximum: number; minimum: number }} NumericRange */
/**
 * A theme's syntax colorfulness band in CIE 248:2022 CAM16 M against its editor
 * canvas, with an optional `maximumRichness` matte sRGB gamut ceiling so
 * narrow-gamut hues stop before neon clipping.
 * @typedef {NumericRange & {
 *   maximumRichness?: number;
 * }} SaturationBand
 */
/**
 * Every colored syntax pigment of a maintained theme sits in the band's relative
 * width below its effective maximum: the band maximum, lowered to its tier's
 * colorfulness ceiling or matte gamut bound when smaller.
 * @typedef {{ pigments: string[] }} SyntaxSaturationContract
 */
/**
 * One syntax weight tier. Tiers run from most to least prominent, measured as
 * Hellwig 2022 H-K APCA lightness contrast (Lc) against `ui:surface.canvas` so
 * dark and light appearances share one rule: the weakest pigment of a tier must
 * exceed the strongest pigment of the next tier by `minimumStepOverNext` Lc
 * points. Only the last tier omits it. Readability floors live in the safety
 * contract. Lightness alone does not set prominence: a vivid color reads louder
 * than its contrast. `maximumColorfulnessShareOfLead` caps every colored
 * pigment of a lower tier at that share of the theme's CAM16 colorfulness M.
 * @typedef {{
 *   tier: string;
 *   pigments: string[];
 *   minimumStepOverNext?: number;
 *   maximumColorfulnessShareOfLead?: number;
 * }} SyntaxHierarchyTier
 */
/**
 * Diagnostics interrupt code through saturation, not brightness: each pigment
 * must use at least `minimumRichness` of the sRGB chroma available at its own
 * lightness and hue. Their visibility floor lives in the safety contract.
 * @typedef {{ pigments: string[]; minimumRichness: number }} DiagnosticsContract
 */
/**
 * The editor canvas is the lit stage: no frame surface around it may have a
 * higher OKLCH lightness than the canvas in any maintained theme. Near-black
 * editors may use borders when the surfaces are close in lightness.
 * @typedef {{ frame: string[] }} EditorStageContract
 */
/**
 * @typedef {{
 *   id: string;
 *   name: string;
 *   recipe: string;
 *   appearance: ThemeAppearance;
 *   default?: boolean;
 *   islandEffects: string;
 *   maximumSemanticHueDistance: number;
 *   syntaxSaturation: SaturationBand;
 * }} ThemeCatalogEntry
 * @typedef {{
 *   pigmentHues: Record<string, Record<string, number | null>>;
 *   semanticHues: Record<string, number>;
 *   syntaxHierarchy: SyntaxHierarchyTier[];
 *   plainSyntaxPigment: string;
 *   syntaxSaturation: SyntaxSaturationContract;
 *   diagnostics: DiagnosticsContract;
 *   editorStage: EditorStageContract;
 * }} ThemeFamilyContract
 */
/**
 * @typedef {{ opacities: Record<string, string>; overrides: Partial<Record<ThemeAppearance, Record<string, string>>> }} ThemeOpacityContractSource
 * @typedef {Record<ThemeAppearance, Readonly<Record<string, string>>>} ThemeOpacityPolicy
 */
/** @typedef {Record<ThemeRoleNamespace, string[]>} ThemeRoleContract */
/**
 * @typedef {{
 *   colorBindings: Readonly<ThemeColorBindings>;
 *   catalog: ReadonlyMap<string, ThemeCatalogEntry>;
 *   familyContract: Readonly<ThemeFamilyContract>;
 *   opacityPolicy: Readonly<ThemeOpacityPolicy>;
 *   root: string;
 *   requiredThemeRoles: Readonly<Record<ThemeRoleNamespace, readonly string[]>>;
 * }} ThemeDefinitionContext
 */
/** Canonical ANSI palette order shared by terminal-compatible projections. */
export const TERMINAL_ANSI_ROLES = Object.freeze([
  'terminal:ansi.black',
  'terminal:ansi.red',
  'terminal:ansi.green',
  'terminal:ansi.yellow',
  'terminal:ansi.blue',
  'terminal:ansi.magenta',
  'terminal:ansi.cyan',
  'terminal:ansi.white',
  'terminal:ansi.brightBlack',
  'terminal:ansi.brightRed',
  'terminal:ansi.brightGreen',
  'terminal:ansi.brightYellow',
  'terminal:ansi.brightBlue',
  'terminal:ansi.brightMagenta',
  'terminal:ansi.brightCyan',
  'terminal:ansi.brightWhite',
]);

/**
 * Loads the role-membership authority for one repository root. Contract shapes
 * are type-checked source modules; this validates their cross-file references.
 * @param {string} [root]
 * @returns {ThemeDefinitionContext}
 */
export function loadThemeDefinitionContext(root = repoRoot) {
  const resolvedRoot = path.resolve(root);
  /** @param {string} name */
  const load = (name) => loadSourceModule(path.join(resolvedRoot, 'source', `${name}.cjs`));
  const requiredThemeRoles = validateThemeRoleContract(
    /** @type {ThemeRoleContract} */ (load('themeRoleContract'))
  );
  const colorBindings = validateThemeColorBindingContract(
    /** @type {ThemeColorBindingContractSource} */ (load('themeColorBindings')),
    requiredThemeRoles
  );
  const opacityPolicy = validateThemeOpacityContract(
    /** @type {ThemeOpacityContractSource} */ (load('themeOpacityContract')),
    colorBindings
  );
  const catalog = validateThemeCatalog(/** @type {ThemeCatalogEntry[]} */ (load('themeCatalog')));
  const familyContract = validateThemeFamilyContract(
    /** @type {ThemeFamilyContract} */ (load('themeFamilyContract')),
    requiredPigmentsForBindings(colorBindings),
    Array.from(catalog.values(), (entry) => entry.id)
  );

  return {
    catalog,
    colorBindings,
    familyContract,
    opacityPolicy,
    root: resolvedRoot,
    requiredThemeRoles,
  };
}

/**
 * Validates a type-checked recipe against the family pigment vocabulary.
 * @param {ThemeRecipe} recipe
 * @param {string} sourceName
 * @param {ThemeDefinitionContext} context
 * @returns {ThemeRecipe}
 */
export function validateThemeRecipe(recipe, sourceName, context) {
  if (recipe.accentSearch !== undefined) {
    validateOpacityMap(recipe.accentSearch, 'Accent search', ['active', 'passive']);
  }
  const classification = themeCatalogEntry(context, sourceName);
  const solved = solvedSyntaxPigments(context.familyContract);
  validateOklchMap(
    recipe.oklch,
    requiredPigmentsForBindings(context.colorBindings).filter((pigment) => !solved.has(pigment)),
    classification.id,
    sourceName,
    context.familyContract
  );
  validateSyntaxTargets(recipe.syntax, classification, sourceName, context.familyContract);
  return recipe;
}

/**
 * Syntax and bracket pigments the solver derives: every hierarchy tier plus plain text.
 * @param {Readonly<ThemeFamilyContract>} familyContract
 * @returns {Set<string>}
 */
function solvedSyntaxPigments(familyContract) {
  return new Set([
    ...familyContract.syntaxHierarchy.flatMap(({ pigments }) => pigments),
    familyContract.plainSyntaxPigment,
  ]);
}

/**
 * @param {import('./syntaxSolver.mjs').SyntaxTargets} targets
 * @param {ThemeCatalogEntry} classification
 * @param {string} sourceName
 * @param {Readonly<ThemeFamilyContract>} familyContract
 */
function validateSyntaxTargets(targets, classification, sourceName, familyContract) {
  const owner = `Theme recipe '${sourceName}' syntax targets`;
  if (!targets || typeof targets !== 'object') throw new Error(`${owner} are missing.`);
  requireSameMembers(
    Object.keys(targets),
    ['chroma', 'contrast', 'saturation'],
    owner,
    'syntax target fields'
  );
  if (
    !(
      Number.isFinite(targets.saturation) &&
      targets.saturation > 0 &&
      targets.saturation <= SRGB_MAXIMUM_COLORFULNESS
    )
  ) {
    throw new Error(
      `${owner} saturation must be within 0 (exclusive) and ${SRGB_MAXIMUM_COLORFULNESS}.`
    );
  }
  const expectedContrastKeys = [
    ...familyContract.syntaxHierarchy.map(({ tier }) => tier),
    PLAIN_TARGET,
  ];
  requireSameMembers(
    Object.keys(targets.contrast),
    expectedContrastKeys,
    `${owner} contrast`,
    'syntax tiers and ink targets'
  );
  for (const [tier, target] of Object.entries(targets.contrast)) {
    if (!(Number.isFinite(target) && target > 0 && target <= APCA_MAXIMUM_LC)) {
      throw new Error(
        `${owner} contrast '${tier}' must be an APCA Lc within 0 (exclusive) and ${APCA_MAXIMUM_LC}.`
      );
    }
  }
  const colored = new Set(familyContract.syntaxSaturation.pigments);
  const neutral = [...solvedSyntaxPigments(familyContract)].filter(
    (pigment) => !colored.has(pigment)
  );
  requireSameMembers(
    Object.keys(targets.chroma),
    neutral,
    `${owner} chroma`,
    'neutral syntax pigments'
  );
  for (const [pigment, chroma] of Object.entries(targets.chroma)) {
    if (!(chroma >= 0 && chroma <= SRGB_MAXIMUM_CHROMA)) {
      throw new Error(`${owner} chroma '${pigment}' must be within 0 and ${SRGB_MAXIMUM_CHROMA}.`);
    }
    if (hasUnownedChroma(familyContract, pigment, classification.id, chroma)) {
      throw new Error(`${owner} chroma '${pigment}' has chroma without an owned hue.`);
    }
  }
}

/**
 * Resolves the source recipe through the family binding authority.
 * @param {ThemeRecipe} recipe
 * @param {string} sourceName
 * @param {ThemeDefinitionContext} context
 * @returns {ThemeDefinition}
 */
export function resolveThemeRecipe(recipe, sourceName, context) {
  const classification = themeCatalogEntry(context, sourceName);
  const opacities = context.opacityPolicy[classification.appearance];

  const family = context.familyContract;
  /** @param {string} pigment */
  const hue = (pigment) => family.pigmentHues[pigment]?.[classification.id] ?? null;
  /** @type {Record<string, string>} */
  const resolvedPigments = Object.fromEntries(
    Object.entries(recipe.oklch).map(([pigment, [lightness, chroma]]) => [
      pigment,
      resolveOklchColor(lightness, chroma, hue(pigment), pigment, sourceName),
    ])
  );
  const solved = solveSyntaxPigments({
    appearance: classification.appearance,
    band: classification.syntaxSaturation,
    canvas: /** @type {string} */ (resolvedPigments[CANVAS_ROLE]),
    coloredPigments: new Set(family.syntaxSaturation.pigments),
    hierarchy: family.syntaxHierarchy,
    hue,
    owner: `Theme recipe '${sourceName}'`,
    plainPigment: family.plainSyntaxPigment,
    targets: recipe.syntax,
  });
  Object.assign(resolvedPigments, solved);

  /** @param {ThemeRoleNamespace} namespace */
  const resolveNamespace = (namespace) =>
    Object.fromEntries(
      Object.entries(context.colorBindings.bindings[namespace]).map(([role, binding]) => {
        const base = resolvedPigments[bindingPigment(binding)];
        const opacity = typeof binding === 'string' ? 'FF' : opacities[binding.opacity];
        return [role, opacity === 'FF' ? base : `${base}${opacity}`];
      })
    );

  const theme = /** @type {ThemeDefinition} */ ({
    appearance: classification.appearance,
    name: classification.name,
    ...Object.fromEntries(
      THEME_ROLE_NAMESPACES.map((namespace) => [namespace, resolveNamespace(namespace)])
    ),
  });
  if (recipe.accentSearch) {
    theme.ui['search.match.active'] = theme.ui['accent.primary'] + recipe.accentSearch.active;
    theme.ui['search.match.passive'] = theme.ui['accent.primary'] + recipe.accentSearch.passive;
  }
  if (recipe.activeOutlines) {
    theme.vscode['editor.activeLineBorder'] = resolveOklchColor(
      ...recipe.activeOutlines.line,
      'activeOutlines.line',
      sourceName
    );
    theme.vscode['tabs.active.border.top'] = theme.ui['accent.primary'];
  }
  return theme;
}

/**
 * The catalog owns names and file identities. Check both file components before
 * a recipe is loaded or a product path is built.
 * @param {readonly ThemeCatalogEntry[]} entries
 */
function validateThemeCatalog(entries) {
  /** @type {Map<string, ThemeCatalogEntry>} */
  const catalog = new Map();
  const names = new Set();
  for (const entry of entries) {
    const { id, name, recipe, maximumSemanticHueDistance } = entry;
    for (const value of [id, recipe]) {
      if (typeof value !== 'string' || !/^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value))
        throw new Error(`Invalid theme identifier '${value}'.`);
    }
    const slug = `tyrian-${id}`;
    if (catalog.has(slug)) throw new Error(`Theme catalog slug '${slug}' is duplicated.`);
    if (!name || name.trim() !== name)
      throw new Error(`Theme '${slug}' must have a trimmed, non-empty name.`);
    // Noctalia uses the theme label as the palette filename.
    if (name.includes('/') || name.includes('\\'))
      throw new Error(`Theme '${slug}' name contains a path separator.`);
    if (names.has(name)) throw new Error(`Theme source name '${name}' is duplicated.`);
    if (
      !Number.isFinite(maximumSemanticHueDistance) ||
      maximumSemanticHueDistance < 0 ||
      maximumSemanticHueDistance > 180
    ) {
      throw new Error(`Theme '${slug}' has an invalid hue-distance limit.`);
    }
    requireSaturationBand(entry.syntaxSaturation, `Theme '${slug}'`);
    catalog.set(slug, entry);
    names.add(name);
  }
  for (const appearance of ['dark', 'light']) {
    const count = entries.filter(
      (entry) => entry.appearance === appearance && entry.default
    ).length;
    if (count !== 1)
      throw new Error(`Expected exactly one ${appearance} default theme, found ${count}.`);
  }
  return catalog;
}

/** @param {ThemeDefinitionContext} context @param {string} slug */
export function themeCatalogEntry(context, slug) {
  const entry = context.catalog.get(slug);
  if (!entry) throw new Error(`Theme '${slug}' is absent from the catalog.`);
  return entry;
}

/**
 * Reads one stable semantic role without exposing the source representation.
 * @param {ThemeDefinition} theme
 * @param {string} qualifiedRole
 */
export function themeColor(theme, qualifiedRole) {
  const { namespace, role } = parseQualifiedRole(qualifiedRole);
  const color = theme[namespace][role];
  if (color === undefined) {
    throw new Error(`Theme '${theme.name}' does not define ${namespace} role '${role}'.`);
  }
  return color;
}

/**
 * Joins a namespace and a role name into the `namespace:role` form.
 * @param {ThemeRoleNamespace} namespace
 * @param {string} role
 */
export function qualifyRole(namespace, role) {
  return `${namespace}:${role}`;
}

/**
 * Whether `qualifiedRole` is in one of `namespaces`; false for a malformed name.
 * @param {string} qualifiedRole
 * @param {readonly ThemeRoleNamespace[]} namespaces
 */
function isRoleInNamespace(qualifiedRole, namespaces) {
  try {
    return namespaces.includes(parseQualifiedRole(qualifiedRole).namespace);
  } catch {
    return false;
  }
}

/**
 * Splits `namespace:role`; the namespace must be a theme role namespace.
 * @param {string} qualifiedRole
 * @returns {{ namespace: ThemeRoleNamespace; role: string }}
 */
export function parseQualifiedRole(qualifiedRole) {
  const separator = qualifiedRole.indexOf(':');
  const namespace = qualifiedRole.slice(0, separator);
  const role = qualifiedRole.slice(separator + 1);
  if (
    separator <= 0 ||
    !role ||
    !(/** @type {readonly string[]} */ (THEME_ROLE_NAMESPACES).includes(namespace))
  ) {
    throw new Error(`Invalid theme role '${qualifiedRole}'.`);
  }
  return { namespace: /** @type {ThemeRoleNamespace} */ (namespace), role };
}

/**
 * Whether `qualifiedRole` names a role of the role contract.
 * @param {string} qualifiedRole
 * @param {ThemeDefinitionContext['requiredThemeRoles']} requiredThemeRoles
 */
export function isKnownThemeRole(qualifiedRole, requiredThemeRoles) {
  try {
    const { namespace, role } = parseQualifiedRole(qualifiedRole);
    return requiredThemeRoles[namespace].includes(role);
  } catch {
    return false;
  }
}

/**
 * Whether a pigment the family gives no hue in this profile still carries chroma.
 * @param {Readonly<ThemeFamilyContract>} familyContract
 * @param {string} pigment
 * @param {string} hueProfile
 * @param {number} chroma
 */
function hasUnownedChroma(familyContract, pigment, hueProfile, chroma) {
  return familyContract.pigmentHues[pigment]?.[hueProfile] === null && chroma > 0;
}

/** @param {ThemeColorBinding} binding */
function bindingPigment(binding) {
  return typeof binding === 'string' ? binding : binding.pigment;
}

/**
 * @param {ThemeColorBindings} bindings
 * @returns {string[]}
 */
function requiredPigmentsForBindings(bindings) {
  const requiredPigments = new Set();
  for (const namespaceBindings of Object.values(bindings.bindings)) {
    for (const binding of Object.values(namespaceBindings)) {
      requiredPigments.add(bindingPigment(binding));
    }
  }
  return [...requiredPigments].toSorted();
}

/**
 * @param {ThemeFamilyContract} contract
 * @param {readonly string[]} requiredPigments
 * @param {readonly string[]} hueProfiles
 * @returns {ThemeFamilyContract}
 */
function validateThemeFamilyContract(contract, requiredPigments, hueProfiles) {
  const { pigmentHues, semanticHues, syntaxHierarchy, syntaxSaturation, diagnostics, editorStage } =
    contract;
  const semanticPigments = Object.keys(semanticHues);
  requireUnique(semanticPigments, 'Theme family semantic pigments');
  const requiredPigmentSet = new Set(requiredPigments);
  for (const pigment of semanticPigments) {
    const hue = semanticHues[pigment];
    if (!Number.isFinite(hue) || hue < 0 || hue >= 360)
      throw new Error(`Invalid semantic hue for '${pigment}'.`);
    if (!requiredPigmentSet.has(pigment)) {
      throw new Error(`Theme family semantic pigment '${pigment}' is not owned by current themes.`);
    }
  }

  if (syntaxHierarchy.length < 2) {
    throw new Error('Theme family syntax hierarchy must order at least two tiers.');
  }
  requireUnique(
    syntaxHierarchy.map(({ tier }) => tier),
    'Theme family syntax hierarchy tiers'
  );
  requireUnique(
    syntaxHierarchy.flatMap(({ pigments }) => pigments),
    'Theme family syntax hierarchy'
  );
  for (const [
    index,
    { tier, pigments, minimumStepOverNext, maximumColorfulnessShareOfLead },
  ] of syntaxHierarchy.entries()) {
    if (pigments.length === 0) {
      throw new Error(`Theme family syntax hierarchy tier '${tier}' must not be empty.`);
    }
    for (const pigment of pigments) {
      if (!isRoleInNamespace(pigment, ['syntax', 'brackets']) || !requiredPigmentSet.has(pigment)) {
        throw new Error(
          `Theme family syntax hierarchy pigment '${pigment}' is not a recipe-owned syntax or bracket pigment.`
        );
      }
    }
    const last = index === syntaxHierarchy.length - 1;
    if (last !== (minimumStepOverNext === undefined)) {
      throw new Error(
        `Theme family syntax hierarchy tier '${tier}' must declare a step over the next tier exactly when one follows.`
      );
    }
    if (
      minimumStepOverNext !== undefined &&
      !(Number.isFinite(minimumStepOverNext) && minimumStepOverNext > 0)
    ) {
      throw new Error(
        `Theme family syntax hierarchy tier '${tier}' step must be a positive, finite Lc difference.`
      );
    }
    if (
      maximumColorfulnessShareOfLead !== undefined &&
      (index === 0 || !(maximumColorfulnessShareOfLead > 0 && maximumColorfulnessShareOfLead <= 1))
    ) {
      throw new Error(
        `Theme family syntax hierarchy tier '${tier}' colorfulness share of the lead must be within 0 (exclusive) and 1, below the lead tier.`
      );
    }
  }

  const tierPigments = new Set(syntaxHierarchy.flatMap(({ pigments }) => pigments));
  if (
    !isRoleInNamespace(contract.plainSyntaxPigment, ['syntax']) ||
    !requiredPigmentSet.has(contract.plainSyntaxPigment) ||
    tierPigments.has(contract.plainSyntaxPigment)
  ) {
    throw new Error(
      'Theme family plain syntax pigment must be a recipe-owned syntax pigment outside the hierarchy.'
    );
  }
  const requiredSyntaxAndBracketPigments = requiredPigments.filter((pigment) =>
    isRoleInNamespace(pigment, ['syntax', 'brackets'])
  );
  requireSameMembers(
    [...tierPigments, contract.plainSyntaxPigment],
    requiredSyntaxAndBracketPigments,
    'Theme family solved syntax and bracket pigments',
    'recipe-owned syntax and bracket pigments'
  );
  requireUnique(syntaxSaturation.pigments, 'Theme family syntax saturation');
  const coloredPigmentSet = new Set(syntaxSaturation.pigments);
  for (const pigment of syntaxSaturation.pigments) {
    if (!tierPigments.has(pigment)) {
      throw new Error(
        `Theme family syntax saturation pigment '${pigment}' is not in a syntax hierarchy tier.`
      );
    }
  }
  for (const { tier, pigments, maximumColorfulnessShareOfLead } of syntaxHierarchy) {
    if (
      maximumColorfulnessShareOfLead !== undefined &&
      !pigments.some((pigment) => coloredPigmentSet.has(pigment))
    ) {
      throw new Error(
        `Theme family syntax hierarchy tier '${tier}' sets a colorfulness share without any colored pigment.`
      );
    }
  }

  requireUnique(diagnostics.pigments, 'Theme family diagnostics');
  for (const pigment of diagnostics.pigments) {
    if (!requiredPigmentSet.has(pigment)) {
      throw new Error(`Theme family diagnostic pigment '${pigment}' is not recipe-owned.`);
    }
  }
  if (!(diagnostics.minimumRichness > 0 && diagnostics.minimumRichness <= 1)) {
    throw new Error(
      'Theme family diagnostics minimum richness must be within 0 (exclusive) and 1.'
    );
  }

  requireUnique(editorStage.frame, 'Theme family editor stage frame');
  for (const pigment of editorStage.frame) {
    if (!isRoleInNamespace(pigment, ['ui']) || !requiredPigmentSet.has(pigment)) {
      throw new Error(
        `Theme family editor stage surface '${pigment}' is not a recipe-owned UI pigment.`
      );
    }
  }
  if (editorStage.frame.includes(CANVAS_ROLE)) {
    throw new Error('Theme family editor stage must not frame itself.');
  }

  requireSameMembers(
    Object.keys(pigmentHues),
    requiredPigments,
    'Theme family pigment hues',
    'current theme pigments'
  );
  const hueRequiredPigments = new Set([
    ...semanticPigments,
    ...syntaxSaturation.pigments,
    ...diagnostics.pigments,
  ]);
  for (const [pigment, hues] of Object.entries(pigmentHues)) {
    requireSameMembers(
      Object.keys(hues),
      hueProfiles,
      `Theme family pigment '${pigment}' hue profiles`,
      'family hue profiles'
    );
    for (const [profile, hue] of Object.entries(hues)) {
      if (hue !== null && (!Number.isFinite(hue) || hue < 0 || hue >= 360)) {
        throw new Error(`Theme family pigment '${pigment}' has an invalid '${profile}' hue.`);
      }
      if (hue === null && hueRequiredPigments.has(pigment)) {
        throw new Error(`Theme family chromatic pigment '${pigment}' must define every hue.`);
      }
    }
  }

  return contract;
}

/**
 * @param {ThemeRecipe['oklch']} values
 * @param {readonly string[]} requiredPigments
 * @param {string} hueProfile
 * @param {string} sourceName
 * @param {Readonly<ThemeFamilyContract>} familyContract
 */
function validateOklchMap(values, requiredPigments, hueProfile, sourceName, familyContract) {
  const actual = Object.keys(values).toSorted();
  if (JSON.stringify(actual) !== JSON.stringify(requiredPigments)) {
    const required = new Set(requiredPigments);
    const missing = requiredPigments.filter((pigment) => !Object.hasOwn(values, pigment));
    const unsupported = actual.filter((pigment) => !required.has(pigment));
    throw new Error(
      `Theme recipe '${sourceName}' has invalid oklch` +
        `${missing.length ? `; missing: ${missing.join(', ')}` : ''}` +
        `${unsupported.length ? `; unsupported: ${unsupported.join(', ')}` : ''}.`
    );
  }
  for (const [pigment, [lightness, chroma]] of Object.entries(values)) {
    if (
      !Number.isFinite(lightness) ||
      !Number.isFinite(chroma) ||
      lightness < 0 ||
      lightness > 1 ||
      chroma < 0 ||
      chroma > SRGB_MAXIMUM_CHROMA
    ) {
      throw new Error(`Theme recipe '${sourceName}' has invalid oklch value '${pigment}'.`);
    }
    if (hasUnownedChroma(familyContract, pigment, hueProfile, chroma)) {
      throw new Error(
        `Theme recipe '${sourceName}' pigment '${pigment}' has chroma without an owned hue.`
      );
    }
  }
}

/**
 * @param {number} lightness
 * @param {number} chroma
 * @param {number | null} hue
 * @param {string} pigment
 * @param {string} sourceName
 */
function resolveOklchColor(lightness, chroma, hue, pigment, sourceName) {
  try {
    return oklchToHex({ C: chroma, L: lightness, h: hue ?? Number.NaN });
  } catch (error) {
    const detail = error instanceof Error ? error.message : String(error);
    throw new Error(`Theme recipe '${sourceName}' has invalid oklch value '${pigment}': ${detail}`);
  }
}

/**
 * A positive-ceiling range within 0 and `ceiling`.
 * @param {NumericRange} range
 * @param {string} owner
 * @param {number} ceiling
 */
function requireRange(range, owner, ceiling) {
  if (
    !Number.isFinite(range.minimum) ||
    !Number.isFinite(range.maximum) ||
    range.minimum < 0 ||
    range.maximum <= 0 ||
    range.maximum > ceiling ||
    range.minimum > range.maximum
  ) {
    throw new Error(`${owner} is invalid.`);
  }
}

/** @param {SaturationBand} band @param {string} owner */
function requireSaturationBand(band, owner) {
  if (!band) throw new Error(`${owner} must define a syntax saturation band.`);
  requireRange(band, `${owner} syntax saturation band`, SRGB_MAXIMUM_COLORFULNESS);
  if (band.maximumRichness !== undefined) {
    if (
      !Number.isFinite(band.maximumRichness) ||
      band.maximumRichness <= 0 ||
      band.maximumRichness > GAMUT_MARGIN
    ) {
      throw new Error(
        `${owner} syntax saturation maximumRichness must be within 0 (exclusive) and ${GAMUT_MARGIN}.`
      );
    }
  }
}

/** @param {readonly string[]} values @param {string} owner */
function requireUnique(values, owner) {
  if (values.length === 0 || new Set(values).size !== values.length) {
    throw new Error(`${owner} must be non-empty and contain no duplicate values.`);
  }
}

/**
 * @param {readonly string[]} actual
 * @param {readonly string[]} expected
 * @param {string} owner
 * @param {string} expectedLabel
 */
function requireSameMembers(actual, expected, owner, expectedLabel) {
  if (JSON.stringify(actual.toSorted()) !== JSON.stringify(expected.toSorted())) {
    throw new Error(`${owner} must exactly match ${expectedLabel}.`);
  }
}

/** @param {ThemeRoleContract} contract @returns {ThemeRoleContract} */
function validateThemeRoleContract(contract) {
  requireSameMembers(
    Object.keys(contract),
    [...THEME_ROLE_NAMESPACES],
    'Theme role contract namespaces',
    'the theme role namespaces'
  );
  for (const namespace of THEME_ROLE_NAMESPACES) {
    const roles = contract[namespace];
    requireUnique(roles, `Theme role contract ${namespace} roles`);
    if (roles.some((role) => role.length === 0 || role.trim() !== role)) {
      throw new Error(`Theme role contract has an invalid ${namespace} role.`);
    }
  }
  // Terminal projections index the palette by TERMINAL_ANSI_ROLES (eight colors, then their
  // bright forms), so it must name exactly the contract's ANSI roles.
  requireSameMembers(
    contract.terminal
      .filter((role) => role.startsWith('ansi.'))
      .map((role) => qualifyRole('terminal', role)),
    [...TERMINAL_ANSI_ROLES],
    'Theme role contract terminal ANSI roles',
    'the sixteen terminal ANSI palette roles'
  );
  return /** @type {ThemeRoleContract} */ (
    Object.fromEntries(
      THEME_ROLE_NAMESPACES.map((namespace) => [namespace, contract[namespace].toSorted()])
    )
  );
}

/**
 * @param {ThemeColorBindingContractSource} contract
 * @param {ThemeDefinitionContext['requiredThemeRoles']} requiredThemeRoles
 * @returns {ThemeColorBindings}
 */
function validateThemeColorBindingContract(contract, requiredThemeRoles) {
  const knownRoles = new Set(
    THEME_ROLE_NAMESPACES.flatMap((namespace) =>
      requiredThemeRoles[namespace].map((role) => qualifyRole(namespace, role))
    )
  );
  const { aliases: aliasPigments, derived: derivedPigments } = contract;
  const configuredRoles = new Set();
  for (const [qualifiedRole, pigment] of Object.entries(aliasPigments)) {
    requireKnownBindingRole(qualifiedRole, knownRoles);
    requireKnownPigment(pigment, knownRoles, qualifiedRole);
    if (qualifiedRole === pigment) {
      throw new Error(`Theme color binding has redundant alias '${qualifiedRole}'.`);
    }
    configuredRoles.add(qualifiedRole);
  }
  for (const [qualifiedRole, pigment] of Object.entries(derivedPigments)) {
    requireKnownBindingRole(qualifiedRole, knownRoles);
    requireKnownPigment(pigment, knownRoles, qualifiedRole);
    if (configuredRoles.has(qualifiedRole)) {
      throw new Error(`Theme color binding configures '${qualifiedRole}' twice.`);
    }
    configuredRoles.add(qualifiedRole);
  }
  // Bindings resolve one hop, so a target must own its pigment: be unbound, or
  // derive an alpha from its own pigment.
  for (const [qualifiedRole, pigment] of [
    ...Object.entries(aliasPigments),
    ...Object.entries(derivedPigments),
  ]) {
    const ownsPigment = !configuredRoles.has(pigment) || derivedPigments[pigment] === pigment;
    if (pigment !== qualifiedRole && !ownsPigment) {
      throw new Error(
        `Theme color binding '${qualifiedRole}' targets '${pigment}', which is bound itself; target its pigment directly.`
      );
    }
  }

  /** @type {ThemeColorBindings['bindings']} */
  const bindings = /** @type {any} */ ({});
  for (const namespace of THEME_ROLE_NAMESPACES) {
    bindings[namespace] = Object.fromEntries(
      requiredThemeRoles[namespace].map((role) => {
        const qualifiedRole = qualifyRole(namespace, role);
        const pigment =
          aliasPigments[qualifiedRole] ?? derivedPigments[qualifiedRole] ?? qualifiedRole;
        return [
          role,
          Object.hasOwn(derivedPigments, qualifiedRole)
            ? { opacity: qualifiedRole, pigment }
            : pigment,
        ];
      })
    );
  }

  return { bindings };
}

/**
 * @param {ThemeOpacityContractSource} contract
 * @param {ThemeColorBindings} colorBindings
 * @returns {ThemeOpacityPolicy}
 */
function validateThemeOpacityContract(contract, colorBindings) {
  const requiredOpacities = Object.values(colorBindings.bindings)
    .flatMap((bindings) => Object.values(bindings))
    .filter((binding) => typeof binding === 'object')
    .map((binding) => binding.opacity)
    .toSorted();
  const opacities = validateOpacityMap(
    contract.opacities,
    'Theme opacity opacities',
    requiredOpacities
  );
  const { overrides } = contract;
  const requiredSet = new Set(requiredOpacities);
  /** @type {ThemeOpacityPolicy} */
  const expanded = /** @type {any} */ ({});
  for (const appearance of /** @type {const} */ (['dark', 'light'])) {
    const appearanceOverrides = validateOpacityMap(
      overrides[appearance] ?? {},
      `Theme opacity ${appearance} overrides`
    );
    const unknown = Object.keys(appearanceOverrides).filter((role) => !requiredSet.has(role));
    if (unknown.length > 0) {
      throw new Error(
        `Theme opacity ${appearance} overrides unknown roles: ${unknown.join(', ')}.`
      );
    }
    expanded[appearance] = { ...opacities, ...appearanceOverrides };
  }

  return expanded;
}

/**
 * Validates opacity values and, with `exactKeys`, that the map has exactly those keys.
 * @param {Record<string, string>} values
 * @param {string} owner
 * @param {readonly string[]} [exactKeys]
 * @returns {Record<string, string>}
 */
function validateOpacityMap(values, owner, exactKeys) {
  const actual = Object.keys(values).toSorted();
  const expected = [...new Set(exactKeys)].toSorted();
  if (exactKeys && JSON.stringify(actual) !== JSON.stringify(expected)) {
    const actualSet = new Set(actual);
    const expectedSet = new Set(expected);
    const missing = expected.filter((role) => !actualSet.has(role));
    const extra = actual.filter((role) => !expectedSet.has(role));
    throw new Error(
      `${owner} is invalid; missing: ${missing.join(', ') || 'none'}; ` +
        `extra: ${extra.join(', ') || 'none'}.`
    );
  }
  for (const [role, opacity] of Object.entries(values)) {
    if (!/^[0-9A-F]{2}$/u.test(opacity)) {
      throw new Error(`${owner} has invalid value '${role}'.`);
    }
  }
  return values;
}

/**
 * @param {string} qualifiedRole
 * @param {Set<string>} knownRoles
 */
function requireKnownBindingRole(qualifiedRole, knownRoles) {
  if (!knownRoles.has(qualifiedRole)) {
    throw new Error(`Theme color binding configures unknown role '${qualifiedRole}'.`);
  }
}

/**
 * @param {string} pigment
 * @param {Set<string>} knownRoles
 * @param {string} qualifiedRole
 */
function requireKnownPigment(pigment, knownRoles, qualifiedRole) {
  if (!knownRoles.has(pigment)) {
    throw new Error(`Theme color binding role '${qualifiedRole}' references an unknown pigment.`);
  }
}
