# vell for KDE Plasma

Generated from `source/themes/`, with no third-party base theme:

- `color-schemes/<Variant>.colors`: colour schemes.
- `plasma/desktoptheme/<Variant>/`: Plasma desktop themes.
- `union/styles/<Variant>/`: Union application style packages (Union 6.8), built from
  `source/union-css/`.

The colour scheme and Plasma theme carry colours only. Install by copying or linking, then apply:

```sh
cp desktop/kde/color-schemes/vell-indigo.colors ~/.local/share/color-schemes/
plasma-apply-colorscheme vell-indigo

cp -r desktop/kde/plasma/desktoptheme/vell-indigo ~/.local/share/plasma/desktoptheme/
plasma-apply-desktoptheme vell-indigo
```

Union reads style packages from `union/styles/` in each data directory. Install `union`, copy or
link a style, then pick it under System Settings > Application Style, or start one application
with `UNION_STYLE_NAME=vell-indigo`:

```sh
mkdir -p ~/.local/share/union/styles
cp -r desktop/kde/union/styles/vell-indigo ~/.local/share/union/styles/
```

`bun run union:smoke` opens the controls offscreen with the installed `vell-indigo` style for a
few hundred milliseconds and exits; it needs `qml6` and Union and makes no assertions.
