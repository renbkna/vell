// @ts-check

import fs from 'node:fs';
import path from 'node:path';

import {
  contrastRatio,
  hexToLinearRgb,
  hexToOklch,
  linearToSrgbChannel,
  maximumSrgbChroma,
  oklchToHex,
} from './colorScience.mjs';
import { opaqueHex, opaqueHexDigits, parseHexColor, toHexByte } from './colorUtils.mjs';
import { syncGeneratedAssets } from './generatedAssets.mjs';
import { recolourGreyscalePng } from './indexedPng.mjs';
import { themeColor as requireThemeColor, TERMINAL_ANSI_ROLES } from './themeDefinition.mjs';
import { loadThemeRepository, readSourceTheme } from './themeSources.mjs';

const defaultRepoRoot = path.resolve(import.meta.dirname, '..');
/**
 * The greeting portrait's tones: assets/tyrian-fetch.webp at 480x480 in greyscale, darkened
 * towards a soft oval around the head so the cut-out has no edge. It sits beside the generator,
 * so a build needs nothing beyond the theme sources. Made with:
 *   magick assets/tyrian-fetch.webp -resize 480x480 -colorspace gray \
 *     \( -size 480x480 xc:black -fx 'dd=hypot(i-w/2,j-h*0.46)/(w*0.5); xx=clamp((dd-0.50)/0.46);
 *        yy=clamp((j/h-0.70)/0.30); (1-xx*xx*(3-2*xx))*(1-yy*yy*(3-2*yy))' \) \
 *     -compose multiply -composite -strip -define png:color-type=0 -depth 8 -interlace none \
 *     scripts/fetchPortrait.png
 */
const FETCH_PORTRAIT_SOURCE = path.join(import.meta.dirname, 'fetchPortrait.png');
// Tone positions (0 black, 1 white) of the portrait's colour ramp. The source is a grainy
// photocopy, so the lowest and highest tones are noise and clip to the ramp's ends.
const PORTRAIT_RAMP = Object.freeze({ black: 0.06, accent: 0.6, white: 0.96 });
// Opacity rises smoothly from none to full across these tones, so dark areas show the glass.
const PORTRAIT_OPACITY = Object.freeze({ clear: 0.05, opaque: 0.45 });
// The greeting's logo height in terminal rows; fastfetch keeps the portrait's aspect.
const FASTFETCH_LOGO_ROWS = 16;
// The greeting lists this many of the git work trees zoxide ranks highest.
const GREETING_PROJECTS = 4;
const GHOSTTY_THEMES_DIRECTORY = 'terminal/ghostty/themes';
const FOOT_THEMES_DIRECTORY = 'terminal/foot/themes';
// foot's [csd] section is global, not per color theme, so title-bar colors are a separate include.
const FOOT_CSD_DIRECTORY = 'terminal/foot/csd';
const FISH_THEMES_DIRECTORY = 'terminal/fish/themes';
// Each variant's startup snippet derives the checkout root from this directory's depth.
const FISH_STARTUP_DIRECTORY = 'terminal/fish/conf.d';
// Users link the chosen variant under this one name, so switching replaces the link.
const FISH_STARTUP_LINK_NAME = 'tyrian-night.fish';
const FISH_GREETING_ASSET_PATH = 'terminal/fish/functions/fish_greeting.fish';
const FASTFETCH_CONFIG_DIRECTORY = 'terminal/fastfetch';
const STARSHIP_CONFIG_DIRECTORY = 'terminal/starship';
const ATUIN_THEMES_DIRECTORY = 'terminal/atuin/themes';
const EZA_THEMES_DIRECTORY = 'terminal/eza/themes';

/**
 * Starship toolchain modules in prompt order: the Nerd Font logo, the colour its brand uses,
 * and the variable shown after it. The prompt shows the brand's hue only; see toolchainColor.
 */
const STARSHIP_TOOLCHAINS = Object.freeze({
  c: { symbol: '', brand: '#5C6BC0', value: '$version' },
  rust: { symbol: '', brand: '#DEA584', value: '$version' },
  golang: { symbol: '', brand: '#00ADD8', value: '$version' },
  nodejs: { symbol: '', brand: '#5FA04E', value: '$version' },
  bun: { symbol: '', brand: '#FBF0DF', value: '$version' },
  python: { symbol: '', brand: '#3776AB', value: '$version' },
  java: { symbol: '', brand: '#EA2D2E', value: '$version' },
  docker_context: { symbol: '', brand: '#2496ED', value: '$context' },
});
// The accents whose mean lightness and chroma every toolchain colour takes.
const STARSHIP_ACCENT_ROLES = Object.freeze([
  'terminal:ansi.magenta',
  'terminal:ansi.cyan',
  'terminal:ansi.green',
  'terminal:ansi.red',
  'terminal:ansi.yellow',
]);

