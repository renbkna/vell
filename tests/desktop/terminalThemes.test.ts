import { readSourceData, writeSourceData } from '../support/sourceData.js';
import { SOURCE_THEMES, THEME_REPOSITORY, sourceTheme } from '../support/themes.js';
import { expect, test } from 'bun:test';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { stripVTControlCharacters } from 'node:util';
import zlib from 'node:zlib';

import {
  apcaContrast,
  contrastRatio,
  hexToOklch,
  hueDistance,
} from '../../scripts/colorScience.mjs';
import { opaqueHex, opaqueHexDigits } from '../../scripts/colorUtils.mjs';
import {
  buildTerminalThemeAssets,
  syncTerminalThemeAssets,
} from '../../scripts/terminalThemes.mjs';
import { TERMINAL_ANSI_ROLES, themeColor } from '../../scripts/themeDefinition.mjs';
import { getTerminalDefaultThemeSource, loadThemeRepository } from '../../scripts/themeSources.mjs';

const assets = new Map(buildTerminalThemeAssets().map((asset) => [asset.path, asset.content]));

test('terminal theme assets match the generated neutral-role projections', () => {
  for (const [assetPath, content] of assets) {
    expect(Buffer.compare(fs.readFileSync(assetPath), Buffer.from(content))).toBe(0);
  }
});

