// @ts-check

import {
  contrastRatio,
  hexToOklch,
  maximumSrgbChroma,
  oklabToOklr,
  oklchToHex,
  oklrToOklab,
  quantizeDiagnosticNumber,
} from './colorScience.mjs';
import { syncGeneratedAssets } from './generatedAssets.mjs';
import { CANVAS_ROLE, themeColor, themeCatalogEntry } from './themeDefinition.mjs';
import {
  loadThemeRepository,
  meanSemanticColorfulness,
  meanSemanticContrast,
  readSourceTheme,
} from './themeSources.mjs';

const PRODUCTION_PREVIEW_PATH = 'examples/theme-preview/generated/production-family.js';
const UI_GUIDELINE_PATH = 'examples/theme-preview/generated/ui-surface-guideline.js';
const UI_GAMUT_MARGIN = 0.92;
const UI_TEXT_BISECTION_ITERATIONS = 32;

const UI_GUIDELINE_SURFACE_ROLES = Object.freeze([
  'ui:surface.navigation',
  'ui:surface.chrome',
  'ui:surface.sidebar',
  'ui:surface.tab.inactive',
  'ui:surface.canvas',
  'ui:editor.gutter.background',
  'ui:surface.field',
  'ui:surface.raised',
  'ui:surface.hover',
  'ui:selection.inactive',
  'ui:selection.active',
  'ui:border.default',
  'ui:border.hover',
]);

const UI_GUIDELINE_TEXT_ROLES = Object.freeze([
  'ui:text.primary',
  'ui:text.sidebar',
  'ui:text.chrome',
  'ui:text.secondary',
  'ui:text.status',
  'ui:text.muted',
]);

const UI_GUIDELINE_ACCENT_ROLES = Object.freeze([
  'ui:accent.primary',
  'syntax:control',
  'syntax:function',
  'syntax:string',
  'syntax:variable',
  'syntax:comment',
]);

/**
 * Builds the browser preview from the same resolved definitions consumed by
 * editor, terminal, and desktop generators.
 * @param {import('./themeSources.mjs').ThemeRepository} [repository]
 */
export function buildProductionFamilyPreview(repository = loadThemeRepository()) {
  const pigments = Object.keys(repository.definition.familyContract.semanticHues);

  return repository.sources.map((source) => {
    const theme = readSourceTheme(source, repository);
    const canvas = themeColor(theme, CANVAS_ROLE);
    const semanticColorfulness = meanSemanticColorfulness(theme, pigments);
    const semanticContrast = meanSemanticContrast(theme, pigments);
    return {
      id: source.slug,
      name: theme.name,
      isDefault: source.isDefault,
      description:
        `Mean semantic CAM16 M ${semanticColorfulness.toFixed(1)}, ` +
        `mean semantic H-K APCA Lc ${semanticContrast.toFixed(1)}.`,
      palette: {
        canvas,
        sidebar: themeColor(theme, 'ui:surface.sidebar'),
        border: themeColor(theme, 'ui:border.default'),
        text: themeColor(theme, 'ui:text.primary'),
        secondary: themeColor(theme, 'ui:text.secondary'),
        muted: themeColor(theme, 'ui:text.muted'),
        accent: themeColor(theme, 'ui:accent.primary'),
        chrome: themeColor(theme, 'ui:surface.chrome'),
        sidebarText: themeColor(theme, 'ui:text.sidebar'),
        focus: themeColor(theme, 'ui:accent.focus'),
        link: themeColor(theme, 'ui:link.primary'),
        cursor: themeColor(theme, 'ui:accent.cursor'),
        line: themeColor(theme, 'ui:editor.activeLine'),
        selection: themeColor(theme, 'ui:selection.primary'),
        selected: themeColor(theme, 'ui:selection.row'),
        search: themeColor(theme, 'ui:search.match.active'),
        terminal: themeColor(theme, 'terminal:foreground'),
        control: themeColor(theme, 'syntax:control'),
        declaration: themeColor(theme, 'syntax:declaration'),
        function: themeColor(theme, 'syntax:function'),
        type: themeColor(theme, 'syntax:type'),
        data: themeColor(theme, 'syntax:data'),
        string: themeColor(theme, 'syntax:string'),
        comment: themeColor(theme, 'syntax:comment'),
        punctuation: themeColor(theme, 'syntax:punctuation'),
        literal: themeColor(theme, 'syntax:literal'),
        variable: themeColor(theme, 'syntax:variable'),
        error: themeColor(theme, 'ui:status.error'),
        success: themeColor(theme, 'ui:status.success'),
      },
    };
  });
}