/**
 * @typedef {import('./themeDefinition.mjs').ThemeDefinition} ThemeDefinition
 * @typedef {import('./themeSources.mjs').ThemeSource} ThemeSource
 * @typedef {import('./generatedAssets.mjs').GeneratedAsset} GeneratedAsset
 */

// Directories without a match (the theme directories and foot's csd/) are fully generated.
// The others share their directory with user files; every slug starts with `tyrian-`, so the
// generator reserves `tyrian-*.<ext>` there, plus the one greeting file it names.
const TERMINAL_GENERATED_OWNERSHIP = [
  { directory: GHOSTTY_THEMES_DIRECTORY },
  { directory: FOOT_THEMES_DIRECTORY },
  { directory: FOOT_CSD_DIRECTORY },
  { directory: FISH_THEMES_DIRECTORY },
  { directory: FISH_STARTUP_DIRECTORY, match: /^tyrian-[^/]+\.fish$/u },
  { directory: FASTFETCH_CONFIG_DIRECTORY, match: /^tyrian-[^/]+\.(?:jsonc|png)$/u },
  { directory: STARSHIP_CONFIG_DIRECTORY, match: /^tyrian-[^/]+\.toml$/u },
  { directory: ATUIN_THEMES_DIRECTORY },
  { directory: EZA_THEMES_DIRECTORY },
  { file: FISH_GREETING_ASSET_PATH },
];

/**
 * @param {string} [repoRoot]
 * @returns {GeneratedAsset[]}
 */
export function buildTerminalThemeAssets(repoRoot = defaultRepoRoot) {
  const repository = loadThemeRepository(repoRoot);
  const portrait = fs.readFileSync(FETCH_PORTRAIT_SOURCE);
  const sourceThemes = repository.sources.map((source) => ({
    source,
    theme: readSourceTheme(source, repository),
  }));

  return [
    ...sourceThemes.flatMap(({ source, theme }) => [
      {
        path: `${GHOSTTY_THEMES_DIRECTORY}/${source.slug}`,
        content: buildGhosttyTheme(theme),
      },
      {
        path: `${FOOT_THEMES_DIRECTORY}/${source.slug}.ini`,
        content: buildFootTheme(theme),
      },
      {
        path: `${FOOT_CSD_DIRECTORY}/${source.slug}.ini`,
        content: buildFootCsd(theme),
      },
      {
        path: `${FISH_THEMES_DIRECTORY}/${source.slug}.fish`,
        content: buildFishTheme(theme),
      },
      {
        path: `${FISH_STARTUP_DIRECTORY}/${source.slug}.fish`,
        content: buildFishStartupConfig(source),
      },
      {
        path: `${FASTFETCH_CONFIG_DIRECTORY}/${source.slug}.jsonc`,
        content: buildFastfetchConfig(theme),
      },
      {
        path: `${FASTFETCH_CONFIG_DIRECTORY}/${source.slug}.png`,
        content: recolourGreyscalePng(portrait, portraitPalette(theme)),
      },
      {
        path: `${STARSHIP_CONFIG_DIRECTORY}/${source.slug}.toml`,
        content: buildStarshipConfig(source, theme),
      },
      {
        path: `${ATUIN_THEMES_DIRECTORY}/${source.slug}.toml`,
        content: buildAtuinTheme(source, theme),
      },
      {
        path: `${EZA_THEMES_DIRECTORY}/${source.slug}.yml`,
        content: buildEzaTheme(theme),
      },
    ]),
    {
      path: FISH_GREETING_ASSET_PATH,
      content: buildFishGreetingFunction(),
    },
  ];
}

/**
 * @param {string} repoRoot
 * @param {{ check?: boolean }} [options]
 * @returns {string[]}
 */
export function syncTerminalThemeAssets(repoRoot, options = {}) {
  return syncGeneratedAssets(buildTerminalThemeAssets(repoRoot), repoRoot, {
    check: options.check,
    ownership: TERMINAL_GENERATED_OWNERSHIP,
  });
}