test('each linked fish startup file finds its checkout and wires its own variant', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), `tyrian-fish-root-it's $x-`));

  try {
    const checkout = path.join(root, 'checkout');
    for (const [assetPath, content] of assets) {
      fs.mkdirSync(path.dirname(path.join(checkout, assetPath)), { recursive: true });
      fs.writeFileSync(path.join(checkout, assetPath), content);
    }
    const resolvedCheckout = fs.realpathSync(checkout);

    const functionsDir = path.join(root, 'home/functions');
    fs.mkdirSync(functionsDir, { recursive: true });
    fs.symlinkSync(
      path.join(checkout, 'terminal/fish/functions/fish_greeting.fish'),
      path.join(functionsDir, 'fish_greeting.fish')
    );
    // A stand-in fastfetch that prints the arguments the greeting passes.
    const binDir = path.join(root, 'bin');
    fs.mkdirSync(binDir);
    fs.writeFileSync(path.join(binDir, 'fastfetch'), '#!/bin/sh\nprintf "%s\\n" "$@"\n', {
      mode: 0o755,
    });

    // Switching variants replaces the one documented link, as `ln -sfn` does.
    const confDir = path.join(root, 'home/conf.d');
    const startupLink = path.join(confDir, 'tyrian-night.fish');
    fs.mkdirSync(confDir, { recursive: true });

    for (const source of SOURCE_THEMES) {
      const { slug } = source;
      fs.rmSync(startupLink, { force: true });
      fs.symlinkSync(path.join(checkout, `terminal/fish/conf.d/${slug}.fish`), startupLink);

      const fish = Bun.spawnSync(
        [
          'fish',
          '--no-config',
          '--command',
          [
            'source $argv[1]',
            'set -p fish_function_path $argv[2]',
            "echo (count (set --names --export | string match -r '^TYRIAN_NIGHT_'))",
            'printf "%s\\n" $fish_color_command $STARSHIP_CONFIG',
            'fish_greeting',
          ].join('; and '),
          startupLink,
          functionsDir,
        ],
        { env: { ...fishEnv(), TERM_PROGRAM: 'ghostty', PATH: `${binDir}:${process.env.PATH}` } }
      );

      const [exportedCount, commandColor, starshipConfig, ...fastfetchArgs] = fish.stdout
        .toString()
        .trimEnd()
        .split('\n');
      expect(fish.stderr.toString()).toBe('');
      expect(fish.exitCode).toBe(0);
      // Only fish reads these, so a child shell without the link must not inherit them.
      expect(exportedCount).toBe('0');
      expect(commandColor).toBe(
        opaqueHexDigits(themeColor(sourceTheme(source), 'syntax:function'))
      );
      expect(starshipConfig).toBe(`${resolvedCheckout}/terminal/starship/${slug}.toml`);
      expect(fastfetchArgs).toEqual([
        '--config',
        `${resolvedCheckout}/terminal/fastfetch/${slug}.jsonc`,
        '--logo',
        `${resolvedCheckout}/terminal/fastfetch/${slug}.png`,
      ]);
      for (const referenced of [starshipConfig, fastfetchArgs[1], fastfetchArgs[3]]) {
        expect(fs.existsSync(referenced!)).toBe(true);
      }
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('fish greeting prints nothing in a terminal without Kitty graphics', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-fish-plain-'));

  try {
    const greetingPath = path.join(root, 'fish_greeting.fish');
    fs.writeFileSync(greetingPath, requiredAsset('terminal/fish/functions/fish_greeting.fish'));
    // A fastfetch that would fail the test if the greeting called it.
    fs.writeFileSync(path.join(root, 'fastfetch'), '#!/bin/sh\necho called; exit 3\n', {
      mode: 0o755,
    });
    const env = Object.fromEntries(
      Object.entries(fishEnv()).filter(([name]) => !['TERM_PROGRAM', 'TERM'].includes(name))
    );
    for (const terminal of [{ TERM: 'xterm-256color' }, { TERM: 'foot', TERM_PROGRAM: 'zed' }]) {
      const fish = Bun.spawnSync(
        [
          'fish',
          '--no-config',
          '--command',
          'set -g TYRIAN_NIGHT_ROOT /nonexistent; set -g TYRIAN_NIGHT_THEME tyrian-indigo; source $argv[1]; and fish_greeting',
          greetingPath,
        ],
        { env: { ...env, ...terminal, PATH: `${root}:${process.env.PATH}` } }
      );

      expect(fish.stdout.toString()).toBe('');
      expect(fish.stderr.toString()).toBe('');
      expect(fish.exitCode).toBe(0);
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('fish greeting without the startup snippet reports the missing link', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-fish-greeting-'));

  try {
    const greetingPath = path.join(root, 'fish_greeting.fish');
    fs.writeFileSync(greetingPath, requiredAsset('terminal/fish/functions/fish_greeting.fish'));
    const fish = Bun.spawnSync(
      ['fish', '--no-config', '--command', 'source $argv[1]; and fish_greeting', greetingPath],
      { env: fishEnv() }
    );

    expect(fish.exitCode).toBe(1);
    expect(fish.stderr.toString()).toContain(
      'link a terminal/fish/conf.d/tyrian-*.fish as ~/.config/fish/conf.d/tyrian-night.fish'
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('terminal config generators require an admitted repository snapshot', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-terminal-admission-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/tyrian-nocturne.cjs');
    const recipe = readSourceData(themePath) as { syntax: { contrast: Record<string, number> } };
    recipe.syntax.contrast.plain = 50;
    writeSourceData(themePath, recipe);

    expect(() => buildTerminalThemeAssets(loadThemeRepository(root))).toThrow(
      "Theme 'tyrian-nocturne' violates theme safety policy"
    );
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('terminal generation preserves unrelated files in mixed output directories', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-terminal-ownership-'));

  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const manualFiles = [
      'terminal/fish/functions/manual.fish',
      'terminal/fish/conf.d/manual.fish',
      'terminal/fastfetch/manual.jsonc',
      'terminal/ghostty/README.md',
    ];
    for (const filePath of manualFiles) {
      fs.mkdirSync(path.dirname(path.join(root, filePath)), { recursive: true });
      fs.writeFileSync(path.join(root, filePath), 'manual\n');
    }

    syncTerminalThemeAssets(loadThemeRepository(root));

    for (const assetPath of assets.keys()) {
      expect(fs.existsSync(path.join(root, assetPath))).toBe(true);
    }
    for (const filePath of manualFiles) {
      expect(fs.readFileSync(path.join(root, filePath), 'utf8')).toBe('manual\n');
    }
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('Ghostty themes derive their palette from neutral terminal roles', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const ghosttyTheme = requiredAsset(`terminal/ghostty/themes/${source.slug}`).split('\n');
    const background = themeColor(theme, 'terminal:background');

    expect(ghosttyTheme).toContain(`background = ${themeColor(theme, 'terminal:background')}`);
    expect(ghosttyTheme).toContain(`foreground = ${themeColor(theme, 'terminal:foreground')}`);
    TERMINAL_ANSI_ROLES.forEach((role, slot) => {
      expect(ghosttyTheme).toContain(`palette = ${slot}=${themeColor(theme, role)}`);
    });
    expect(ghosttyTheme).toContain(
      `selection-background = ${opaqueHex(themeColor(theme, 'terminal:selection'), background)}`
    );
    expect(ghosttyTheme).toContain(
      `split-divider-color = ${opaqueHex(themeColor(theme, 'ui:border.default'), background)}`
    );
    expect(ghosttyTheme).toContain(
      `search-background = ${themeColor(theme, 'terminal:ansi.yellow')}`
    );
    expect(ghosttyTheme).toContain(
      `search-selected-background = ${themeColor(theme, 'terminal:ansi.magenta')}`
    );
    expect(ghosttyTheme).toContain(`search-foreground = ${background}`);
    expect(ghosttyTheme).toContain(`search-selected-foreground = ${background}`);
    expect(ghosttyTheme).toContain('palette-generate = true');
    expect(ghosttyTheme).toContain(
      `window-titlebar-background = ${themeColor(theme, 'terminal:background')}`
    );
    expect(ghosttyTheme).toContain(
      `window-titlebar-foreground = ${themeColor(theme, 'terminal:foreground')}`
    );
  }
});

test('Foot themes derive their palette from neutral terminal roles', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const footText = requiredAsset(`terminal/foot/themes/${source.slug}.ini`);
    const footTheme = footText.split('\n');

    expect(footTheme).toContain(theme.appearance === 'light' ? '[colors-light]' : '[colors-dark]');
    expect(footTheme).not.toContain(
      theme.appearance === 'light' ? '[colors-dark]' : '[colors-light]'
    );
    expect(footTheme).not.toContain(`[colors]`);
    expect(footTheme).toContain(
      `background=${opaqueHexDigits(themeColor(theme, 'terminal:background'))}`
    );
    expect(footTheme).toContain(
      `foreground=${opaqueHexDigits(themeColor(theme, 'terminal:foreground'))}`
    );
    expect(footTheme).toContain('alpha=0.82');
    expect(footTheme).toContain('blur=yes');
    TERMINAL_ANSI_ROLES.forEach((role, slot) => {
      const key = slot < 8 ? `regular${slot}` : `bright${slot - 8}`;
      expect(footTheme).toContain(`${key}=${opaqueHexDigits(themeColor(theme, role))}`);
    });
    expect(footTheme).toContain(
      `selection-background=${opaqueHexDigits(
        opaqueHex(themeColor(theme, 'terminal:selection'), themeColor(theme, 'terminal:background'))
      )}`
    );
    expect(footTheme).toContain(
      `cursor=${opaqueHexDigits(themeColor(theme, 'terminal:background'))} ${opaqueHexDigits(
        themeColor(theme, 'terminal:cursor')
      )}`
    );
    // [csd] is global in foot; in a theme file the last included variant would win.
    expect(footTheme).not.toContain('[csd]');
    expect(footText).not.toContain('#');
    expect(requiredAsset(`terminal/foot/csd/${source.slug}.ini`).split('\n')).toEqual([
      '[csd]',
      `color=ff${opaqueHexDigits(themeColor(theme, 'terminal:background'))}`,
      `button-color=ff${opaqueHexDigits(themeColor(theme, 'terminal:foreground'))}`,
      '',
    ]);
  }
});

test('Ghostty and Foot outputs are theme files only, never user configs', () => {
  const terminalConfigOutputs = [...assets.keys()].filter(
    (assetPath) =>
      /^terminal\/(?:ghostty|foot)\//u.test(assetPath) &&
      !/^terminal\/(?:ghostty\/themes|foot\/themes|foot\/csd)\//u.test(assetPath)
  );
  expect(terminalConfigOutputs).toEqual([]);
});

test('terminal READMEs name the catalog terminal defaults', () => {
  const dark = getTerminalDefaultThemeSource('dark', THEME_REPOSITORY.sources).slug;
  const light = getTerminalDefaultThemeSource('light', THEME_REPOSITORY.sources).slug;

  expect(fs.readFileSync('terminal/ghostty/README.md', 'utf8')).toContain(
    `theme = dark:${dark},light:${light}`
  );
  const footReadme = fs.readFileSync('terminal/foot/README.md', 'utf8');
  expect(footReadme).toContain(`include=~/.config/foot/themes/${dark}.ini`);
  expect(footReadme).toContain(`include=~/.config/foot/themes/${light}.ini`);
  expect(footReadme).toContain(`include=~/.config/foot/csd/${dark}.ini`);
  expect(fs.readFileSync('terminal/fish/README.md', 'utf8')).toContain(
    `terminal/fish/themes/${dark}.fish`
  );
});

test('fish selected completion descriptions are readable and quieter than completion text', () => {
  for (const { slug } of SOURCE_THEMES) {
    const fishTheme = requiredAsset(`terminal/fish/themes/${slug}.fish`);
    const [, description, background] = fishTheme.match(
      /^set -g fish_pager_color_selected_description ([0-9A-F]{6}) --background=([0-9A-F]{6})$/mu
    )!;
    const [, completion] = fishTheme.match(
      /^set -g fish_pager_color_selected_completion ([0-9A-F]{6}) --background=[0-9A-F]{6}$/mu
    )!;
    const descriptionContrast = contrastRatio(description!, background!);
    expect(descriptionContrast).toBeGreaterThanOrEqual(4.5);
    expect(descriptionContrast).toBeLessThan(contrastRatio(completion!, background!));
  }
});

test('fish selected description preserves a usable color between alpha byte steps', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-fish-selected-text-'));
  try {
    fs.cpSync('source', path.join(root, 'source'), { recursive: true });
    const themePath = path.join(root, 'source/themes/tyrian-pastel.cjs');
    const recipe = readSourceData(themePath) as { oklch: Record<string, [number, number]> };
    recipe.oklch['ui:selection.active']![0] = 0.4887;
    writeSourceData(themePath, recipe);
    const fish = buildTerminalThemeAssets(loadThemeRepository(root)).find(
      ({ path }) => path === 'terminal/fish/themes/tyrian-pastel.fish'
    )!.content;
    if (typeof fish !== 'string') throw new Error('The fish theme is a text asset.');
    const [, color, background] = fish.match(
      /^set -g fish_pager_color_selected_description ([0-9A-F]{6}) --background=([0-9A-F]{6})$/mu
    )!;
    expect(contrastRatio(color!, background!)).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio(color!, background!)).toBeLessThan(contrastRatio('DDD6E5', background!));
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test('fish themes derive shell syntax colors as session-scoped variables', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const fishTheme = requiredAsset(`terminal/fish/themes/${source.slug}.fish`);

    expect(fishTheme).toContain(
      `set -g fish_color_command ${opaqueHexDigits(themeColor(theme, 'syntax:function'))}`
    );
    expect(fishTheme).toContain(
      `set -g fish_color_param ${opaqueHexDigits(themeColor(theme, 'syntax:data'))}`
    );
    expect(fishTheme).toContain(
      `set -g fish_color_error ${opaqueHexDigits(themeColor(theme, 'ui:status.error'))} --bold --underline=curly`
    );
    expect(fishTheme).not.toContain('set -U ');
    expect(fishTheme).not.toMatch(/#[0-9A-Fa-f]{6}/u);
  }
});

test('Starship prompts select their own variant palette backed by neutral roles', () => {
  const starshipConfig = requiredAsset('terminal/starship/tyrian-night.toml');

  expect(starshipConfig).toContain('add_newline = true');
  expect(starshipConfig).toContain('format = """\n[▎](fg:accent)\\\n$username\\');
  expect(starshipConfig).toContain('$line_break\\\n[▎](fg:surface)$character"""');
  expect(starshipConfig).not.toContain('$os');
  expect(starshipConfig).not.toContain('show_always');
  expect(starshipConfig).toContain('format = "[  ·  ](fg:muted)[$symbol $branch]($style)"');
  expect(starshipConfig).toContain('stashed = ""');
  expect(starshipConfig).toContain(
    'version_format = "${raw}"\nformat = "[$symbol](fg:python) [$version](fg:muted)  "'
  );
  expect(starshipConfig).toContain(
    'format = "[$symbol](fg:docker_context) [$context](fg:muted)  "'
  );
  expect(starshipConfig).toContain('[fill]\nsymbol = " "');
  expect(starshipConfig).toContain('success_symbol = "[ ❯](fg:success)"');
  expect(starshipConfig).toContain('error_symbol = "[ ❯](fg:danger)"');
  expect(starshipConfig).toContain('[time]\ndisabled = true');
  expect(starshipConfig).toContain('[direnv]\ndisabled = false');

  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const variantConfig = requiredAsset(`terminal/starship/${source.slug}.toml`).split('\n');

    expect(variantConfig).toContain(`palette = "${source.paletteName}"`);
    expect(variantConfig.filter((line) => line.startsWith('[palettes.'))).toEqual([
      `[palettes.${source.paletteName}]`,
    ]);
    for (const [key, role] of [
      ['surface', 'ui:surface.hover'],
      ['text', 'terminal:foreground'],
      ['muted', 'ui:text.muted'],
      ['accent', 'ui:accent.primary'],
      ['focus', 'terminal:cursor'],
      ['command', 'terminal:ansi.cyan'],
      ['success', 'terminal:ansi.green'],
      ['danger', 'terminal:ansi.red'],
      ['warning', 'terminal:ansi.yellow'],
    ] as const) {
      expect(variantConfig).toContain(`${key} = "${themeColor(theme, role)}"`);
    }
    // Each logo keeps its brand's hue, sits at the lightness of the variant's accents, and
    // stays readable on the variant's background.
    const accentLightness =
      (['magenta', 'cyan', 'green', 'red', 'yellow'] as const)
        .map((name) => hexToOklch(themeColor(theme, `terminal:ansi.${name}`)).L)
        .reduce((sum, lightness) => sum + lightness, 0) / 5;
    for (const [key, brand] of [
      ['c', '#5C6BC0'],
      ['rust', '#DEA584'],
      ['golang', '#00ADD8'],
      ['nodejs', '#5FA04E'],
      ['bun', '#FBF0DF'],
      ['python', '#3776AB'],
      ['java', '#EA2D2E'],
      ['docker_context', '#2496ED'],
    ] as const) {
      const line = variantConfig.find((entry) => entry.startsWith(`${key} = "#`));
      const color = /"(#[0-9A-F]{6})"/u.exec(line ?? '')?.[1] ?? '';
      const tuned = hexToOklch(color);

      expect(hueDistance(tuned.h, hexToOklch(brand).h)).toBeLessThan(6);
      expect(Math.abs(tuned.L - accentLightness)).toBeLessThan(0.01);
      expect(apcaContrast(color, themeColor(theme, 'terminal:background'))).toBeGreaterThan(30);
    }
    const paletteStart = variantConfig.indexOf(`[palettes.${source.paletteName}]`);
    const paletteKeys = new Set(
      variantConfig.slice(paletteStart + 1).flatMap((line) => /^(\w+) = "#/u.exec(line)?.[1] ?? [])
    );
    const styleReferences = new Set(
      variantConfig
        .slice(0, paletteStart)
        .flatMap((line) => [...line.matchAll(/\b(?:fg|bg):(\w+)/gu)].map(([, name]) => name))
    );
    // Each style names a palette key, and the palette carries no key the prompt leaves unused.
    expect([...styleReferences].sort()).toEqual([...paletteKeys].sort());
  }
});

test('Fastfetch greetings are the Kitty portrait with the info block centred beside it', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const config = JSON.parse(requiredAsset(`terminal/fastfetch/${source.slug}.jsonc`));
    const muted = themeColor(theme, 'ui:text.muted');
    const types = config.modules.map((module: string | { type: string }) =>
      typeof module === 'string' ? module : module.type
    );
    const info = ['command', 'command', 'break', ...Array(4).fill('command'), 'break', 'disk'];

    // The greeting passes the variant's portrait; the config sizes it and leaves the source out.
    expect(config.logo).toMatchObject({ type: 'kitty', height: 16 });
    expect(config.logo.source).toBeUndefined();
    expect(config.display.color.output).toBe(themeColor(theme, 'terminal:foreground'));
    expect(config.display.bar.color.elapsed).toBe(themeColor(theme, 'ui:accent.primary'));
    expect(config.display.key).toEqual({ type: 'none' });
    // The info block starts where it is centred on the portrait's height.
    const lead = Math.floor((config.logo.height - info.length) / 2);
    expect(types).toEqual([...Array.from({ length: lead }, () => 'break'), ...info]);
    const dotted = config.modules[lead + 1].text;
    expect(dotted).toContain(
      `38;2;${[1, 3, 5].map((at) => Number.parseInt(muted.slice(at, at + 2), 16)).join(';')}m`
    );
    expect(dotted).toContain('%s  ·  %s  ·  %s  ·  \' "$ID"');
    expect(dotted).toContain('up %dh %dm');
    expect(config.modules.at(-1)).toMatchObject({
      folders: '/',
      format: `{#${muted}}disk  {size-percentage-bar}{#${muted}}  {size-used} / {size-total}{#}`,
    });
  }
});

test('greeting project rows list zoxide-ranked work trees with their git state', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'tyrian-greeting-projects-'));

  try {
    const git = (cwd: string, ...args: string[]) => {
      const run = Bun.spawnSync(['git', '-c', 'user.name=t', '-c', 'user.email=t@t', ...args], {
        cwd,
        env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' },
      });
      expect(run.exitCode).toBe(0);
    };
    const repo = (name: string) => {
      const dir = path.join(root, name);
      fs.mkdirSync(dir);
      git(dir, 'init', '-q');
      return dir;
    };
    // alpha: one commit pushed, one not, two changed files; beta: clean; gamma: no commits.
    const alpha = repo('alpha');
    fs.writeFileSync(path.join(alpha, 'a'), '1');
    git(alpha, 'add', 'a');
    git(alpha, 'commit', '-qm', 'one');
    git(root, 'clone', '-q', '--bare', alpha, 'alpha.git');
    git(alpha, 'remote', 'add', 'origin', path.join(root, 'alpha.git'));
    git(alpha, 'fetch', '-q', 'origin');
    git(alpha, 'branch', '-q', '--set-upstream-to', `origin/${branchOf(alpha)}`);
    fs.writeFileSync(path.join(alpha, 'b'), '2');
    git(alpha, 'add', 'b');
    git(alpha, 'commit', '-qm', 'two');
    fs.writeFileSync(path.join(alpha, 'a'), 'changed');
    fs.writeFileSync(path.join(alpha, 'c'), 'new');
    const beta = repo('beta');
    fs.writeFileSync(path.join(beta, 'a'), '1');
    git(beta, 'add', 'a');
    git(beta, 'commit', '-qm', 'one');
    const gamma = repo('gamma-with-a-long-name');
    const plain = path.join(root, 'plain');
    fs.mkdirSync(plain);

    const bin = path.join(root, 'bin');
    fs.mkdirSync(bin);
    fs.writeFileSync(
      path.join(bin, 'zoxide'),
      `#!/bin/sh\nprintf '%s\\n' '${plain}' '${alpha}' '${beta}' '${gamma}'\n`,
      { mode: 0o755 }
    );

    const config = JSON.parse(requiredAsset('terminal/fastfetch/tyrian-indigo.jsonc'));
    const projects = config.modules.filter((module: { text?: string }) =>
      module.text?.includes('zoxide')
    );
    const render = (module: { text: string }) => {
      const run = Bun.spawnSync(['sh', '-c', module.text], {
        env: { ...process.env, PATH: `${bin}:${process.env.PATH}` },
      });
      expect(run.exitCode).toBe(0);
      return stripVTControlCharacters(run.stdout.toString());
    };

    const rows = projects.map(render);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatch(/^alpha {11}2 changed {2}· {2}↑1 {2}· {2}\dm$/u);
    expect(rows[1]).toMatch(/^beta {12}clean {2}· {2}\dm$/u);
    // Names are cut to 15 characters so a row fits beside the portrait.
    expect(rows[2]).toBe('gamma-with-a-lo clean');
    // zoxide knows only three work trees, so the fourth row prints nothing and fastfetch drops it.
    expect(rows[3]).toBe('');
    fs.writeFileSync(path.join(plain, '.git'), 'gitdir: ../missing-worktree\n');
    expect(render(projects[0])).toBe('plain           unknown');
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
});

function branchOf(repository: string): string {
  return Bun.spawnSync(['git', 'branch', '--show-current'], { cwd: repository })
    .stdout.toString()
    .trim();
}

test('greeting portraits recolour one image with each variant tone ramp and cut-out', () => {
  const sourceChunks = pngChunks(new Uint8Array(fs.readFileSync('scripts/fetchPortrait.png')));
  const sourceImage = joinedImageData(sourceChunks);

  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const background = themeColor(theme, 'terminal:background');
    const chunks = pngChunks(requiredBytes(`terminal/fastfetch/${source.slug}.png`));
    const [header, palette, alpha] = chunks;

    expect(chunks.map(({ type }) => type)).toEqual(['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND']);
    expect(header!.data[9]).toBe(3);
    // The pixels are the source's grey levels, now palette indices.
    expect(joinedImageData(chunks)).toEqual(sourceImage);
    const entry = (grey: number) => [...palette!.data.subarray(grey * 3, grey * 3 + 3)];
    const rgb = (role: string) => {
      const hex = opaqueHex(themeColor(theme, role), background);
      return [1, 3, 5].map((at) => Number.parseInt(hex.slice(at, at + 2), 16));
    };
    // Black is the background, the tone at 60% of the ramp the identity accent, white the
    // strongest text colour.
    expect(entry(0)).toEqual(rgb('terminal:background'));
    for (const [channel, expected] of rgb('ui:accent.primary').entries()) {
      expect(Math.abs(entry(153)[channel]! - expected)).toBeLessThanOrEqual(1);
    }
    expect(entry(255)).toEqual(rgb('terminal:ansi.brightWhite'));
    // Dark tones are clear so the terminal shows through; light tones are opaque.
    expect([...alpha!.data.subarray(0, 13)].every((value) => value === 0)).toBe(true);
    expect([...alpha!.data.subarray(115)].every((value) => value === 255)).toBe(true);
    expect(
      [...alpha!.data].every((value, grey) => grey === 0 || value >= alpha!.data[grey - 1]!)
    ).toBe(true);
  }
});

test('eza themes give names the variant roles and quiet the metadata', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const background = themeColor(theme, 'terminal:background');
    const color = (role: string) => opaqueHex(themeColor(theme, role), background);
    const eza = requiredAsset(`terminal/eza/themes/${source.slug}.yml`).split('\n');

    expect(eza).toContain(`  normal: {foreground: "${color('terminal:foreground')}"}`);
    expect(eza).toContain(
      `  directory: {foreground: "${color('terminal:cursor')}", is_bold: true}`
    );
    expect(eza).toContain(
      `  executable: {foreground: "${color('terminal:ansi.green')}", is_bold: true}`
    );
    expect(eza).toContain(`  symlink: {foreground: "${color('terminal:ansi.cyan')}"}`);
    expect(eza).toContain(`  crypto: {foreground: "${color('terminal:ansi.red')}"}`);
    expect(eza).toContain(
      `  build: {foreground: "${color('terminal:foreground')}", is_bold: true, is_underline: false}`
    );
    for (const part of ['punctuation', 'date', 'header']) {
      expect(eza).toContain(`${part}: {foreground: "${color('ui:text.muted')}"}`);
    }
    // Directory names are text, so their colour clears the text contrast floor.
    expect(contrastRatio(color('terminal:cursor'), background)).toBeGreaterThanOrEqual(4.5);
  }
});

