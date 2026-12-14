import { expect, test } from 'bun:test';
import fs from 'node:fs';

import { THEME_MODES, ThemePreviewController } from '../../assets/preview.js';
import { themeColor } from '../../scripts/themeDefinition.mjs';
import {
  buildProductionFamilyPreview,
  buildReadmePreview,
  buildUiSurfaceGuideline,
} from '../../scripts/themePreview.mjs';
import { loadThemeRepository, readSourceTheme } from '../../scripts/themeSources.mjs';

test('production preview projects every catalog theme from resolved source roles', () => {
  const repository = loadThemeRepository();
  const previews = buildProductionFamilyPreview();
  const catalogSources = repository.sources;

  expect(previews.map(({ id }) => id)).toEqual(catalogSources.map(({ slug }) => slug));
  expect(previews.filter(({ isDefault }) => isDefault).map(({ id }) => id)).toEqual([
    'vell-indigo',
  ]);
  for (const source of catalogSources) {
    const theme = readSourceTheme(source, repository);
    const preview = previews.find(({ id }) => id === source.slug);
    expect(preview).toBeDefined();
    if (!preview) continue;
    expect(preview.palette.selection).toBe(theme.ui['selection.primary']);
    expect(preview.palette.search).toBe(theme.ui['search.match.active']);
    expect(preview.palette.focus).toBe(theme.ui['accent.focus']);
    expect(preview.palette.canvas).toBe(themeColor(theme, 'ui:surface.canvas'));
    expect(preview.palette.accent).toBe(themeColor(theme, 'ui:accent.primary'));
    expect(preview.palette.function).toBe(themeColor(theme, 'syntax:function'));
    expect(preview.palette.data).toBe(themeColor(theme, 'syntax:data'));
  }
});

test('README panels follow the catalog and render the actual editor colors', () => {
  const repository = loadThemeRepository();
  const themes = buildProductionFamilyPreview(repository);
  const svg = buildReadmePreview(themes);
  const panels = svg.split('<g transform=').slice(1);
  expect(panels).toHaveLength(repository.sources.length);
  for (const [index, source] of repository.sources.entries()) {
    const theme = readSourceTheme(source, repository);
    const panel = panels[index]!;
    expect(panel).toContain(`>${theme.name}</text>`);
    expect(panel).toContain(`fill="${theme.ui['surface.canvas']}"`);
    expect(panel).toContain(`stroke="${theme.ui['accent.focus']}"`);
    expect(panel).toContain(`fill="${theme.ui['selection.primary']}"`);
    expect(panel).toContain(`fill="${theme.syntax.function}" font-weight="bold">label</tspan>`);
    expect(panel).toContain(`fill="${theme.syntax.string}">"none"</tspan>`);
  }
  expect(buildReadmePreview([{ ...themes[0]!, name: 'A & <B>' }])).toContain('A &amp; &lt;B&gt;');
});

test('the preview page loads the generated production family', () => {
  const html = fs.readFileSync('examples/theme-preview/zed-family-lab.html', 'utf8');
  expect(html).toContain('<script src="./generated/production-family.js"></script>');
  expect(html).toContain('Current production family');
  expect(html).toContain('window.VELL_PRODUCTION_FAMILY');
  expect(html).toContain('if (!Array.isArray(source))');
  expect(html).not.toContain('VELL_PRODUCTION_FAMILY ?? []');
  expect(html).toContain('fixed editor and terminal scene');
  for (const forbidden of ['N1', 'N2', 'N3', 'N4', 'commit-pinned', 'location.hash', 'candidate']) {
    expect(html.toLowerCase()).not.toContain(forbidden.toLowerCase());
  }
});

test('UI surface guideline compares every catalog theme without overriding production palettes', () => {
  const repository = loadThemeRepository();
  const guidelines = buildUiSurfaceGuideline();

  expect(guidelines.map(({ id }) => id)).toEqual(repository.sources.map(({ slug }) => slug));
  for (const source of repository.sources) {
    const theme = readSourceTheme(source, repository);
    const entry = guidelines.find(({ id }) => id === source.slug)!;
    expect(entry.current['ui:surface.canvas']).toBe(themeColor(theme, 'ui:surface.canvas'));
    expect(entry.guideline['ui:surface.canvas']).toBe(themeColor(theme, 'ui:surface.canvas'));
    expect(entry.guidelineMutedOnRaisedWcag).toBeGreaterThanOrEqual(4.5);
  }

  const html = fs.readFileSync('examples/theme-preview/ui-surface-guideline.html', 'utf8');
  expect(html).toContain('<script src="./generated/ui-surface-guideline.js"></script>');
  expect(html).toContain('window.VELL_UI_SURFACE_GUIDELINE');
  expect(html).toContain('Non-Authoritative Comparison');
});

test('the TypeScript preview loads all four unprefixed labels from the generated catalog', async () => {
  const controller = new ThemePreviewController();
  expect(THEME_MODES.map(String)).toEqual(['indigo', 'iris', 'pastel', 'dawn']);
  for (const mode of THEME_MODES) {
    const tokens = await controller.readThemeManifest(mode);
    expect(tokens.length).toBeGreaterThan(0);
    expect(controller.summarize(mode)).toContain(`# ${mode[0]!.toUpperCase()}${mode.slice(1)}`);
  }
});
