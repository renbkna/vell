import { readSourceData, writeSourceData } from '../support/sourceData.js';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

import { expect, test } from 'bun:test';

import {
  getTerminalDefaultThemeSource,
  loadThemeInspectionRepository,
  loadThemeRepository,
  readSourceTheme,
} from '../../scripts/themeSources.mjs';
import {
  loadThemeDefinitionContext,
  resolveThemeRecipe,
  themeColor,
  validateThemeRecipe,
} from '../../scripts/themeDefinition.mjs';
import { collectVscodeThemeAssets } from '../../scripts/vscodeThemes.mjs';
import { loadVscodeProjection } from '../../scripts/vscodeProjection.mjs';
import {
  auditThemePigmentPolicy,
  readThemePigmentPolicy,
} from '../../scripts/themePigmentPolicy.mjs';
import { auditThemeSafety, readThemeSafetyContract } from '../../scripts/themeSafety.mjs';
import { buildTerminalThemeAssets } from '../../scripts/terminalThemes.mjs';
import { buildZedThemeFamily } from '../../scripts/zedTheme.mjs';

const DEFAULT_DEFINITION = loadThemeDefinitionContext();
const DEFAULT_INSPECTION_REPOSITORY = loadThemeInspectionRepository();

function readDefaultThemeRecipe(source: { slug: string }) {
  return DEFAULT_INSPECTION_REPOSITORY.recipes.get(source.slug)!;
}

test('the catalog owns labels, file identities and one default per appearance', () => {
  const sources = DEFAULT_INSPECTION_REPOSITORY.sources;
  expect(
    sources.map(({ label, appearance, vscodeUiTheme, isDefault }) => [
      label,
      appearance,
      vscodeUiTheme,
      isDefault,
    ])
  ).toEqual([
    ['Indigo', 'dark', 'vs-dark', true],
    ['Iris', 'dark', 'vs-dark', false],
    ['Pastel', 'dark', 'vs-dark', false],
    ['Dawn', 'light', 'vs', false],
  ]);
  expect(getTerminalDefaultThemeSource('dark', sources).slug).toBe('tyrian-indigo');
  expect(getTerminalDefaultThemeSource('light', sources).slug).toBe('tyrian-dawn');
});

