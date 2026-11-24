# Tyrian Night for Noctalia

`palettes/` holds one [Noctalia](https://noctalia.dev) v5 custom palette (Format 2) per dark Tyrian
variant, grouped under `"base": "Tyrian"`. Each pairs its dark variant with **Tyrian Dawn** as its
`light` block, and carries Tyrian's exact terminal ANSI palette for Noctalia's app templates.

Link the palettes you want into `~/.config/noctalia/palettes/`:

```sh
mkdir -p ~/.config/noctalia/palettes
ln -s "$PWD/desktop/noctalia/palettes/Tyrian Abyss.json" ~/.config/noctalia/palettes/
ln -s "$PWD/desktop/noctalia/palettes/Tyrian Nocturne.json" ~/.config/noctalia/palettes/
ln -s "$PWD/desktop/noctalia/palettes/Tyrian Night.json" ~/.config/noctalia/palettes/
ln -s "$PWD/desktop/noctalia/palettes/Tyrian Pastel.json" ~/.config/noctalia/palettes/
ln -s "$PWD/desktop/noctalia/palettes/Tyrian Indigo.json" ~/.config/noctalia/palettes/
```

Activate a palette from **Settings → Theme → Custom**, via IPC:

```sh
noctalia msg color-scheme-set custom "Tyrian Abyss"
```

or in `~/.config/noctalia/config.toml`:

```toml
[theme]
source = "custom"
custom_palette = "Tyrian Abyss"
```