/**
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildGhosttyTheme(theme) {
  const background = opaqueRoleColor(theme, 'terminal:background');
  const foreground = opaqueRoleColor(theme, 'terminal:foreground');
  const selectionBackground = opaqueRoleColor(theme, 'terminal:selection');

  return [
    ...TERMINAL_ANSI_ROLES.map(
      (role, index) => `palette = ${index}=${opaqueRoleColor(theme, role)}`
    ),
    `background = ${background}`,
    `foreground = ${foreground}`,
    `cursor-color = ${opaqueRoleColor(theme, 'terminal:cursor')}`,
    `cursor-text = ${background}`,
    `selection-background = ${selectionBackground}`,
    `selection-foreground = ${foreground}`,
    `split-divider-color = ${opaqueRoleColor(theme, 'ui:border.default')}`,
    // Ghostty's own search colours are a fixed yellow and orange.
    `search-background = ${opaqueRoleColor(theme, 'terminal:ansi.yellow')}`,
    `search-foreground = ${background}`,
    `search-selected-background = ${opaqueRoleColor(theme, 'terminal:ansi.magenta')}`,
    `search-selected-foreground = ${background}`,
    // Derives indices 16-255 from the 16 above, so palette-indexed programs match the theme.
    'palette-generate = true',
    `window-titlebar-background = ${background}`,
    `window-titlebar-foreground = ${foreground}`,
    '',
  ].join('\n');
}

/**
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildFootTheme(theme) {
  const background = opaqueRoleColor(theme, 'terminal:background');
  const foreground = opaqueRoleColor(theme, 'terminal:foreground');

  // TERMINAL_ANSI_ROLES lists the eight regular colors, then their bright forms.
  const ansiColors = TERMINAL_ANSI_ROLES.map(
    (role, index) =>
      `${index < 8 ? 'regular' : 'bright'}${index % 8}=${opaqueHexDigits(opaqueRoleColor(theme, role))}`
  );

  return [
    theme.appearance === 'light' ? '[colors-light]' : '[colors-dark]',
    `foreground=${opaqueHexDigits(foreground)}`,
    `background=${opaqueHexDigits(background)}`,
    'alpha=0.82',
    'blur=yes',
    ...ansiColors,
    `cursor=${opaqueHexDigits(background)} ${opaqueHexDigits(opaqueRoleColor(theme, 'terminal:cursor'))}`,
    `selection-foreground=${opaqueHexDigits(foreground)}`,
    `selection-background=${opaqueHexDigits(opaqueRoleColor(theme, 'terminal:selection'))}`,
    '',
  ].join('\n');
}

/**
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildFootCsd(theme) {
  return [
    '[csd]',
    `color=ff${opaqueHexDigits(opaqueRoleColor(theme, 'terminal:background'))}`,
    `button-color=ff${opaqueHexDigits(opaqueRoleColor(theme, 'terminal:foreground'))}`,
    '',
  ].join('\n');
}

/**
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildFishTheme(theme) {
  const foreground = fishRoleColor(theme, 'terminal:foreground');
  const selectionBackground = fishRoleColor(theme, 'ui:selection.active');
  const muted = fishRoleColor(theme, 'ui:text.muted');
  const selectedDescription = fishSelectedDescription(
    muted,
    foreground,
    selectionBackground,
    theme.name
  );

  const fishColors = [
    ['fish_color_normal', foreground],
    ['fish_color_command', fishRoleColor(theme, 'syntax:function')],
    ['fish_color_keyword', fishRoleColor(theme, 'syntax:control')],
    ['fish_color_quote', fishRoleColor(theme, 'syntax:string')],
    ['fish_color_redirection', fishRoleColor(theme, 'terminal:ansi.blue')],
    ['fish_color_end', fishRoleColor(theme, 'terminal:ansi.magenta')],
    ['fish_color_error', `${fishRoleColor(theme, 'ui:status.error')} --bold --underline=curly`],
    ['fish_color_param', fishRoleColor(theme, 'syntax:data')],
    ['fish_color_valid_path', `${fishRoleColor(theme, 'terminal:ansi.green')} --underline`],
    ['fish_color_option', fishRoleColor(theme, 'terminal:ansi.yellow')],
    ['fish_color_comment', fishRoleColor(theme, 'syntax:comment')],
    ['fish_color_selection', `${foreground} --background=${selectionBackground}`],
    ['fish_color_operator', fishRoleColor(theme, 'terminal:ansi.magenta')],
    ['fish_color_escape', fishRoleColor(theme, 'terminal:ansi.yellow')],
    ['fish_color_autosuggestion', muted],
    ['fish_color_cwd', fishRoleColor(theme, 'terminal:ansi.cyan')],
    ['fish_color_cwd_root', fishRoleColor(theme, 'ui:status.error')],
    ['fish_color_user', fishRoleColor(theme, 'terminal:ansi.magenta')],
    ['fish_color_host', fishRoleColor(theme, 'terminal:ansi.blue')],
    ['fish_color_host_remote', fishRoleColor(theme, 'terminal:ansi.yellow')],
    ['fish_color_status', fishRoleColor(theme, 'ui:status.error')],
    ['fish_color_cancel', `${fishRoleColor(theme, 'ui:status.error')} --reverse`],
    ['fish_color_search_match', `${foreground} --background=${selectionBackground}`],
    ['fish_color_history_current', `${fishRoleColor(theme, 'terminal:ansi.cyan')} --bold`],
    ['fish_pager_color_progress', muted],
    ['fish_pager_color_prefix', `${fishRoleColor(theme, 'terminal:ansi.cyan')} --bold`],
    ['fish_pager_color_completion', foreground],
    ['fish_pager_color_description', muted],
    ['fish_pager_color_selected_background', `--background=${selectionBackground}`],
    [
      'fish_pager_color_selected_prefix',
      `${fishRoleColor(theme, 'terminal:ansi.cyan')} --bold --background=${selectionBackground}`,
    ],
    ['fish_pager_color_selected_completion', `${foreground} --background=${selectionBackground}`],
    [
      'fish_pager_color_selected_description',
      `${selectedDescription} --background=${selectionBackground}`,
    ],
  ];

  return `${fishColors.map(([name, value]) => `set -g ${name} ${value}`).join('\n')}\n`;
}

/**
 * Preserve as much of the muted color as the selected row allows. The
 * description clears the text floor within the completion's contrast.
 * @param {string} muted
 * @param {string} foreground
 * @param {string} background
 * @param {string} themeName
 */