test('the catalog rejects duplicate identities, invalid paths and ambiguous defaults before reading recipes', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-catalog-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const file = path.join(root, 'source/themeCatalog.cjs');
    const original =
      readSourceData<import('../../scripts/themeDefinition.mjs').ThemeCatalogEntry[]>(file);
    const cases: Array<[(entries: typeof original) => void, string]> = [
      [
        (entries) => {
          entries[1]!.id = entries[0]!.id;
        },
        "slug 'tyrian-indigo' is duplicated",
      ],
      [
        (entries) => {
          entries[1]!.name = entries[0]!.name;
        },
        "name 'Indigo' is duplicated",
      ],
      [
        (entries) => {
          entries[1]!.name = ' Iris';
        },
        'trimmed, non-empty name',
      ],
      [
        (entries) => {
          entries[0]!.name = 'nested/Indigo';
        },
        'name contains a path separator',
      ],
      [
        (entries) => {
          entries[0]!.id = '../outside';
        },
        'Invalid theme identifier',
      ],
      [
        (entries) => {
          entries[0]!.recipe = '../outside';
        },
        'Invalid theme identifier',
      ],
      [
        (entries) => {
          entries[1]!.default = true;
        },
        'exactly one dark default theme, found 2',
      ],
      [
        (entries) => {
          entries[3]!.default = false;
        },
        'exactly one light default theme, found 0',
      ],
      [
        (entries) => {
          entries.pop();
        },
        'exactly one light default theme, found 0',
      ],
      [
        (entries) => {
          entries[0]!.maximumSemanticHueDistance = 181;
        },
        'invalid hue-distance limit',
      ],
    ];
    for (const [mutate, message] of cases) {
      const entries = structuredClone(original);
      mutate(entries);
      writeSourceData(file, entries);
      expect(() => loadThemeDefinitionContext(root)).toThrow(message);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('catalog order and defaults come from the injected checkout', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-catalog-root-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const file = path.join(root, 'source/themeCatalog.cjs');
    const entries =
      readSourceData<import('../../scripts/themeDefinition.mjs').ThemeCatalogEntry[]>(file);
    entries[0]!.default = false;
    entries[1]!.default = true;
    entries[1]!.name = 'Custom Iris';
    writeSourceData(file, entries.reverse());
    const snapshot = loadThemeRepository(root);
    expect(snapshot.sources.map((source) => source.label)).toEqual([
      'Dawn',
      'Pastel',
      'Custom Iris',
      'Indigo',
    ]);
    expect(
      snapshot.sources.filter((source) => source.isDefault).map((source) => source.label)
    ).toEqual(['Custom Iris']);
    expect(snapshot.themes.get('tyrian-iris')!.name).toBe('Custom Iris');
    fs.copyFileSync(
      path.join(root, 'source/themes/ink.cjs'),
      path.join(root, 'source/themes/orphan.cjs')
    );
    expect(() => loadThemeInspectionRepository(root)).toThrow(
      'Source theme files are absent from the catalog: orphan.cjs'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('injected repository role membership is validated by that repository context', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-context-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const contractPath = path.join(root, 'source/themeRoleContract.cjs');
    const contract = readSourceData<Record<string, unknown>>(contractPath) as {
      ui: string[];
    };
    contract.ui.push('injected.owner.role');
    writeSourceData(contractPath, contract);
    const familyPath = path.join(root, 'source/themeFamilyContract.cjs');
    const family = readSourceData<any>(familyPath);
    family.pigmentHues['ui:injected.owner.role'] = Object.fromEntries(
      Array.from(DEFAULT_DEFINITION.catalog.values(), ({ id }) => [id, 250])
    );
    for (const fileName of fs.readdirSync(path.join(root, 'source/themes'))) {
      const themePath = path.join(root, 'source/themes', fileName);
      const theme = readSourceData<any>(themePath);
      theme.oklch['ui:injected.owner.role'] = [0.5, 0.02];
      writeSourceData(themePath, theme);
    }
    writeSourceData(familyPath, family);

    const repository = loadThemeRepository(root);
    expect(repository.definition.requiredThemeRoles.ui).toContain('injected.owner.role');
    expect(repository.sources).toHaveLength(4);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the role contract must name exactly the sixteen ANSI palette roles', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-ansi-contract-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const contractPath = path.join(root, 'source/themeRoleContract.cjs');
    const contract = readSourceData<{ terminal: string[] }>(contractPath);
    for (const terminal of [
      [...contract.terminal, 'ansi.orange'],
      contract.terminal.filter((role) => role !== 'ansi.brightWhite'),
    ]) {
      writeSourceData(contractPath, { ...contract, terminal });
      expect(() => loadThemeRepository(root)).toThrow('Theme role contract terminal ANSI roles');
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('source recipes own pigments once and resolve family-derived alpha projections', () => {
  const repository = loadThemeRepository();
  const source = repository.sources.find(({ slug }) => slug === 'tyrian-indigo');
  expect(source).toBeDefined();
  const recipe = readDefaultThemeRecipe(source!);
  const theme = readSourceTheme(source!, repository);

  expect(recipe.oklch['ui:status.success']).toHaveLength(2);
  const success = themeColor(theme, 'ui:status.success');
  expect(success).toMatch(/^#[0-9A-F]{6}$/);
  expect(repository.definition.opacityPolicy.dark['ui:status.successBackground']).toBe('1C');
  expect(theme.ui['status.successBackground']).toBe(`${success}1C`);
  const expectResolvedFrom = (role: string, owner: string) =>
    expect(themeColor(theme, role).slice(0, 7)).toBe(themeColor(theme, owner).slice(0, 7));
  expectResolvedFrom('vscode:diff.editor.inserted.text.background', 'ui:status.success');
  expectResolvedFrom('terminal:ansi.green', 'ui:status.success');
  expectResolvedFrom('ui:badges.foreground', 'ui:text.onAccent');
  expectResolvedFrom('ui:border.tab', 'ui:border.default');
  expectResolvedFrom('vscode:editor.overviewRuler.bracketMatchForeground', 'ui:accent.glow');
  expectResolvedFrom('vscode:editor.overviewRuler.deletedForeground', 'ui:status.error');
  expectResolvedFrom('vscode:editor.overviewRuler.infoForeground', 'ui:status.info');
  expectResolvedFrom('vscode:editor.overviewRuler.warningForeground', 'ui:status.warning');
  expectResolvedFrom('vscode:preview.result.file.foreground', 'ui:text.sidebar');
  for (const role of [
    'vscode:input.validation.errorForeground',
    'vscode:input.validation.infoForeground',
    'vscode:input.validation.warningForeground',
  ]) {
    expectResolvedFrom(role, 'ui:text.primary');
  }
});

test('color bindings reject an alias to the role itself', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-color-bindings-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const bindingsPath = path.join(root, 'source/themeColorBindings.cjs');
    const bindings = readSourceData<any>(bindingsPath);
    bindings.aliases['syntax:function'] = 'syntax:function';
    writeSourceData(bindingsPath, bindings);

    expect(() => loadThemeRepository(root)).toThrow("has redundant alias 'syntax:function'");
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a color binding cannot target a role that is bound itself', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-color-binding-chain-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const bindingsPath = path.join(root, 'source/themeColorBindings.cjs');
    const bindings = readSourceData<any>(bindingsPath);
    const [aliasedRole] = Object.keys(bindings.aliases);
    const [derivedRole] = Object.keys(bindings.derived);
    for (const [kind, boundRole] of [
      ['aliases', aliasedRole],
      ['derived', derivedRole],
    ] as const) {
      const chained = structuredClone(bindings);
      chained[kind]['syntax:function'] = boundRole;
      writeSourceData(bindingsPath, chained);

      expect(() => loadThemeRepository(root)).toThrow(
        `targets '${boundRole}', which is bound itself`
      );
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('theme recipe validation rejects incomplete or out-of-gamut color authority', () => {
  const source = loadThemeRepository().sources.find(({ slug }) => slug === 'tyrian-iris');
  expect(source).toBeDefined();
  const recipe = readDefaultThemeRecipe(source!);

  const missing = structuredClone(recipe);
  delete missing.oklch['ui:accent.primary'];
  expect(() => validateThemeRecipe(missing, source!.slug, DEFAULT_DEFINITION)).toThrow(
    'invalid oklch; missing: ui:accent.primary'
  );

  // Syntax colors are solved from targets; a recipe cannot author them.
  const authored = structuredClone(recipe);
  authored.oklch['syntax:function'] = [0.8, 0.1];
  expect(() => validateThemeRecipe(authored, source!.slug, DEFAULT_DEFINITION)).toThrow(
    'invalid oklch; unsupported: syntax:function'
  );

  const neutralChromaMissing = structuredClone(recipe);
  delete neutralChromaMissing.syntax.chroma['syntax:comment'];
  expect(() => validateThemeRecipe(neutralChromaMissing, source!.slug, DEFAULT_DEFINITION)).toThrow(
    'syntax targets chroma'
  );

  const outOfGamut = structuredClone(recipe);
  outOfGamut.oklch['ui:accent.primary'] = [0.5, 0.5];
  expect(() => resolveThemeRecipe(outOfGamut, source!.slug, DEFAULT_DEFINITION)).toThrow(
    'outside the sRGB gamut'
  );

  // Any positive chroma on a pigment without an owned hue is rejected, even below ACHROMATIC_CHROMA.
  const dawnRecipe = readDefaultThemeRecipe({ slug: 'tyrian-dawn' });
  const unownedChroma = structuredClone(dawnRecipe);
  unownedChroma.oklch['ui:text.onAccent'] = [1, 0.000002];
  expect(() => validateThemeRecipe(unownedChroma, 'tyrian-dawn', DEFAULT_DEFINITION)).toThrow(
    "pigment 'ui:text.onAccent' has chroma without an owned hue."
  );

  // Colored syntax and diagnostic pigments must own a hue in every hue profile.
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-chromatic-hue-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const familyPath = path.join(root, 'source/themeFamilyContract.cjs');
    const family = readSourceData<any>(familyPath);
    family.pigmentHues['syntax:file'].indigo = null;
    writeSourceData(familyPath, family);
    expect(() => loadThemeDefinitionContext(root)).toThrow(
      "Theme family chromatic pigment 'syntax:file' must define every hue."
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('production snapshots reject unreadable palettes while inspection snapshots preserve the violation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-safety-gate-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/ink.cjs');
    const recipe = readSourceData<any>(themePath);
    recipe.syntax.contrast.plain = 50;
    writeSourceData(themePath, recipe);

    expect(() => loadThemeRepository(root)).toThrow(
      "Theme 'tyrian-indigo' violates theme safety policy"
    );
    expect(() => collectVscodeThemeAssets(loadThemeRepository(root))).toThrow(
      "Theme 'tyrian-indigo' violates theme safety policy"
    );

    const inspection = loadThemeInspectionRepository(root);
    const source = inspection.sources.find(({ slug }) => slug === 'tyrian-indigo')!;
    const theme = inspection.themes.get(source.slug)!;
    const contract = readThemeSafetyContract(inspection.definition);
    expect(auditThemeSafety(theme, contract)).toContainEqual(
      expect.objectContaining({
        constraint: 'readable-plain-code',
        kind: 'apca-minimum-contrast',
        role: 'syntax:variable',
      })
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('color audit loads an inspection snapshot when production admission rejects the palette', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-audit-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/ink.cjs');
    const recipe = readSourceData<any>(themePath);
    recipe.syntax.contrast.plain = 50;
    writeSourceData(themePath, recipe);

    const audit = spawnSync(
      'node',
      ['scripts/themeColorAudit.mjs', `--root=${root}`, '--theme=tyrian-indigo'],
      { cwd: process.cwd(), encoding: 'utf8' }
    );

    expect(audit.status).toBe(1);
    expect(audit.stdout).toContain('tyrian-indigo: accessibility=1 violation(s)');
    expect(audit.stdout).toContain('"role":"syntax:variable"');
    expect(audit.stderr).toBe('');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('color audit rejects an empty option value instead of falling back', () => {
  for (const option of ['theme', 'root']) {
    const audit = spawnSync('node', ['scripts/themeColorAudit.mjs', `--${option}=`], {
      cwd: process.cwd(),
      encoding: 'utf8',
    });

    expect(audit.status).not.toBe(0);
    expect(audit.stdout).toBe('');
    expect(audit.stderr).toContain(`Color audit --${option} must not be empty.`);
  }
});

test('a color binding may target a role that derives an alpha from its own pigment', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-color-binding-self-derived-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const bindingsPath = path.join(root, 'source/themeColorBindings.cjs');
    const opacityPath = path.join(root, 'source/themeOpacityContract.cjs');
    const bindings = readSourceData<any>(bindingsPath);
    const opacity = readSourceData<any>(opacityPath);
    bindings.derived['ui:accent.primary'] = 'ui:accent.primary';
    opacity.opacities['ui:accent.primary'] = 'FF';
    writeSourceData(bindingsPath, bindings);
    writeSourceData(opacityPath, opacity);

    expect(() => loadThemeRepository(root)).not.toThrow();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a hue outside a theme’s semantic range is rejected', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-hue-limit-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const file = path.join(root, 'source/themeFamilyContract.cjs');
    const family = readSourceData<any>(file);
    family.pigmentHues['ui:accent.primary'].pastel = family.semanticHues['ui:accent.primary'] + 13;
    writeSourceData(file, family);
    expect(() => loadThemeRepository(root)).toThrow(
      "Theme 'tyrian-pastel' moves semantic pigment 'ui:accent.primary' outside its family hue limit."
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('production snapshots reject a duplicate bracket color at non-adjacent depths', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-bracket-gate-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/ink.cjs');
    const recipe = readSourceData<any>(themePath);
    // Gray brackets at one contrast target solve to one color.
    recipe.syntax.chroma['brackets:depth1'] = 0;
    recipe.syntax.chroma['brackets:depth3'] = 0;
    writeSourceData(themePath, recipe);

    expect(() => loadThemeRepository(root)).toThrow(
      "Theme 'tyrian-indigo' violates theme safety policy"
    );
    expect(() => buildZedThemeFamily(loadThemeRepository(root))).toThrow(
      "Theme 'tyrian-indigo' violates theme safety policy"
    );

    const inspection = loadThemeInspectionRepository(root);
    const source = inspection.sources.find(({ slug }) => slug === 'tyrian-indigo')!;
    const contract = readThemeSafetyContract(inspection.definition);
    expect(auditThemeSafety(inspection.themes.get(source.slug)!, contract)).toContainEqual({
      constraint: 'bracket-depths',
      kind: 'identical-independent-state-color',
      roles: ['brackets:depth1', 'brackets:depth3'],
    });
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('production snapshots reject pigment-reservation violations while inspection can report them', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-pigment-gate-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const familyPath = path.join(root, 'source/themeFamilyContract.cjs');
    const family = readSourceData<any>(familyPath);
    family.pigmentHues['syntax:comment'].indigo = 146;
    writeSourceData(familyPath, family);

    expect(() => loadThemeRepository(root)).toThrow('violates theme pigment policy');

    const inspection = loadThemeInspectionRepository(root);
    const source = inspection.sources.find(({ slug }) => slug === 'tyrian-indigo')!;
    const policy = readThemePigmentPolicy(inspection.definition);
    expect(auditThemePigmentPolicy(inspection.themes.get(source.slug)!, policy)).toContainEqual(
      expect.objectContaining({
        reservation: 'green-cyan-reserved',
        role: 'syntax:comment',
      })
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('the hue reservation judges roles, so rebinding a role onto a reserved pigment is rejected', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-pigment-rebind-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const bindingsPath = path.join(root, 'source/themeColorBindings.cjs');
    const bindings = readSourceData<any>(bindingsPath);
    bindings.aliases['vscode:text.subtle'] = 'ui:status.success';
    writeSourceData(bindingsPath, bindings);

    expect(() => loadThemeRepository(root)).toThrow('"role":"vscode:text.subtle"');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('production source reads keep the validated snapshot when editable files change', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-theme-snapshot-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const repository = loadThemeRepository(root);
    const source = repository.sources.find(({ slug }) => slug === 'tyrian-indigo')!;
    const theme = readSourceTheme(source, repository);
    const themePath = path.join(root, 'source/themes/ink.cjs');
    const recipe = readSourceData<any>(themePath);
    recipe.syntax.contrast.plain = 50;
    writeSourceData(themePath, recipe);

    expect(readSourceTheme(source, repository)).toBe(theme);
    expect(() => loadThemeRepository(root)).toThrow(
      "Theme 'tyrian-indigo' violates theme safety policy"
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('family relationship validation rejects syntax saturation drift', () => {
  const cases: Array<[(family: any) => void, string]> = [
    // Iris's authored colorfulness target exceeds the edited band.
    [
      (family) => {
        family.iris.syntaxSaturation = {
          minimum: 30,
          maximum: 36,
        };
      },
      "Theme recipe 'tyrian-iris' syntax colorfulness target",
    ],
    // Pastel's authored colorfulness target exceeds the edited band.
    [
      (family) => {
        family.pastel.syntaxSaturation.maximum = 32;
      },
      "Theme recipe 'tyrian-pastel' syntax colorfulness target",
    ],
    [
      (family) => {
        delete family.dawn.syntaxSaturation;
      },
      "Theme 'tyrian-dawn' must define a syntax saturation band.",
    ],
    [
      (family) => {
        family.indigo.syntaxSaturation.maximumRichness = 0.99;
      },
      "Theme 'tyrian-indigo' syntax saturation maximumRichness must be within 0 (exclusive) and 0.97.",
    ],
    [
      (family) => {
        family.pastel.syntaxSaturation = {
          minimum: 0,
          maximum: 0,
        };
      },
      "Theme 'tyrian-pastel' syntax saturation band is invalid.",
    ],
    [
      (family) => {
        family.pastel.syntaxSaturation.maximum = Number.NaN;
      },
      "Theme 'tyrian-pastel' syntax saturation band is invalid.",
    ],
  ];

  for (const [mutate, message] of cases) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-family-saturation-'));
    try {
      fs.cpSync('source', path.join(root, 'source'), { recursive: true });
      const familyPath = path.join(root, 'source/themeCatalog.cjs');
      const entries = readSourceData<any[]>(familyPath);
      const family = Object.fromEntries(entries.map((entry) => [entry.id, entry]));
      mutate(family);
      writeSourceData(familyPath, entries);

      expect(() => loadThemeRepository(root)).toThrow(message);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('family relationship validation rejects syntax hierarchy drift', () => {
  const cases: Array<[string, string, number, string]> = [
    // Leads one point above supports no longer lead.
    ['tyrian-indigo', 'lead', 46.5, "Theme 'tyrian-indigo' syntax tier 'lead' over 'support'"],
    // On a light canvas higher contrast is darker, so these declarations outrank supports.
    ['tyrian-dawn', 'structure', 74, "Theme 'tyrian-dawn' syntax tier 'support' over 'structure'"],
    // Comments as strong as declaration keywords no longer recede.
    ['tyrian-indigo', 'quiet', 40.5, "Theme 'tyrian-indigo' syntax tier 'structure' over 'quiet'"],
  ];
  for (const [slug, tier, target, message] of cases) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-family-syntax-hierarchy-'));
    try {
      fs.cpSync('source', path.join(root, 'source'), { recursive: true });
      const themePath = path.join(
        root,
        `source/themes/${DEFAULT_DEFINITION.catalog.get(slug)!.recipe}.cjs`
      );
      const theme = readSourceData<any>(themePath);
      theme.syntax.contrast[tier] = target;
      writeSourceData(themePath, theme);

      expect(() => loadThemeRepository(root)).toThrow(message);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('family relationship validation keeps the editor the lit stage', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-family-editor-stage-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/ink.cjs');
    const theme = readSourceData<any>(themePath);
    theme.oklch['ui:surface.sidebar'][0] = 0.2;
    writeSourceData(themePath, theme);

    expect(() => loadThemeRepository(root)).toThrow(
      "Theme 'tyrian-indigo' frame surface 'ui:surface.sidebar' is lighter than the editor stage."
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('family relationship validation keeps diagnostics at full saturation', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-family-diagnostics-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/ink.cjs');
    const theme = readSourceData<any>(themePath);
    theme.oklch['ui:status.error'][1] = 0.05;
    writeSourceData(themePath, theme);

    expect(() => loadThemeRepository(root)).toThrow(
      "Theme 'tyrian-indigo' diagnostic 'ui:status.error' richness"
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('family hue mappings are invariant under profile and JSON key reordering', () => {
  const baseline = loadThemeRepository();
  const resolved = (repository: ReturnType<typeof loadThemeRepository>) =>
    repository.sources.map((source) => ({
      slug: source.slug,
      theme: readSourceTheme(source, repository),
    }));
  const expected = resolved(baseline);
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-family-hue-order-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const familyPath = path.join(root, 'source/themeFamilyContract.cjs');
    const family = readSourceData<any>(familyPath);
    family.pigmentHues = Object.fromEntries(
      Object.entries(family.pigmentHues)
        .reverse()
        .map(([pigment, hues]) => [
          pigment,
          Object.fromEntries(Object.entries(hues as Record<string, unknown>).reverse()),
        ])
    );
    writeSourceData(familyPath, family);

    expect(resolved(loadThemeRepository(root))).toEqual(expected);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('family hue mappings require exactly the declared profile keys', () => {
  const cases: Array<[string, (family: any) => void, string]> = [
    [
      'missing profile',
      (family) => {
        delete family.pigmentHues['syntax:function'].dawn;
      },
      "Theme family pigment 'syntax:function' hue profiles must exactly match family hue profiles.",
    ],
    [
      'extra profile',
      (family) => {
        family.pigmentHues['syntax:function'].unowned = 42;
      },
      "Theme family pigment 'syntax:function' hue profiles must exactly match family hue profiles.",
    ],
  ];

  for (const [, mutate, message] of cases) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-family-hue-keys-'));
    try {
      fs.cpSync('source', path.join(root, 'source'), { recursive: true });
      const familyPath = path.join(root, 'source/themeFamilyContract.cjs');
      const family = readSourceData<any>(familyPath);
      mutate(family);
      writeSourceData(familyPath, family);

      expect(() => loadThemeDefinitionContext(root)).toThrow(message);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test('opacity policy owns every derived alpha once and exposes only appearance overrides', () => {
  const definition = loadThemeDefinitionContext();
  expect(definition.opacityPolicy.dark['ui:border.tab']).toBe('FF');
  expect(definition.opacityPolicy.light['ui:border.tab']).toBe('00');
  expect(definition.opacityPolicy.light['ui:editor.activeLine']).toBe(
    definition.opacityPolicy.dark['ui:editor.activeLine']
  );
  expect(
    Number.parseInt(definition.opacityPolicy.light['ui:search.match.active']!, 16)
  ).toBeLessThan(Number.parseInt(definition.opacityPolicy.dark['ui:search.match.active']!, 16));

  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-opacity-contract-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const opacityPath = path.join(root, 'source/themeOpacityContract.cjs');
    const opacity = readSourceData<any>(opacityPath);
    delete opacity.opacities['ui:selection.primary'];
    writeSourceData(opacityPath, opacity);

    expect(() => loadThemeDefinitionContext(root)).toThrow(
      'Theme opacity opacities is invalid; missing: ui:selection.primary'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('terminal and Zed generation do not require the VS Code projection file', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-neutral-projection-boundary-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });

    expect(fs.existsSync(path.join(root, 'scripts/projections/vscodeColors.cjs'))).toBe(false);
    expect(() => buildTerminalThemeAssets(loadThemeRepository(root))).not.toThrow();
    expect(() => buildZedThemeFamily(loadThemeRepository(root))).not.toThrow();
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('VS Code projection rejects invalid shapes and competing consumer ownership', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-vscode-projection-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    fs.mkdirSync(path.join(root, 'scripts/projections'), { recursive: true });
    const projectionPath = path.join(root, 'scripts/projections/vscodeColors.cjs');
    const validProjection = readSourceData<Record<string, unknown>>(
      'scripts/projections/vscodeColors.cjs'
    );

    const invalidCases: Array<[string, (projection: any) => void, string]> = [
      [
        'consumer key owner',
        (projection) => {
          projection.ui['surface.navigation'].push('focusBorder');
        },
        "color 'focusBorder' has multiple owners",
      ],
      [
        'contrast color owner',
        (projection) => {
          projection.contrastPairs[0].foreground = 'unowned.foreground';
        },
        "references unowned color 'unowned.foreground'",
      ],
      [
        'grammar scope owner',
        (projection) => {
          projection.tokenColors[1].scope.push('comment');
        },
        "grammar scope 'comment' has multiple owners",
      ],
      [
        'empty consumer key list',
        (projection) => {
          projection.ui['surface.navigation'] = [];
        },
        'must be a non-empty list of trimmed, non-empty names',
      ],
      [
        'empty grammar scope list',
        (projection) => {
          projection.tokenColors[0].scope = [];
        },
        'must be a non-empty list of trimmed, non-empty names',
      ],
      [
        'empty contrast contract',
        (projection) => {
          projection.contrastPairs = [];
        },
        'contrast contract must not be empty',
      ],
      [
        'semantic selector owner',
        (projection) => {
          projection.semanticTokenColors.push({ selector: 'parameter', role: 'syntax:type' });
        },
        "semantic token selector 'parameter' has multiple owners",
      ],
      [
        'semantic rule without effect',
        (projection) => {
          projection.semanticTokenColors.push({ selector: 'label' });
        },
        "semantic token selector 'label' sets no role or style",
      ],
      [
        'semantic rule role',
        (projection) => {
          projection.semanticTokenColors.push({ selector: 'label', role: 'syntax:keyword' });
        },
        "grammar projection references unknown role 'syntax:keyword'",
      ],
      [
        'unqualified semantic rule role',
        (projection) => {
          projection.semanticTokenColors.push({ selector: 'label', role: 'type' });
        },
        "grammar projection references unqualified role 'type'",
      ],
      [
        'unqualified grammar role',
        (projection) => {
          projection.tokenColors[0].role = 'type';
        },
        "grammar projection references unqualified role 'type'",
      ],
      [
        'grammar role outside syntax and ui',
        (projection) => {
          projection.tokenColors[0].role = 'terminal:ansi.red';
        },
        "grammar projection references terminal role 'terminal:ansi.red'",
      ],
    ];

    for (const [, mutate, message] of invalidCases) {
      const projection = structuredClone(validProjection);
      mutate(projection);
      writeSourceData(projectionPath, projection);
      expect(() => loadVscodeProjection(loadThemeDefinitionContext(root))).toThrow(message);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('VS Code generation consumes the projection from the injected repository root', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-vscode-context-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    fs.mkdirSync(path.join(root, 'scripts/projections'), { recursive: true });
    const projection = readSourceData<any>('scripts/projections/vscodeColors.cjs');
    projection.ui['surface.canvas'].push('injectedOwner.background');
    writeSourceData(path.join(root, 'scripts/projections/vscodeColors.cjs'), projection);

    const irisAsset = collectVscodeThemeAssets(loadThemeRepository(root)).find(
      (asset) => asset.path === 'apps/vscode/themes/tyrian-iris.json'
    );
    const generated = JSON.parse(irisAsset!.content) as {
      colors: Record<string, string>;
    };
    const repository = loadThemeRepository(root);
    const source = repository.sources.find(({ slug }) => slug === 'tyrian-iris')!;
    const theme = readSourceTheme(source, repository);
    expect(generated.colors['injectedOwner.background']).toBe(
      themeColor(theme, 'ui:surface.canvas')
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('a source module that is a symbolic link is rejected before it runs', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-source-module-link-'));
  const marker = path.join(root, 'ran');

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const outside = path.join(root, 'outside.cjs');
    fs.writeFileSync(
      outside,
      `require('node:fs').writeFileSync(${JSON.stringify(marker)}, '');\nmodule.exports = {};\n`
    );
    const contractPath = path.join(root, 'source/themeSafetyContract.cjs');
    fs.rmSync(contractPath);
    fs.symlinkSync(outside, contractPath);

    expect(() => loadThemeRepository(root)).toThrow('Source module must be a regular file');
    expect(fs.existsSync(marker)).toBe(false);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});
