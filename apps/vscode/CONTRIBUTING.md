# building vell for VS Code

use the Bun and Node.js versions in the [root package.json](../../package.json). from the repository root, run

```sh
bun install --frozen-lockfile
bun run package:vscode
```

this runs `bun run verify:vscode` before writing `dist/vell.vsix`. run the verification command alone to skip packaging.

## Marketplace preview

the Marketplace packager restricts SVG images. when the [generated comparison](../../examples/theme-preview/generated/themes.svg) changes, render it with librsvg from the repository root and commit the PNG alongside it.

```sh
rsvg-convert examples/theme-preview/generated/themes.svg -o apps/vscode/preview.png
```

## package layout

`apps/vscode/package.json` owns extension metadata, dependencies and the `bundle` script. `scripts/generatedContracts.mjs` writes its `main`, `icon`, `files` and `contributes.themes`: paths come from `scripts/vscodePackageLayout.mjs`, the copied LICENSE and icon from `scripts/vscodePackageAssets.mjs`, and theme labels from the theme catalog. Edit those sources, not `package.json`. A new `bundle` entry needs its output added to the layout.