function fishSelectedDescription(muted, foreground, background, themeName) {
  const minimumContrast = 4.5;
  const completionContrast = contrastRatio(foreground, background);
  if (completionContrast < minimumContrast) {
    throw new Error(
      `Fish selection text in '${themeName}' cannot reach ${minimumContrast}:1 contrast.`
    );
  }
  const start = parseHexColor(muted);
  const end = parseHexColor(foreground);
  const channels = /** @type {const} */ (['red', 'green', 'blue']);
  const deltas = channels.map((channel) => end[channel] - start[channel]);
  // Channel rounding changes at half-byte crossings. Sampling each interval
  // visits even the colors that exist for less than one encoded alpha step.
  const crossings = deltas.flatMap((delta) =>
    Array.from({ length: Math.abs(delta) }, (_, index) => (index + 0.5) / Math.abs(delta))
  );
  const bounds = [0, ...new Set(crossings.sort((left, right) => left - right)), 1];
  for (let index = 1; index < bounds.length; index += 1) {
    const share = (bounds[index - 1] + bounds[index]) / 2;
    const color = channels
      .map((channel, offset) => toHexByte(start[channel] + deltas[offset] * share))
      .join('');
    const contrast = contrastRatio(color, background);
    if (contrast >= minimumContrast && contrast < completionContrast) return color;
  }
  // Some selected rows leave no quieter readable color along this blend.
  return foreground;
}

/**
 * A variant's startup snippet owns TYRIAN_NIGHT_ROOT and TYRIAN_NIGHT_THEME: it resolves its
 * own path, so a copy-free symlink from fish's conf.d into the checkout finds the checkout
 * wherever it lives, and the snippet that FISH_STARTUP_LINK_NAME points at selects the
 * variant. Only fish reads those two, so they stay unexported; Starship reads STARSHIP_CONFIG.
 *
 * @param {ThemeSource} source
 * @returns {string}
 */
function buildFishStartupConfig(source) {
  const toRoot = `${FISH_STARTUP_DIRECTORY}/${source.slug}.fish`
    .split('/')
    .map(() => ' | path dirname')
    .join('');

  return [
    `# Resolves symlinks, then climbs from <root>/${FISH_STARTUP_DIRECTORY}/${source.slug}.fish to <root>.`,
    `set -g TYRIAN_NIGHT_ROOT (path resolve (status current-filename)${toRoot})`,
    `set -g TYRIAN_NIGHT_THEME ${source.slug}`,
    `source $TYRIAN_NIGHT_ROOT/${FISH_THEMES_DIRECTORY}/$TYRIAN_NIGHT_THEME.fish`,
    `set -gx STARSHIP_CONFIG $TYRIAN_NIGHT_ROOT/${STARSHIP_CONFIG_DIRECTORY}/$TYRIAN_NIGHT_THEME.toml`,
    '',
  ].join('\n');
}

/**
 * The greeting needs Kitty graphics for its portrait. fastfetch cannot tell whether a terminal
 * has them (its auto mode prints the PNG as text elsewhere), so the greeting runs only in the
 * terminals that announce them and prints nothing in the others.
 *
 * @returns {string}
 */