/**
 * Non-authoritative OKLr UI-surface elevation and surface-solved UI-text
 * comparison built alongside each hand-authored catalog theme. Never gates
 * admission or feeds back into production palettes.
 * @param {import('./themeSources.mjs').ThemeRepository} [repository]
 */
export function buildUiSurfaceGuideline(repository = loadThemeRepository()) {
  const family = repository.definition.familyContract;

  return repository.sources.map((source) => {
    const theme = readSourceTheme(source, repository);
    const classification = themeCatalogEntry(repository.definition, source.slug);
    const guideline = deriveUiSurfaceGuideline(theme, classification, family);
    /** @type {Record<string, string>} */
    const current = Object.fromEntries(
      [...UI_GUIDELINE_SURFACE_ROLES, ...UI_GUIDELINE_TEXT_ROLES, ...UI_GUIDELINE_ACCENT_ROLES].map(
        (role) => [role, themeColor(theme, role)]
      )
    );
    const accents = Object.fromEntries(
      UI_GUIDELINE_ACCENT_ROLES.map((role) => [role, themeColor(theme, role)])
    );
    const compared = { ...accents, ...guideline };
    const roles = [...UI_GUIDELINE_SURFACE_ROLES, ...UI_GUIDELINE_TEXT_ROLES].map((role) => ({
      current: current[role],
      currentOklr: quantizeDiagnosticNumber(oklabToOklr(hexToOklch(current[role]).L) * 100),
      guideline: compared[role],
      guidelineOklr: quantizeDiagnosticNumber(oklabToOklr(hexToOklch(compared[role]).L) * 100),
      role,
    }));

    return {
      appearance: classification.appearance,
      current,
      currentMutedOnRaisedWcag: quantizeDiagnosticNumber(
        contrastRatio(current['ui:text.muted'], current['ui:surface.raised'])
      ),
      guideline: compared,
      guidelineMutedOnRaisedWcag: quantizeDiagnosticNumber(
        contrastRatio(compared['ui:text.muted'], compared['ui:surface.raised'])
      ),
      id: source.slug,
      name: theme.name,
      roles,
    };
  });
}

/**
 * @param {import('./themeDefinition.mjs').ThemeDefinition} theme
 * @param {import('./themeDefinition.mjs').ThemeCatalogEntry} classification
 * @param {Readonly<import('./themeDefinition.mjs').ThemeFamilyContract>} family
 * @returns {Record<string, string>}
 */