test('Atuin themes highlight history like the fish command line', () => {
  for (const source of SOURCE_THEMES) {
    const theme = sourceTheme(source);
    const background = themeColor(theme, 'terminal:background');
    const atuinTheme = requiredAsset(`terminal/atuin/themes/${source.slug}.toml`).split('\n');
    const fishTheme = requiredAsset(`terminal/fish/themes/${source.slug}.fish`);
    const fishColor = (name: string) =>
      `#${new RegExp(`^set -g ${name} ([0-9A-F]{6})`, 'mu').exec(fishTheme)?.[1]}`;

    // Atuin reads the theme by the name its file stem and [theme] block share.
    expect(atuinTheme).toContain(`name = "${source.slug}"`);
    for (const [meaning, fishName] of [
      ['SyntaxCommand', 'fish_color_command'],
      ['SyntaxFlag', 'fish_color_option'],
      ['SyntaxString', 'fish_color_quote'],
      ['SyntaxVariable', 'fish_color_param'],
      ['SyntaxOperator', 'fish_color_operator'],
      ['SyntaxComment', 'fish_color_comment'],
    ] as const) {
      expect(atuinTheme).toContain(`${meaning} = "${fishColor(fishName)}"`);
    }
    for (const meaning of ['AlertError', 'Title', 'Important']) {
      expect(atuinTheme).toContain(
        `${meaning} = "${opaqueHex(themeColor(theme, 'terminal:cursor'), background)}"`
      );
    }
    expect(atuinTheme).toContain(
      `Guidance = "${opaqueHex(themeColor(theme, 'ui:text.muted'), background)}"`
    );
  }
});