function buildFishGreetingFunction() {
  return [
    'function fish_greeting',
    '    if not set -q TYRIAN_NIGHT_ROOT TYRIAN_NIGHT_THEME',
    `        echo "fish_greeting: link a ${FISH_STARTUP_DIRECTORY}/tyrian-*.fish as ~/.config/fish/conf.d/${FISH_STARTUP_LINK_NAME}" >&2`,
    '        return 1',
    '    end',
    '    contains -- "$TERM_PROGRAM" ghostty WezTerm; or test "$TERM" = xterm-kitty; or return 0',
    `    fastfetch --config $TYRIAN_NIGHT_ROOT/${FASTFETCH_CONFIG_DIRECTORY}/$TYRIAN_NIGHT_THEME.jsonc --logo $TYRIAN_NIGHT_ROOT/${FASTFETCH_CONFIG_DIRECTORY}/$TYRIAN_NIGHT_THEME.png`,
    'end',
    '',
  ].join('\n');
}

/**
 * The portrait's palette, one entry per grey level of FETCH_PORTRAIT_SOURCE: colour runs in
 * linear light from the background through the identity accent to the strongest text colour,
 * and opacity follows PORTRAIT_OPACITY. On a light variant the strongest text is dark, so the
 * portrait reads as a negative.
 *
 * @param {ThemeDefinition} theme
 * @returns {import('./indexedPng.mjs').PaletteEntry[]}
 */
function portraitPalette(theme) {
  const [background, accent, white] = [
    'terminal:background',
    'ui:accent.primary',
    'terminal:ansi.brightWhite',
  ].map((role) => hexToLinearRgb(opaqueRoleColor(theme, role)));
  const toByte = (/** @type {number} */ linear) => Math.round(255 * linearToSrgbChannel(linear));
  const unit = (/** @type {number} */ value) => Math.min(1, Math.max(0, value));

  return Array.from({ length: 256 }, (_, grey) => {
    const tone = unit(
      (grey / 255 - PORTRAIT_RAMP.black) / (PORTRAIT_RAMP.white - PORTRAIT_RAMP.black)
    );
    const [from, to, share] =
      tone < PORTRAIT_RAMP.accent
        ? [background, accent, tone / PORTRAIT_RAMP.accent]
        : [accent, white, (tone - PORTRAIT_RAMP.accent) / (1 - PORTRAIT_RAMP.accent)];
    const [red, green, blue] = from.map((channel, index) =>
      toByte(channel + (to[index] - channel) * share)
    );
    const cover = unit(
      (grey / 255 - PORTRAIT_OPACITY.clear) / (PORTRAIT_OPACITY.opaque - PORTRAIT_OPACITY.clear)
    );
    return { red, green, blue, alpha: Math.round(255 * cover * cover * (3 - 2 * cover)) };
  });
}

/**
 * The shell command (fastfetch runs it with sh) that prints the rank-th git work tree zoxide
 * knows, by its score: the directory name (cut to 15 characters), then the changed files in the
 * warning colour, 'clean' or 'unknown' if status failed, unpushed commits as '↑N', and the last commit's
 * age (4m, 8h, 5d, 6w, 1y), separated by muted dots. The row stays short enough to sit beside the
 * portrait in a half-width window. It prints nothing when zoxide knows fewer work trees.
 *
 * @param {number} rank 1 for the highest score
 * @param {string} mutedSgr
 * @param {string} warningSgr
 * @returns {string}
 */
function greetingProject(rank, mutedSgr, warningSgr) {
  return [
    `M=$(printf '${mutedSgr}'); Y=$(printf '${warningSgr}')`,
    `d=$(zoxide query -l 2>/dev/null | while IFS= read -r p; do [ -e "$p/.git" ] && printf '%s\\n' "$p"; done | sed -n '${rank}p')`,
    '[ -n "$d" ] || exit 0',
    // Stream the count. Only a successful status appends 'ok', never a porcelain record.
    `n=$({ git -C "$d" status --porcelain 2>/dev/null && echo ok; } | awk 'END { if ($0 == "ok") print NR - 1 }')`,
    `a=$(git -C "$d" rev-list --count '@{u}..HEAD' 2>/dev/null || echo 0)`,
    't=$(git -C "$d" log -1 --format=%ct 2>/dev/null)',
    'case "$n" in "") s="${Y}unknown" ;; 0) s="${M}clean" ;; *) s="$Y$n changed" ;; esac',
    'if [ "$a" -gt 0 ]; then s="$s$M  ·  $Y↑$a"; fi',
    'if [ -n "$t" ]; then e=$(($(date +%s) - t)); if [ "$e" -lt 3600 ]; then t="$((e / 60))m"; elif [ "$e" -lt 86400 ]; then t="$((e / 3600))h"; elif [ "$e" -lt 604800 ]; then t="$((e / 86400))d"; elif [ "$e" -lt 31536000 ]; then t="$((e / 604800))w"; else t="$((e / 31536000))y"; fi; s="$s$M  ·  $t"; fi',
    `printf '%-16.15s%s' "\${d##*/}" "$s"`,
  ].join('; ');
}

