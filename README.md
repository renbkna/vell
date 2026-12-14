<img src="assets/icon.png" width="104" height="104" align="right" alt="an ink swallow on a wire against a cobalt sky">

# vell

vell made themes. pun intended.

made for readability. based on color science.

UI text and terminal foregrounds are tested against WCAG AA contrast thresholds. syntax uses APCA.

<br clear="right">

![the same Rust function in Indigo, Iris, Pastel and Dawn](examples/theme-preview/generated/themes.svg)

i use **Indigo**. **Iris** has the same near-black background with violet functions and rose parameters. **Pastel** is lighter and softer. **Dawn** is white.

[Zed](#zed) · [VS Code](#vs-code) · [terminal and desktop](#terminal-and-desktop) · [color system](DESIGN.md)

## Zed

clone the repo. open the command palette in Zed and run `zed: install dev extension`. select [`apps/zed`](apps/zed).

pick a theme in the theme selector. to switch between Indigo and Dawn with your system, add this to `settings.json`.

```json
{
  "theme": {
    "mode": "system",
    "dark": "Indigo",
    "light": "Dawn"
  }
}
```

[Zed settings](apps/zed/README.md) · [example config](apps/zed/settings.example.json)

## VS Code

search for `@id:renbkna.tyrian-night` in Extensions. install the extension and run **Preferences: Color Theme**. requires VS Code 1.118 or later on Linux, macOS or Windows.

for rounded panels, enable [Modern UI](apps/vscode/README.md#modern-ui) in VS Code. all four themes color it without a patch.

> [!IMPORTANT]
> [Island UI](apps/vscode/README.md#island-ui) is optional. it patches VS Code’s application files. if you use it, run **Restore Classic UI** and reload VS Code before uninstalling.

## terminal and desktop

link the files to follow changes in your checkout. copy them if you want to keep a specific version.

| app | setup |
| --- | --- |
| terminals | [Ghostty](terminal/ghostty/README.md) · [foot](terminal/foot/README.md) |
| shell and tools | [fish](terminal/fish/README.md) · [Starship](terminal/starship/README.md) · [Atuin](terminal/atuin/README.md) · [eza](terminal/eza/README.md) |
| Linux desktops | [KDE Plasma](desktop/kde/README.md) · [Caelestia](desktop/caelestia/README.md) · [DMS](desktop/dms/README.md) · [Noctalia](desktop/noctalia/README.md) |

## moving from Tyrian Night

the extension IDs stayed the same. if your settings still say `Tyrian Indigo`, change it to `Indigo`. if you used Island UI with Night, Nocturne or Abyss, restore Classic UI and reload before applying another style.

- update your links and config files from `tyrian-indigo` to `vell-indigo`, or use the matching name for your theme.
- in fish, replace the old `tyrian-night.fish` startup link with [`vell.fish`](terminal/fish/README.md).
- KDE uses `vell-indigo` instead of `TyrianIndigo`. [Noctalia](desktop/noctalia/README.md) uses `Indigo.json`.

## development

four themes, [three recipes](source/themes). Indigo and Iris share the ink recipe. each theme has its own [hue profile](source/themeFamilyContract.cjs). the [generator](scripts/generate.mjs) uses the same colors for the editor themes, terminal files, desktop themes and the [preview](examples/theme-preview/README.md) above.

use the Bun and Node.js versions in [`package.json`](package.json). the tests also need fish on `PATH`.

```sh
bun install --frozen-lockfile
bun run generate
bun run color:audit
bun run verify
```

run `bun run color:audit -- --theme=vell-iris --diagnostics` to inspect one palette. `bun run package:vscode` builds `dist/vell.vsix`.

[report an issue](https://github.com/renbkna/vell/issues) · [Apache License 2.0](LICENSE)