function deriveUiSurfaceGuideline(theme, classification, family) {
  const canvasHex = themeColor(theme, CANVAS_ROLE);
  const canvasOklch = hexToOklch(canvasHex);
  const canvasOklr = oklabToOklr(canvasOklch.L);
  const isDark = classification.appearance === 'dark';
  /** @param {string} role */
  const hueOf = (role) => family.pigmentHues[role]?.[classification.id] ?? 0;

  const hoverOklch = hexToOklch(themeColor(theme, 'ui:surface.hover'));
  const borderOklch = hexToOklch(themeColor(theme, 'ui:border.default'));
  const activeSelectionOklch = hexToOklch(themeColor(theme, 'ui:selection.active'));
  const sidebarOklr = oklabToOklr(hexToOklch(themeColor(theme, 'ui:surface.sidebar')).L);
  const isFramed = Math.abs(sidebarOklr - canvasOklr) > 0.015;

  /** @type {Record<string, number>} */
  const steps = isDark
    ? {
        'ui:surface.navigation': isFramed ? -0.042 : -0.004,
        'ui:surface.chrome': isFramed ? -0.036 : -0.004,
        'ui:surface.sidebar': isFramed ? -0.026 : -0.004,
        'ui:surface.tab.inactive': isFramed ? -0.036 : -0.004,
        'ui:editor.gutter.background': isFramed ? -0.018 : -0.008,
        'ui:surface.field': 0.055,
        'ui:surface.raised': 0.095,
        'ui:surface.hover': 0.135,
        'ui:selection.inactive': 0.105,
        'ui:selection.active': 0.165,
        'ui:border.default': 0.195,
        'ui:border.hover': 0.315,
      }
    : {
        'ui:surface.navigation': -0.042,
        'ui:surface.chrome': -0.024,
        'ui:surface.sidebar': -0.056,
        'ui:surface.tab.inactive': -0.035,
        'ui:editor.gutter.background': -0.015,
        'ui:surface.field': 0.026,
        'ui:surface.raised': -0.018,
        'ui:surface.hover': -0.075,
        'ui:selection.inactive': -0.07,
        'ui:selection.active': -0.125,
        'ui:border.default': -0.175,
        'ui:border.hover': -0.315,
      };

  const tintSlope = isDark
    ? Math.max(0.008, (hoverOklch.C - canvasOklch.C * 0.5) / 0.135)
    : Math.max(0.01, (hoverOklch.C - canvasOklch.C) / 0.075);

  /** @type {Record<string, string>} */
  const solved = { 'ui:surface.canvas': canvasHex };
  for (const [role, deltaOklr] of Object.entries(steps)) {
    const targetOklr = Math.max(0.01, Math.min(0.996, canvasOklr + deltaOklr));
    const L = oklrToOklab(targetOklr);
    const h = hueOf(role);
    const maxChroma = UI_GAMUT_MARGIN * maximumSrgbChroma(L, h);
    let C;
    if (role.startsWith('ui:surface.') && deltaOklr <= 0 && isDark) {
      C = Math.min(canvasOklch.C, maxChroma);
    } else if (role === 'ui:surface.field' && !isDark) {
      C = Math.min(0.003, maxChroma);
    } else if (role === 'ui:selection.active') {
      C = Math.min(activeSelectionOklch.C, maxChroma);
    } else if (role === 'ui:selection.inactive') {
      C = Math.min(activeSelectionOklch.C * 0.68, maxChroma);
    } else if (role === 'ui:border.default') {
      C = Math.min(borderOklch.C, maxChroma);
    } else if (role === 'ui:border.hover') {
      C = Math.min(borderOklch.C * 1.35, maxChroma);
    } else {
      C = Math.min(canvasOklch.C * 0.7 + Math.abs(deltaOklr) * tintSlope, maxChroma);
    }
    solved[role] = oklchToHex({ C: Math.max(0, C), L, h });
  }

  /**
   * @param {string} role
   * @param {readonly string[]} backgrounds
   * @param {number} targetWcag
   * @param {number} chroma
   */
  const solveText = (role, backgrounds, targetWcag, chroma) => {
    const h = hueOf(role);
    const backdrops = backgrounds.map((surface) => solved[surface]);
    let near = canvasOklch.L;
    let far = isDark ? 1 : 0;
    for (let index = 0; index < UI_TEXT_BISECTION_ITERATIONS; index += 1) {
      const middle = (near + far) / 2;
      const C = Math.min(chroma, UI_GAMUT_MARGIN * maximumSrgbChroma(middle, h));
      const hex = oklchToHex({ C, L: middle, h });
      const minimumContrast = Math.min(
        ...backdrops.map((backdrop) => contrastRatio(hex, backdrop))
      );
      if (minimumContrast >= targetWcag) far = middle;
      else near = middle;
    }
    const C = Math.min(chroma, UI_GAMUT_MARGIN * maximumSrgbChroma(far, h));
    return oklchToHex({ C, L: far, h });
  };

  const primaryChroma = hexToOklch(themeColor(theme, 'ui:text.primary')).C;
  const mutedChroma = hexToOklch(themeColor(theme, 'ui:text.muted')).C;
  solved['ui:text.primary'] = solveText(
    'ui:text.primary',
    ['ui:surface.canvas', 'ui:surface.raised', 'ui:surface.field'],
    isDark ? 11 : 12,
    primaryChroma
  );
  solved['ui:text.sidebar'] = solveText(
    'ui:text.sidebar',
    ['ui:surface.sidebar'],
    isDark ? 9.5 : 8.5,
    mutedChroma
  );
  solved['ui:text.chrome'] = solveText(
    'ui:text.chrome',
    ['ui:surface.chrome'],
    isDark ? 8.5 : 9,
    mutedChroma
  );
  solved['ui:text.secondary'] = solveText(
    'ui:text.secondary',
    ['ui:surface.canvas', 'ui:surface.raised'],
    isDark ? 7 : 6.8,
    mutedChroma
  );
  solved['ui:text.status'] = solveText(
    'ui:text.status',
    ['ui:surface.chrome'],
    isDark ? 7 : 6.2,
    mutedChroma
  );
  solved['ui:text.muted'] = solveText(
    'ui:text.muted',
    ['ui:surface.canvas', 'ui:surface.raised', 'ui:surface.field', 'ui:surface.sidebar'],
    4.6,
    mutedChroma
  );

  return solved;
}

