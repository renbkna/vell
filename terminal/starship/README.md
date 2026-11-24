# Tyrian Night for Starship

`<variant>.toml` is the Tyrian prompt (identity badge + hairline rail) in that variant's palette (Nerd Font symbols).

Link the chosen variant as `~/.config/starship.toml` so every shell picks it up:

```sh
ln -sfn /path/to/tyrian-night/terminal/starship/tyrian-nocturne.toml ~/.config/starship.toml
```

The [fish startup files](../fish/README.md) also set `STARSHIP_CONFIG` to the linked variant.
