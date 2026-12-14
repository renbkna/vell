<img src="assets/icon.png" width="104" height="104" align="right" alt="An ink swallow perched on a wire against a cobalt sky">

# Indigo, Iris, Pastel & Dawn

Four color themes for [Zed](#zed) and [VS Code](#vs-code), with matching [terminal and desktop colors](#terminal-and-desktop).

<br clear="right">

![Rust syntax in Indigo, Iris, Pastel and Dawn](examples/theme-preview/generated/themes.svg)

**Indigo** and **Iris** share the same near-black background. Look at `label` and `to_string`. Indigo uses cobalt for functions and seafoam for strings. Iris uses violet for functions, rose for parameters and apricot for numbers. **Pastel** lifts the background to a soft plum. **Dawn** puts dark ink on white.

[Preview editing states](examples/theme-preview/README.md) · [Color system](DESIGN.md) · [Report an issue](https://github.com/renbkna/tyrian-night/issues)

## Zed

Run **zed: install dev extension** from the command palette and select [`apps/zed`](apps/zed) in your checkout. Open the theme selector and choose a theme by name.

To follow your system appearance, merge this setting into `settings.json`.

```json
{
  "theme": {
    "mode": "system",
    "dark": "Indigo",
    "light": "Dawn"
  }
}
```

The [Zed guide](apps/zed/README.md) covers semantic highlighting, bracket colors and optional typography settings.

## VS Code

In Extensions, search for `@id:renbkna.tyrian-night`. Run **Preferences: Color Theme** to choose a theme. The extension supports VS Code 1.118 or later on Linux, macOS and Windows.

> [!IMPORTANT]
> Color themes work on their own. [Island UI](apps/vscode/README.md#island-ui) is an optional patch to VS Code’s application files. If you enabled it, run **Restore Classic UI** and reload VS Code before uninstalling.

## Terminal and desktop

Link or copy the generated files for each app. A symlink follows updates to your checkout. A copied file stays at the version you installed.

| Target | Setup guides |
| --- | --- |
| Terminals | [Ghostty](terminal/ghostty/README.md) · [foot](terminal/foot/README.md) |
| Shell and tools | [fish](terminal/fish/README.md) · [Starship](terminal/starship/README.md) · [Atuin](terminal/atuin/README.md) · [eza](terminal/eza/README.md) |
| Linux desktops | [KDE Plasma](desktop/kde/README.md) · [Caelestia](desktop/caelestia/README.md) · [DMS](desktop/dms/README.md) · [Noctalia](desktop/noctalia/README.md) |

## Theme names in older settings

In your editor, replace names such as `Tyrian Indigo` with `Indigo`. Night, Nocturne and Abyss have retired. If one of those themes has an active Island patch, restore Classic UI and reload before applying another style.

For terminal and desktop links, use `tyrian-indigo` or `tyrian-iris` in place of retired IDs. KDE uses `TyrianIndigo` and `TyrianIris`. [Noctalia](desktop/noctalia/README.md) uses the short palette names.

## Development

All four themes come from [one catalog](source/themeCatalog.cjs) and [three recipes](source/themes). Indigo and Iris share the ink recipe and use different hues. Pastel and Dawn each have a separate recipe. The [generator](scripts/generate.mjs) resolves each palette once, checks it, then writes the editor, terminal, desktop and preview files. The Rust comparison above uses those same colors. Its token roles are assigned by hand, so highlighting can vary with your editor and language server.

Use the Bun and Node.js versions in [`package.json`](package.json). The full test suite also needs fish on `PATH`.

```sh
bun install --frozen-lockfile
bun run generate
bun run color:audit
bun run verify
```

For a detailed report on one theme, run `bun run color:audit -- --theme=tyrian-iris --diagnostics`. To build the VS Code package, run `bun run package:vscode`. [CI](.github/workflows/ci.yml) runs the full gate on Linux and checks the VS Code package on all three platforms.

## License

[Apache License 2.0](LICENSE) © [renbkna](https://github.com/renbkna)
