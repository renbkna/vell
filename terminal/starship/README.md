# Tyrian Night for Starship

`<variant>.toml` is the Tyrian prompt (a directory pill and git state on the first line, context right-aligned, the prompt character on the second) in that variant's palette (Nerd Font symbols).

Link the chosen variant as `~/.config/starship.toml` so every shell picks it up:

```sh
ln -sfn /path/to/tyrian-night/terminal/starship/tyrian-nocturne.toml ~/.config/starship.toml
```

The [fish startup files](../fish/README.md) also set `STARSHIP_CONFIG` to the linked variant.
