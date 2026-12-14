# Theme preview

Open these files with the normal Tyrian Night product in VS Code and Zed after changing a source
theme. They cover dense syntax, literals, documentation, diagnostics, search, and selection without
claiming that a metric predicts attention or comfort.

For family design work, open [`zed-family-lab.html`](zed-family-lab.html) in a browser. Every card is
generated at runtime from `generated/production-family.js`, the projection produced by
`scripts/themePreview.mjs`; the page does not maintain a second palette definition. Each card
uses the same fixed editor and terminal scene so current catalog recipes can be compared directly.
Select a name to isolate a theme. Toggle editing states to compare the active line, a selected string,
a search match and a diagnostic. The Rust roles are hand-assigned. Use the actual editors for grammar,
language-server precedence and font rendering.

For UI surface elevation and UI text comparison, open [`ui-surface-guideline.html`](ui-surface-guideline.html).
It loads `generated/ui-surface-guideline.js` (also emitted by `scripts/themePreview.mjs`) and places
each theme's hand-authored UI chrome beside a non-authoritative OKLr elevation ladder and
surface-solved UI text reference. It never gates admission or overrides authored recipes; use it to
spot elevation collapses or low-contrast muted/raised pairs when tuning or adding themes.

Check the recipe against the current production theme:

- primary code is immediately readable;
- comments and punctuation recede without becoming hard to inspect;
- errors, active search, and selection interrupt syntax when their editor state is active;
- semantic pigments remain recognizable and do not look accidentally gray;
- the theme remains comfortable during ordinary work; and
- you prefer the recipe in both editors.

The color audit owns automated accessibility and brand checks. This preview owns the human design
decision; it is deliberately not a scored gate.