/**
 * The greeting is the portrait with the info block centred beside it: the user, then os,
 * session, shell and uptime on one dotted line, a gap, the projects of greetingProject, a gap,
 * and disk. Memory is left out: the desktop bar shows it.
 *
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildFastfetchConfig(theme) {
  const text = opaqueRoleColor(theme, 'terminal:foreground');
  const muted = opaqueRoleColor(theme, 'ui:text.muted');
  const mutedSgr = `\\033[38;2;${rgbTriplet(muted)}m`;
  const warningSgr = `\\033[38;2;${rgbTriplet(opaqueRoleColor(theme, 'terminal:ansi.yellow'))}m`;
  const info = [
    // Lines no single module prints, so each is a command.
    { type: 'command', key: ' ', text: `printf '\\033[1m%s' "$USER"` },
    {
      type: 'command',
      key: ' ',
      text: `. /etc/os-release; printf '${mutedSgr}%s  ·  %s  ·  %s  ·  ' "$ID" "\${XDG_CURRENT_DESKTOP:-tty}" "\${SHELL##*/}"; awk '{printf "up %dh %dm", $1/3600, $1%3600/60}' /proc/uptime`,
    },
    'break',
    // One module per row: fastfetch starts a module's second output line at column 0, over the
    // logo, and leaves out a module that prints nothing.
    ...Array.from({ length: GREETING_PROJECTS }, (_, index) => ({
      type: 'command',
      key: ' ',
      text: greetingProject(index + 1, mutedSgr, warningSgr),
    })),
    'break',
    // fastfetch resets the colour after a bar, so the format sets it again for the numbers.
    {
      type: 'disk',
      key: ' ',
      folders: '/',
      format: `{#${muted}}disk  {size-percentage-bar}{#${muted}}  {size-used} / {size-total}{#}`,
    },
  ];
  const config = {
    $schema: 'https://github.com/fastfetch-cli/fastfetch/raw/master/doc/json_schema.json',
    logo: {
      type: 'kitty',
      height: FASTFETCH_LOGO_ROWS,
      padding: {
        top: 0,
        left: 1,
        right: 5,
      },
    },
    display: {
      separator: '',
      color: {
        output: text,
      },
      key: {
        type: 'none',
      },
      bar: {
        char: {
          elapsed: '━',
          total: '─',
        },
        border: {
          left: '',
          right: '',
        },
        color: {
          elapsed: opaqueRoleColor(theme, 'ui:accent.primary'),
          total: opaqueRoleColor(theme, 'ui:border.default'),
        },
        width: 14,
      },
      // The {…percentage-bar} placeholders draw nothing unless bars are a percent type.
      percent: {
        type: ['bar'],
      },
    },
    // Empty rows above the info block put it at the middle of the portrait's height.
    modules: [
      ...Array.from({ length: Math.floor((FASTFETCH_LOGO_ROWS - info.length) / 2) }, () => 'break'),
      ...info,
    ],
  };

  return `${JSON.stringify(config, null, 2)}\n`;
}

