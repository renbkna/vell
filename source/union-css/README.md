# Union CSS Rice Source

`index.css` is the editable Union application-style entry point. It imports the component-family files in `parts/`.

The parts follow the shared [interaction contract](../../README.md#interaction-contract). Use the
shape tokens by component scale: `--vell-radius-small` for indicators, `--vell-radius-medium`
for controls and rows, `--vell-radius-large` for cards, dialogs and popups, and
`--vell-pill-radius` for fully rounded parts, such as round buttons, indicators, switches, chips,
sliders, dials, progress bars and scrollbar handles.

`scripts/desktopThemes.mjs` injects vell palette tokens into `/* VELL_GENERATED_TOKENS */` for each theme and writes each generated style as a Union style package, `desktop/kde/union/styles/<Variant>/` with `metadata.json` and `contents/css/style.css`.

Keep generated color values out of this template. Use `--vell-*` variables so hues continue to come from `source/themeFamilyContract.cjs`, per-variant lightness and chroma from `source/themes/`, aliases from `source/themeColorBindings.cjs`, and derived alpha from `source/themeOpacityContract.cjs`; role membership is owned by `source/themeRoleContract.cjs`.

Source CSS may use local `@import` rules. Generated KDE output is flattened and must not import Breeze, `kcolorscheme`, external paths, or runtime CSS files.
