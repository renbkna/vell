# vell for VS Code

vell made themes. pun intended.

![the same Rust function in Indigo, Iris, Pastel and Dawn](https://raw.githubusercontent.com/renbkna/vell/main/apps/vscode/preview.png)

**Indigo** and **Iris** share a near-black background. Indigo uses blue functions. Iris uses violet. **Pastel** has a soft plum background. **Dawn** is white.

## setup

1. search for `@id:renbkna.tyrian-night` in Extensions and install the extension.
2. run **Preferences: Color Theme** and pick a theme.

requires VS Code 1.118 or later on Linux, macOS or Windows. selecting a theme leaves the application files alone.

[settings.example.json](https://github.com/renbkna/vell/blob/HEAD/apps/vscode/settings.example.json) includes fonts, layout, terminal and language settings. copy the parts you want. `configuredByTheme` lets the theme enable semantic highlighting.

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

## syntax

with semantic highlighting on, vell colors parameters wherever the language server identifies them. it bolds function, method and type declarations tagged `declaration`. calls and references use normal weight.

vell underlines tokens marked `mutable` by rust-analyzer and strikes through tokens marked `deprecated`. where semantic tokens are missing, VS Code uses TextMate rules.

## Island UI

optional. **vell: Apply Island UI** patches VS Code’s application files. it adds animated borders, glowing file icons, an activity icon animation and widget transitions. reload when prompted.

> **before uninstalling vell**, run **vell: Restore Classic UI** and reload VS Code. check that the patch is gone. uninstalling the extension alone leaves it in place.

- with Modern UI on, VS Code keeps control of the layout. switching density or tab style still works.
- with Modern UI off, the patch also adds vell’s 24 px corners and separate activity bar.
- `workbench.reduceMotion` set to `on` stops the border, icon and entrance animations. the static glow stays.
- **Restore Classic UI** removes the vell patch. it leaves your Modern UI setting alone.

the patch needs write access to your VS Code installation. on Windows, use a per-user install. vell never asks for administrator rights. on unsupported platforms these commands leave the installation alone.

avoid applying the patch during a VS Code update. VS Code may report a corrupt installation while the patch is active.

to change the Island style, select another vell theme and run **vell: Apply Island UI** again. **vell: Repair Island UI** uses the saved style, or the active vell theme if no style is saved. startup checks use the saved style.

run **vell: Doctor Island UI** for the restore plan and recommended action. [patch details and recovery](https://github.com/renbkna/vell/blob/HEAD/apps/vscode/ISLAND.md)

<details>
<summary>moving from Tyrian Night</summary>

if your settings still say `Tyrian Indigo`, change it to `Indigo`. if you used Island UI with Night, Nocturne or Abyss, run **vell: Restore Classic UI** and reload before applying another style.

</details>

based on [vscode-dark-islands](https://github.com/bwya77/vscode-dark-islands) by [bwya77](https://github.com/bwya77).

[build instructions](https://github.com/renbkna/vell/blob/HEAD/apps/vscode/CONTRIBUTING.md) · [Apache License 2.0](https://github.com/renbkna/vell/blob/HEAD/LICENSE)
