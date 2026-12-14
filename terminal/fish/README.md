# Tyrian Night for fish

fish colours the command line (syntax, autosuggestions, pager); the terminal and Starship colour
the rest.

Link one variant's startup file as `tyrian-night.fish`, plus the greeting. From the checkout root
(rerun with another variant to switch; needs fish 3.5+ and fastfetch):

```fish
mkdir -p ~/.config/fish/conf.d ~/.config/fish/functions
ln -sfn (path resolve terminal/fish/conf.d/tyrian-nocturne.fish) ~/.config/fish/conf.d/tyrian-night.fish
ln -sfn (path resolve terminal/fish/functions/fish_greeting.fish) ~/.config/fish/functions/fish_greeting.fish
```

The startup file finds the checkout through its link, sources the variant's fish theme and sets
`STARSHIP_CONFIG` to its [prompt](../starship/README.md); `config.fish` still runs
`starship init fish | source`. The greeting runs fastfetch with the variant's portrait, cut out
so the terminal shows through, beside the user, system and uptime, the four git work trees zoxide ranks highest with their
changed files, unpushed commits (↑) and the age of the last commit, and disk. If Git cannot
read a work tree's status, the greeting shows `unknown`. The portrait
needs Kitty graphics, so the greeting runs only in Ghostty, kitty and WezTerm and prints nothing
in other terminals.

Colours only:

```fish
source /path/to/tyrian-night/terminal/fish/themes/tyrian-nocturne.fish
```

Themes use `set -g`, so they never rewrite universal variables.
