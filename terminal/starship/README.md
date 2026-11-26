# Tyrian Night for Starship

`<variant>.toml` is the Tyrian prompt (a margin rule beside two lines: directory, branch and git state separated by dots, with toolchain logos in their brand hues right-aligned, then the prompt character) in that variant's palette (Nerd Font symbols).

Link the chosen variant as `~/.config/starship.toml` so every shell picks it up:

```sh
ln -sfn /path/to/tyrian-night/terminal/starship/tyrian-nocturne.toml ~/.config/starship.toml
```

The [fish startup files](../fish/README.md) also set `STARSHIP_CONFIG` to the linked variant.
