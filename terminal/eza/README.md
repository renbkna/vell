# Tyrian Night for eza

`themes/<variant>.yml` colours eza listings in that variant: directories in the identity colour,
executables, symlinks, keys and archives by kind, the rest in the foreground colour, and dates,
headers and punctuation muted. Build files stay bold without eza's underline.

Link the chosen variant as eza's theme (eza 0.20+):

```sh
mkdir -p ~/.config/eza
ln -sfn /path/to/tyrian-night/terminal/eza/themes/tyrian-nocturne.yml ~/.config/eza/theme.yml
```
