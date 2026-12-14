# vell for Caelestia

Generated from `source/themes/`:

- `state/<variant>.scheme.json` and `.sequences.txt`: Caelestia's current scheme.
- `hypr/<variant>.lua` (Lua config) and `.conf` (hyprlang): Hyprland scheme modules.
- `schemes/vell/`: the scheme-registry layout, for distributions that package vell.

Apply a variant by copying (Caelestia watches these files, so links don't work):

```sh
cp desktop/caelestia/state/vell-indigo.scheme.json ~/.local/state/caelestia/scheme.json
cp desktop/caelestia/state/vell-indigo.sequences.txt ~/.local/state/caelestia/sequences.txt
cp desktop/caelestia/hypr/vell-indigo.lua ~/.config/hypr/scheme/current.lua
```

If `hyprctl -j status` reports `hyprlang`, copy the `.conf` module to `current.conf` instead.
Your Caelestia setup must already load `hypr/scheme/current`. Paths follow the upstream
[CLI](https://github.com/caelestia-dots/cli/blob/main/src/caelestia/utils/theme.py) and
[shell](https://github.com/caelestia-dots/shell/blob/main/services/Colours.qml).
