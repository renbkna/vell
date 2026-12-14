# vell for Zed

four themes. **Indigo** and **Iris** share a near-black background. **Pastel** is softer. **Dawn** is white.

run `zed: install dev extension` from the command palette and select this directory. choose a theme by name.

## settings

[settings.example.json](settings.example.json) pairs Indigo with Dawn. it also includes font, bracket, inlay hint and semantic token settings. copy the parts you want into your Zed settings.

if your settings still say `Tyrian Indigo`, change it to `Indigo`. the extension ID is still `tyrian-night-theme`.

## publishing

for the Zed extension registry, use the [vell repository](https://github.com/renbkna/vell) with `path = "apps/zed"`.