/**
 * @param {ThemeSource} source
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildStarshipConfig(source, theme) {
  return [
    '"$schema" = "https://starship.rs/config-schema.json"',
    '',
    `palette = "${source.paletteName}"`,
    'add_newline = true',
    '',
    // A margin rule runs down both lines: the identity accent beside the context, dim beside the input.
    // $fill pushes what is only sometimes there to the right edge.
    'format = """',
    '[▎](fg:accent)\\',
    '$username\\',
    '$hostname\\',
    '$directory\\',
    '$git_branch\\',
    '$git_status\\',
    '$fill\\',
    '$status\\',
    '$cmd_duration\\',
    '$jobs\\',
    '$direnv\\',
    ...Object.keys(STARSHIP_TOOLCHAINS).map((module) => `$${module}\\`),
    '$line_break\\',
    '[▎](fg:surface)$character"""',
    '',
    // Starship's default shows the user only for root, over SSH, or when it differs from the login.
    '[username]',
    'style_user = "fg:muted"',
    'style_root = "bold fg:danger"',
    'format = "[$user]($style)"',
    '',
    '[hostname]',
    'ssh_only = true',
    'style = "fg:muted"',
    'format = "[@$hostname ]($style)"',
    '',
    '[directory]',
    'style = "bold fg:text"',
    'read_only = " 󰌾"',
    'read_only_style = "fg:danger"',
    'format = "[$path]($style)[$read_only]($read_only_style)"',
    'truncation_length = 3',
    'truncation_symbol = ""',
    '',
    ...Object.entries(STARSHIP_TOOLCHAINS).flatMap(([module, { symbol, value }]) => [
      `[${module}]`,
      `symbol = "${symbol}"`,
      ...(value === '$version' ? ['version_format = "${raw}"'] : []),
      `format = "[$symbol](fg:${module}) [${value}](fg:muted)  "`,
      '',
    ]),
    '[git_branch]',
    'symbol = ""',
    'style = "fg:command"',
    'format = "[  ·  ](fg:muted)[$symbol $branch]($style)"',
    '',
    // Stashes are not part of the working state the prompt reports, so their marker is empty.
    '[git_status]',
    'style = "fg:warning"',
    'format = "([  ·  ](fg:muted)[$conflicted$staged$modified$renamed$deleted$untracked$ahead_behind]($style))"',
    'stashed = ""',
    'ahead = "↑"',
    'behind = "↓"',
    'diverged = "↑↓"',
    '',
    '[fill]',
    'symbol = " "',
    '',
    '[status]',
    'disabled = false',
    'symbol = "󰅖"',
    'style = "fg:danger"',
    'format = "[$symbol $status]($style)  "',
    '',
    '[cmd_duration]',
    'min_time = 2000',
    'style = "fg:muted"',
    'format = "[$duration]($style)  "',
    '',
    '[direnv]',
    'disabled = false',
    'style = "fg:muted"',
    'format = "[direnv $loaded]($style)  "',
    '',
    '[jobs]',
    'style = "fg:focus"',
    'format = "[$number running]($style)  "',
    '',
    '[time]',
    'disabled = true',
    '',
    '[character]',
    'success_symbol = "[ ❯](fg:success)"',
    'error_symbol = "[ ❯](fg:danger)"',
    'vimcmd_symbol = "[ ❮](fg:focus)"',
    '',
    '[line_break]',
    'disabled = false',
    '',
    ...buildStarshipPalette(source.paletteName, theme),
  ].join('\n');
}

/**
 * History commands take the roles the fish theme gives the command line, so a command looks the
 * same typed and recalled. Atuin draws the selected row in AlertError and the search match in
 * AlertWarn; they get the cursor colour and the warning colour. Titles take the cursor colour
 * too: it is the identity colour that text can use.
 *
 * @param {ThemeSource} source
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildAtuinTheme(source, theme) {
  const muted = opaqueRoleColor(theme, 'ui:text.muted');
  const colors = {
    Base: opaqueRoleColor(theme, 'terminal:foreground'),
    Title: opaqueRoleColor(theme, 'terminal:cursor'),
    Important: opaqueRoleColor(theme, 'terminal:cursor'),
    Guidance: muted,
    Annotation: muted,
    Muted: muted,
    AlertInfo: opaqueRoleColor(theme, 'terminal:ansi.green'),
    AlertWarn: opaqueRoleColor(theme, 'terminal:ansi.yellow'),
    AlertError: opaqueRoleColor(theme, 'terminal:cursor'),
    SyntaxCommand: opaqueRoleColor(theme, 'syntax:function'),
    SyntaxFlag: opaqueRoleColor(theme, 'terminal:ansi.yellow'),
    SyntaxString: opaqueRoleColor(theme, 'syntax:string'),
    SyntaxVariable: opaqueRoleColor(theme, 'syntax:data'),
    SyntaxOperator: opaqueRoleColor(theme, 'terminal:ansi.magenta'),
    SyntaxComment: opaqueRoleColor(theme, 'syntax:comment'),
  };

  return [
    '[theme]',
    `name = "${source.slug}"`,
    '',
    '[colors]',
    ...Object.entries(colors).map(([meaning, color]) => `${meaning} = "${color}"`),
    '',
  ].join('\n');
}

/**
 * eza's theme.yml for a variant. Names keep the foreground colour unless their kind matters at a
 * glance: directories in the identity text colour, executables green, symlinks cyan, keys and
 * certificates red, archives yellow; temporary and compiled files and the listing's metadata
 * recede. Build files (README, Makefile, package.json) are bold, without eza's default
 * underline. Permissions, sizes, users and git columns keep eza's ANSI colours, which follow the
 * terminal theme.
 *
 * @param {ThemeDefinition} theme
 * @returns {string}
 */
