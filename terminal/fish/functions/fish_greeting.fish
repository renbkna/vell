function fish_greeting
    if not set -q VELL_ROOT VELL_THEME
        echo "fish_greeting: link a terminal/fish/conf.d/vell-*.fish as ~/.config/fish/conf.d/vell.fish" >&2
        return 1
    end
    contains -- "$TERM_PROGRAM" ghostty WezTerm; or test "$TERM" = xterm-kitty; or return 0
    fastfetch --config $VELL_ROOT/terminal/fastfetch/$VELL_THEME.jsonc --logo $VELL_ROOT/terminal/fastfetch/$VELL_THEME.png
end
