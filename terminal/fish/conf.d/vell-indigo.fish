# Resolves symlinks, then climbs from <root>/terminal/fish/conf.d/vell-indigo.fish to <root>.
set -g VELL_ROOT (path resolve (status current-filename) | path dirname | path dirname | path dirname | path dirname)
set -g VELL_THEME vell-indigo
source $VELL_ROOT/terminal/fish/themes/$VELL_THEME.fish
set -gx STARSHIP_CONFIG $VELL_ROOT/terminal/starship/$VELL_THEME.toml