function buildEzaTheme(theme) {
  const text = opaqueRoleColor(theme, 'terminal:foreground');
  const muted = opaqueRoleColor(theme, 'ui:text.muted');
  const identity = opaqueRoleColor(theme, 'terminal:cursor');
  const green = opaqueRoleColor(theme, 'terminal:ansi.green');
  const cyan = opaqueRoleColor(theme, 'terminal:ansi.cyan');
  const red = opaqueRoleColor(theme, 'terminal:ansi.red');
  const yellow = opaqueRoleColor(theme, 'terminal:ansi.yellow');
  const style = (/** @type {string} */ color, /** @type {string} */ extra = '') =>
    `{foreground: "${color}"${extra}}`;
  const bold = ', is_bold: true';

  return [
    'filekinds:',
    `  normal: ${style(text)}`,
    `  directory: ${style(identity, bold)}`,
    `  symlink: ${style(cyan)}`,
    `  pipe: ${style(muted)}`,
    `  block_device: ${style(yellow)}`,
    `  char_device: ${style(yellow)}`,
    `  socket: ${style(muted)}`,
    `  special: ${style(muted)}`,
    `  executable: ${style(green, bold)}`,
    `  mount_point: ${style(identity, bold)}`,
    'file_type:',
    ...['image', 'video', 'music', 'lossless', 'document', 'source'].map(
      (kind) => `  ${kind}: ${style(text)}`
    ),
    `  crypto: ${style(red)}`,
    `  compressed: ${style(yellow)}`,
    `  temp: ${style(muted)}`,
    `  compiled: ${style(muted)}`,
    `  build: ${style(text, `${bold}, is_underline: false`)}`,
    `symlink_path: ${style(cyan)}`,
    `broken_symlink: ${style(red)}`,
    `broken_path_overlay: ${style(red)}`,
    `control_char: ${style(red)}`,
    ...['punctuation', 'date', 'inode', 'blocks', 'header', 'octal', 'flags'].map(
      (part) => `${part}: ${style(muted)}`
    ),
    '',
  ].join('\n');
}

/**
 * @param {string} paletteName
 * @param {ThemeDefinition} theme
 * @returns {string[]}
 */
function buildStarshipPalette(paletteName, theme) {
  const palette = {
    surface: opaqueRoleColor(theme, 'ui:surface.hover'),
    text: opaqueRoleColor(theme, 'terminal:foreground'),
    muted: opaqueRoleColor(theme, 'ui:text.muted'),
    // The identity accent marks; focus is the identity colour that text in it can use.
    accent: opaqueRoleColor(theme, 'ui:accent.primary'),
    focus: opaqueRoleColor(theme, 'terminal:cursor'),
    command: opaqueRoleColor(theme, 'terminal:ansi.cyan'),
    success: opaqueRoleColor(theme, 'terminal:ansi.green'),
    danger: opaqueRoleColor(theme, 'terminal:ansi.red'),
    warning: opaqueRoleColor(theme, 'terminal:ansi.yellow'),
    ...Object.fromEntries(
      Object.entries(STARSHIP_TOOLCHAINS).map(([module, { brand }]) => [
        module,
        toolchainColor(theme, brand),
      ])
    ),
  };

  return [
    `[palettes.${paletteName}]`,
    ...Object.entries(palette).map(([name, value]) => `${name} = "${value}"`),
    '',
  ];
}

/**
 * A brand colour tuned to the variant: the brand's hue, at the mean lightness and chroma of the
 * variant's accents, with no more chroma than the brand has or sRGB holds there. A logo keeps
 * the colour it is known by without being brighter or more saturated than the rest of the prompt.
 *
 * @param {ThemeDefinition} theme
 * @param {string} brand '#RRGGBB'
 * @returns {string}
 */
function toolchainColor(theme, brand) {
  const accents = STARSHIP_ACCENT_ROLES.map((role) => hexToOklch(opaqueRoleColor(theme, role)));
  const mean = (/** @type {'L' | 'C'} */ channel) =>
    accents.reduce((sum, accent) => sum + accent[channel], 0) / accents.length;
  const { C, h } = hexToOklch(brand);
  const L = mean('L');

  return oklchToHex({ L, C: Math.min(C, mean('C'), maximumSrgbChroma(L, h)), h }).toUpperCase();
}

/**
 * @param {string} hex '#RRGGBB'
 * @returns {string} 'R;G;B', as an SGR truecolor parameter takes it
 */
function rgbTriplet(hex) {
  const { red, green, blue } = parseHexColor(hex);
  return `${red};${green};${blue}`;
}

/**
 * @param {ThemeDefinition} theme
 * @param {string} qualifiedRole
 * @returns {string}
 */
function opaqueRoleColor(theme, qualifiedRole) {
  return opaqueHex(
    requireThemeColor(theme, qualifiedRole),
    requireThemeColor(theme, 'terminal:background')
  );
}

/**
 * @param {ThemeDefinition} theme
 * @param {string} qualifiedRole
 * @returns {string}
 */
function fishRoleColor(theme, qualifiedRole) {
  return opaqueHexDigits(opaqueRoleColor(theme, qualifiedRole));
}
