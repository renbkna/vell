# Theme design

## Color roles

- Indigo uses cobalt functions, icy types, seafoam strings and gold literals. Iris uses violet functions, periwinkle types, rose parameters, green strings and apricot literals. In both themes, selected list rows carry the accent while pressed controls keep their charcoal surface. Search matches and text selection use distinct opacities.
- Pastel and Dawn use purple control flow, violet types, green strings and peach literals. Search uses amber and selection uses the theme accent.
- Errors use salmon, warnings amber and success green. The pigment policy reserves the OKLCH hue interval from 100° through 205° for green roles.
- ANSI names are protocol slots. Each theme owns their colors.
- Brackets use six distinct colors in the quiet syntax tier.

## From source to screen

A theme starts with a row in [the catalog](source/themeCatalog.cjs). Each row selects a recipe, an appearance, a colorfulness band and a column of [hues](source/themeFamilyContract.cjs). Indigo and Iris share [ink.cjs](source/themes/ink.cjs). [Pastel](source/themes/pastel.cjs) and [Dawn](source/themes/dawn.cjs) each have their own recipe.

For example, to change just Iris function calls and definitions, edit the `iris` value of `syntax:function` in the hue table. To change how strongly functions and control flow stand out in both near-black themes, edit the ink recipe’s `lead` contrast target.

### Syntax

The [solver](scripts/syntaxSolver.mjs) finds lightness and chroma for each syntax role on its own canvas. The role’s hue stays fixed. The recipe provides the contrast target, a CAM16 colorfulness target and OKLCH chroma for near-neutral pigments.

| Role | Minimum contrast magnitude (Lc) | Treatment |
| --- | ---: | --- |
| Plain identifiers | 70 | Standard APCA |
| Functions and control flow | 45 | Definitions are bold and control flow is italic |
| Types, data, strings, literals, emphasis and links | 45 | Colorfulness capped at 80% of the lead target |
| Declarations and imports | 40 | Colorfulness capped at 75% of the lead target |
| Comments, documentation, punctuation and brackets | 30 | Six distinct bracket colors |

Plain text, achromatic text and dark text on light backgrounds use APCA-W3. For chromatic text on a dark background, the project’s adjusted metric uses 35% of the Hellwig–Fairchild lightness lift with canvas-derived viewing conditions. The 35% factor is a design choice.

The solver limits chroma against the sRGB gamut and scales the lower end of the colorfulness band when a ceiling compresses it. It checks the resulting 8-bit colors. The generator then checks the spacing between tiers, label contrast on specific surfaces, and whether independent states remain distinct after compositing.

Symbolic operators and namespace prefixes use secondary text. Word operators such as `typeof` use the declaration color. Diagnostic marks use saturated red and amber so they interrupt code without competing with ordinary syntax.

### Verification

Run `bun run color:audit -- --theme=vell-iris --diagnostics` for one palette. The report separates safety and pigment-policy violations from measurements such as OKLab distances and simulated color-vision differences. Use the [editor scenes](examples/theme-preview/README.md) to judge readability in context.

The [README comparison](examples/theme-preview/generated/themes.svg) and [interactive preview](examples/theme-preview/zed-family-lab.html) share the same resolved palette. Both use hand-assigned syntax roles. Check the real editor for grammar scopes, language-server overrides, font weight and selection behavior.

## Interaction states

Each product maps these states to its available controls.

- Hover changes the local surface and may add a low-chroma neutral border; pressed uses a stronger active surface; checked or selected uses a persistent low-chroma accent surface.
- Keyboard focus adds an outline without replacing hover, press, selection or validation state.
- Saturated accent is reserved for keyboard focus, primary actions, progress and compact indicators; destructive actions keep semantic red.
- Small radii for indicators, medium for controls and rows, large for cards, dialogs and popups.
- The editor is the lit stage: activity bar, title and status bars, side bar, panel and tab strip are never lighter than it. Pastel and Dawn have a darker frame. Iris and Indigo use subtle borders at near-black lightness. The active tab and breadcrumbs share the editor surface, Island UI uses the darkest frame color as its backdrop, and popups, inputs and hover states sit above the editor.

The VS Code projection maps these states explicitly (toolbar actions, checkboxes, radios, input options, action bar, status bar, command center, chat, notebooks, tests, agent UI) and leaves high-contrast-only defaults such as `contrastBorder` unset.

### VS Code Modern UI

[The native theme keys](https://code.visualstudio.com/api/references/theme-color#modern-ui-colors) color the workbench even when Island UI is disabled. The shell follows the navigation surface. The active editor tab shares the canvas. Active pane tabs and activity items use the selected row color. VS Code composites tab action backgrounds from the final tab fills so user overrides still work.

The optional stylesheet keeps decoration separate from layout. Only Classic receives the panel offsets and custom tab and activity bar geometry. Check both workbench modes after a VS Code update, since its CSS classes are internal. In Modern UI, compare the bounds of the editor, sidebar and panel before and after Apply. Check the project heading, Timeline, search, the command palette and a terminal in both densities. Switch activity icons with motion enabled, then check that reduced motion stops the animations. Restore the disposable installation after testing.

## Source files and generated products

- `source/*.cjs` are typed data modules: `bun run check` rejects shape errors and unknown fields; loaders validate only cross-file references and value ranges.
- `source/themeRoleContract.cjs`: role membership.
- `source/themeCatalog.cjs`: theme names, order, appearance, defaults, recipe selection, hue limits, saturation bands and Island effects.
- `source/islandEffects.cjs`: hand-tuned Island effect profiles (shadows, borders, glow opacity); colors come from roles.
- `source/themeColorBindings.cjs`: role aliases and alpha derivations; unlisted roles own one opaque pigment.
- `source/themeOpacityContract.cjs`: the family opacity policy, with appearance-only overrides.
- `source/themeFamilyContract.cjs`: pigment vocabulary, reference hues, hue profiles and syntax tiers with contrast steps and colorfulness ceilings.
- `source/themePigmentPolicy.cjs`: the green-through-cyan reservation.
- `source/themes/`: each recipe's OKLCH lightness and chroma for UI, terminal and status pigments, plus its syntax targets.
- `source/themeSafetyContract.cjs`: hard contrast and state-identity requirements for every catalog theme.
- `scripts/colorScience.mjs`: policy-free sRGB, contrast, OKLab/OKLCH, distance and richness math.
- `scripts/projections/`: consumer-specific key and grammar mappings.
- `scripts/generate.mjs`: the generator registry (`bun run generate`; `--check`, `--product`, `--tracked`, `--untracked`).
- `source/union-css/`: reusable component geometry and interaction rules.
- `examples/theme-preview/`: the real-editor inspection corpus and a generated workbench; guidance, not a scored gate.
- `apps/vscode/` and `apps/zed/`: the editor products.
- `terminal/` and `desktop/`: generated assets, committed for use from a checkout; `bun run verify` fails when they are stale.

Island code: `islandShell.ts` orchestrates commands, `islandPatchPlan.ts` derives the ordered file changes and checks patch invariants, `islandFileSystem.ts` writes them atomically, `islandRegistry.ts` owns desired state, discovery and quarantine, and `islandLock.ts` gives every mutating command one per-user OS lock. Each command records its intent, then converges the files, so rerunning an interrupted one completes it. Startup reconciliation and Repair run as the single `converge` command, reading and acting on the saved style under that lock.