test('fish startup snippets leave prompt init to the user config', () => {
  for (const { slug } of SOURCE_THEMES) {
    expect(requiredAsset(`terminal/fish/conf.d/${slug}.fish`)).not.toContain('starship init');
  }
});

/** The test process's environment without a Tyrian setup inherited from the developer's shell. */
function fishEnv(): Record<string, string | undefined> {
  return Object.fromEntries(
    Object.entries(process.env).filter(([name]) => !name.startsWith('TYRIAN_NIGHT_'))
  );
}

function requiredAsset(assetPath: string): string {
  const content = assets.get(assetPath);

  if (typeof content !== 'string') {
    throw new Error(`Missing generated text asset '${assetPath}'`);
  }

  return content;
}

function requiredBytes(assetPath: string): Uint8Array {
  const content = assets.get(assetPath);

  if (!(content instanceof Uint8Array)) {
    throw new Error(`Missing generated binary asset '${assetPath}'`);
  }

  return content;
}

/** The chunks of a PNG, read by length alone so the check does not share the generator's reader. */
function pngChunks(png: Uint8Array): { type: string; data: Uint8Array }[] {
  const view = new DataView(png.buffer, png.byteOffset, png.byteLength);
  const chunks = [];
  for (let offset = 8; offset < png.length; ) {
    const length = view.getUint32(offset);
    const type = new TextDecoder().decode(png.subarray(offset + 4, offset + 8));
    const data = png.subarray(offset + 8, offset + 8 + length);
    expect(view.getUint32(offset + 8 + length)).toBe(
      zlib.crc32(png.subarray(offset + 4, offset + 8 + length))
    );
    chunks.push({ type, data });
    offset += 12 + length;
  }
  return chunks;
}

/** Decompressed image data: filter bytes and pixel rows. */
function joinedImageData(chunks: { type: string; data: Uint8Array }[]): Uint8Array {
  return new Uint8Array(
    zlib.inflateSync(
      Buffer.concat(chunks.filter(({ type }) => type === 'IDAT').map(({ data }) => data))
    )
  );
}
