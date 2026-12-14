# vell for VS Code

vell made themes. pun intended.

**Indigo** and **Iris** share a near-black background. Indigo uses blue functions. Iris uses violet. **Pastel** has a soft plum background. **Dawn** is white.

## setup

1. search for `@id:renbkna.tyrian-night` in Extensions and install the extension.
2. run **Preferences: Color Theme** and pick a theme.

requires VS Code 1.118 or later on Linux, macOS or Windows. selecting a theme leaves the application files alone.

[settings.example.json](https://github.com/renbkna/vell/blob/HEAD/apps/vscode/settings.example.json) includes fonts, layout, terminal and language settings. copy the parts you want. `configuredByTheme` lets the theme enable semantic highlighting.

## syntax

where the language server provides semantic tokens, parameters keep their color at every use. function and type definitions are bold. calls and references use normal weight. rust-analyzer marks mutable bindings with an underline. deprecated symbols have a strikethrough. other languages use the TextMate rules.

## Modern UI

VS Code handles the rounded panels, spacing and tabs. vell colors the frames, sidebar, tab states and activity icons. no patch needed.

to use floating panels, set these in `settings.json`.

```json
{
  "workbench.experimental.modernUI": true,
  "window.density.layout": "default"
}
```

[Modern UI](https://code.visualstudio.com/docs/configure/custom-layout#_layout-density) is experimental. compact density removes the gaps and rounded corners. older builds without Modern UI use the classic theme colors.

## Island UI

optional. run **vell: Apply Island UI** for animated borders, glowing file icons, the activity icon animation and widget transitions. reload the window when prompted.

- with Modern UI on, VS Code keeps control of the layout. switching density or tab style still works.
- with Modern UI off, the patch also adds vell’s 24 px corners and separate activity bar.
- `workbench.reduceMotion` set to `on` stops the border, icon and entrance animations. the static glow stays.
- **Restore Classic UI** removes the vell patch. it leaves your Modern UI setting alone.

the patch needs write access to your VS Code installation. on Windows, use a per-user install. vell never asks for administrator rights. on unsupported platforms these commands leave the installation alone.

if you used Island UI with Night, Nocturne or Abyss, restore Classic UI and reload before applying a different style.

> [!WARNING]
> before uninstalling vell, run **vell: Restore Classic UI** and reload VS Code. check that the patch is gone. uninstalling the extension alone leaves the patch in place.

- **Apply Island UI** adds a stylesheet, links it in `workbench.html` and updates the checksum in `product.json`. vell checks the target files, backup hashes and write access first. avoid running it during a VS Code update.
- **Repair Island UI** reapplies your saved style. startup checks use the same setting.
- **Doctor Island UI** shows the state of each install, the restore plan and the recommended action.
- **Restore Classic UI** uses backups only when the manifest and hashes match. otherwise it removes the patch and repairs the checksum.

if a command stops halfway through, run it again. vell replaces files atomically, writes the stylesheet before linking it and removes the link before cleanup. one per-user lock serializes changes across windows. Linux and macOS keep the lock at `~/.tyrian-night/island.lock`. Windows uses a named pipe. the original paths and markers let vell recognize older patches.

if VS Code is read-only, check the permissions with your package manager or administrator. then retry Repair or Restore. VS Code may report a corrupt installation while the patch is active.

based on [vscode-dark-islands](https://github.com/bwya77/vscode-dark-islands) by [bwya77](https://github.com/bwya77).

## build

from the repository root

```sh
bun install --frozen-lockfile
bun run verify:vscode
bun run package:vscode
```

`apps/vscode/package.json` owns extension metadata, dependencies and the `bundle` script. `scripts/generatedContracts.mjs` writes its `main`, `icon`, `files` and `contributes.themes`: paths come from `scripts/vscodePackageLayout.mjs`, the copied LICENSE and icon from `scripts/vscodePackageAssets.mjs`, and theme labels from the theme catalog. Edit those sources, not `package.json`. A new `bundle` entry needs its output added to the layout.

## license

[Apache License 2.0](https://github.com/renbkna/vell/blob/HEAD/LICENSE)