/**
 * A static comparison for Markdown readers. Each panel uses the same Rust
 * sample and the palette already resolved for the interactive preview.
 * @param {ReturnType<typeof buildProductionFamilyPreview>} themes
 */
export function buildReadmePreview(themes) {
  const width = 540;
  const height = 306;
  const gap = 10;
  const rows = Math.ceil(themes.length / 2);
  const totalWidth = 2 * width + gap;
  const totalHeight = rows * (height + gap) - gap;
  const panels = themes.map(({ name, palette: p }, index) => {
    const x = (index % 2) * (width + gap);
    const y = Math.floor(index / 2) * (height + gap);
    const label = name.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const swatches = [p.control, p.function, p.type, p.data, p.string, p.literal];
    return `  <g transform="translate(${x} ${y})">
    <rect width="${width}" height="${height}" fill="${p.canvas}"/>
    <path d="M0 0H${width}V${height}H0Z" fill="none" stroke="${p.border}"/>
    <text x="26" y="46" font-family="system-ui, sans-serif" font-size="29" font-weight="600" fill="${p.text}">${label}</text>
    ${swatches.map((color, i) => `<rect x="${width - 164 + i * 24}" y="29" width="19" height="19" fill="${color}"/>`).join('\n    ')}
    <path d="M26 69H${width - 26}" stroke="${p.border}"/>
    <rect x="76" y="146" width="302" height="31" fill="${p.selection}"/>
    <path d="M76 146v31" stroke="${p.focus}" stroke-width="3"/>
    <g fill="${p.punctuation}">
      <text x="26" y="108"><tspan fill="${p.declaration}">fn</tspan> <tspan fill="${p.function}" font-weight="bold">label</tspan>(<tspan fill="${p.data}">count</tspan>: <tspan fill="${p.type}">u32</tspan>) <tspan fill="${p.secondary}">-&gt;</tspan> <tspan fill="${p.type}">String</tspan> {</text>
      <text x="54" y="140"><tspan fill="${p.control}" font-style="italic">if</tspan> <tspan fill="${p.data}">count</tspan> <tspan fill="${p.secondary}">==</tspan> <tspan fill="${p.literal}">0</tspan> {</text>
      <text x="82" y="170"><tspan fill="${p.control}" font-style="italic">return</tspan> <tspan fill="${p.string}">"none"</tspan>.<tspan fill="${p.function}">into</tspan>();</text>
      <text x="54" y="202">}</text>
      <text x="54" y="234"><tspan fill="${p.data}">count</tspan>.<tspan fill="${p.function}">to_string</tspan>()</text>
      <text x="26" y="266">}</text>
    </g>
  </g>`;
  });
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${totalWidth}" height="${totalHeight}" viewBox="0 0 ${totalWidth} ${totalHeight}" font-family="monospace" font-size="22">
  <title>Rust syntax across the theme collection</title>
${panels.join('\n')}
</svg>\n`;
}

/**
 * @param {import('./themeSources.mjs').ThemeRepository} repository
 * @param {{ check?: boolean }} [options]
 */
export function syncProductionFamilyPreview(repository, options = {}) {
  const themes = buildProductionFamilyPreview(repository);
  const familyContent =
    'window.TYRIAN_PRODUCTION_FAMILY = Object.freeze(' + `${JSON.stringify(themes, null, 2)});\n`;
  const guidelineContent =
    'window.TYRIAN_UI_SURFACE_GUIDELINE = Object.freeze(' +
    `${JSON.stringify(buildUiSurfaceGuideline(repository), null, 2)});\n`;

  return syncGeneratedAssets(
    [
      { content: familyContent, path: PRODUCTION_PREVIEW_PATH },
      { content: buildReadmePreview(themes), path: 'examples/theme-preview/generated/themes.svg' },
      { content: guidelineContent, path: UI_GUIDELINE_PATH },
    ],
    repository.root,
    {
      check: options.check,
      ownership: [{ directory: 'examples/theme-preview/generated' }],
    }
  );
}
