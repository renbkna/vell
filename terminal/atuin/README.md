# Tyrian Night for Atuin

`themes/<variant>.toml` colours Atuin's history search in that variant: commands are highlighted like the [fish](../fish/README.md) command line, times are muted, and the selected row takes the cursor colour.

Link the chosen variant into Atuin's theme directory and name it in `~/.config/atuin/config.toml`:

```sh
mkdir -p ~/.config/atuin/themes
ln -sfn /path/to/tyrian-night/terminal/atuin/themes/tyrian-nocturne.toml ~/.config/atuin/themes/tyrian-nocturne.toml
```

```toml
[theme]
name = "tyrian-nocturne"
```
