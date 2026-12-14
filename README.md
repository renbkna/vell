# Tyrian Night

One visual system exported to editor, terminal and Linux desktop products. Neutral theme roles live in `source/`; every consumer file is a generated projection and never feeds back into the palette.

## Products and Support

| Product | Supported systems | Mutation level | Product contract |
|---|---|---:|---|
| VS Code color themes | VS Code 1.118+ on Linux, macOS, and Windows | Standard extension install | [`apps/vscode/README.md`](apps/vscode/README.md) |
| VS Code Island UI | Linux, macOS, Windows | Patches the VS Code application | [`apps/vscode/README.md#island-ui`](apps/vscode/README.md#island-ui) |
| Zed themes | Systems supported by Zed | Standard theme extension | [`apps/zed/README.md`](apps/zed/README.md) |
| Terminal and desktop files | Wherever each target accepts them | Files you link or copy from the checkout | Component README files |

The root `package.json` owns the Bun version (`packageManager`) and the Node.js floor (`engines`); CI reads both.

### Safety Before Apply

- The VS Code and Zed color themes install through the editors' normal extension mechanisms and patch nothing.
- Island UI is a separate, opt-in patch of VS Code's application files; Doctor and the restore-before-uninstall warning are part of its contract.
- Nothing here writes terminal or desktop configuration; you link or copy those files yourself.

## Family

Nocturne and Indigo are the two starting points. [Compare the five themes](examples/theme-preview/README.md) with the same code, selections and search results.

| Theme | Character |
|---|---|
| **Nocturne** | Very dark plum with jewel tones and bright control flow. The default for dark examples and terminal exports. |
| **Indigo** | Near-black ink with cool white text, deep blue and violet code, and cobalt focus. |
| **Night** | Nocturne's hues on a lighter, smoky plum canvas with gentler syntax. |
| **Pastel** | Pale tints and a brighter dusk canvas with a soft frame. |
| **Dawn** | Nocturne's semantic roles on white, with a lavender-gray frame. The light default. |

### Moving from Abyss

Abyss has retired. Select **Tyrian Nocturne** in Zed and VS Code. For linked terminal and desktop files, replace `tyrian-abyss` with `tyrian-nocturne` or `TyrianAbyss` with `TyrianNocturne` in the link target and update your selected theme. For Noctalia use `Tyrian Nocturne.json`. If you used the Abyss Island patch, restore Classic UI and reload before switching. The repository does not edit your settings.

### Color roles

- Nocturne, Night, Pastel and Dawn use purple for identity and control flow, blue for functions, violet for types, rose for data, green for strings and peach for literals. Indigo shifts toward cooler hues with seafoam strings and gold literals.
- Indigo uses deep blue for selected list rows. Pressed controls keep their charcoal surface. Search matches use the blue accent at different opacities from text selection.
- The other four themes use warm amber for search. Selection uses the identity accent. Errors remain salmon, warnings amber and success green. The pigment policy reserves the OKLCH hue interval from 100° through 205° for green roles.
- ANSI names are protocol slots. Each theme owns their colors.
- Brackets use six distinct colors in the quiet syntax tier.

## Palette

- **Family.** Nocturne and Night share a hue profile. Pastel and Dawn stay close to Nocturne. Indigo has its own cool profile. Each recipe owns the contrast of plain identifiers, functions and control flow, supporting syntax, declarations and quiet marks.
- **Derived syntax.** Each recipe sets contrast targets per syntax tier, a CAM16 colorfulness target, and OKLCH chroma for near-neutral pigments. The solver derives syntax and bracket colors against the editor canvas. Plain text, achromatic text, and dark-on-light text use standard APCA-W3. For light-on-dark chromatic text, Tyrian applies 35% of the Hellwig et al. (2022) lightness lift as a design parameter, using revised chroma and canvas-derived CIECAM16 viewing conditions.
- **Matte lightness.** In the near-black variants colored code sits at jewel-tone brightness while plain text stays bright: H-K compensation lets deep blues, cyans, and violets keep their natural richness without washing toward white or clipping to neon.
- **Colorfulness bands.** [The family contract](source/themeFamilyContract.cjs) sets the allowed CAM16 colorfulness and matte gamut ceiling for each theme. The solver checks the final 8-bit colors before returning them. Each generation command solves and audits the family once, then shares that snapshot across projections.
- **Syntax ladder** (`syntaxHierarchy`, H-K APCA against the canvas): control flow and functions lead; types, data, strings, literals and Markdown emphasis and links support; declaration and import keywords sit below; comments, documentation, punctuation and bracket pairs recede furthest. Symbolic operators and module/namespace path qualifiers use neutral secondary text (`ui:text.secondary`) so logic operators stay readable and import prefixes do not outshine concrete types; word operators (`typeof`, `new`, Python's `and`) belong to declarations.
- **Weight & style.** Function and type definitions are bold where defined; calls and references keep normal weight in VS Code and Zed. Control-flow keywords (`if`, `match`, `return`, `for`) are italic so branches stand apart from upright declarations without adding hue clutter.
- **Colorfulness ceilings.** A vivid color reads louder than its contrast suggests, so lower tiers cap colored pigments at a share of the theme's CAM16 colorfulness `M` (support 80%, declarations 75%). The ceiling and matte gamut cap take priority over the colorfulness target. When either cap compresses a band, its lower bound scales proportionally.
- **Diagnostics** (`diagnostics`): errors and warnings interrupt through saturation, using nearly all available chroma; the safety contract keeps them visible as marks.
- **Hard floors.** Code uses APCA (plain text Lc 70, code colors 45, declaration keywords 40, comments, punctuation and brackets 30), because WCAG 2 overrates light text on dark backgrounds; UI text, state labels and label/surface pairs keep WCAG 2 minimums. Independent states never render the same color. The shared opacity contract sets role alpha, except for the accent search pair in Indigo.

OKLCH, CAM16 colorfulness (`M`), OKLab distance, color-vision simulation and richness (`rho = C / Cmax(L, h, sRGB)`, which tells a deep pigment from a grayed one at the same lightness and hue) are author diagnostics, not quality scores. Judge the result in real editors with the scenes in [`examples/theme-preview`](examples/theme-preview/README.md): important code reads clearly, comments and punctuation recede without vanishing, errors, search and selection interrupt, and the whole stays comfortable for daily work.

## Interaction Contract

Shared by every product:

- Hover changes the local surface and may add a low-chroma neutral border; pressed uses a stronger active surface; checked or selected uses a persistent low-chroma accent surface.
- Keyboard focus adds an outline without replacing hover, press, selection or validation state.
- Saturated accent is reserved for keyboard focus, primary actions, progress and compact indicators; destructive actions keep semantic red.
- Small radii for indicators, medium for controls and rows, large for cards, dialogs and popups.
- The editor is the lit stage: activity bar, title and status bars, side bar, panel and tab strip are never lighter than it. Night, Pastel and Dawn have a darker frame. Nocturne and Indigo use subtle borders at near-black lightness. The active tab and breadcrumbs share the editor surface, Island UI uses the darkest frame color as its backdrop, and popups, inputs and hover states sit above the editor.

The VS Code projection maps these states explicitly (toolbar actions, checkboxes, radios, input options, action bar, status bar, command center, chat, notebooks, tests, agent UI) and leaves high-contrast-only defaults such as `contrastBorder` unset.

## Editor Installation

Install **Tyrian Night** from the VS Code Extensions panel and pick a variant with **Preferences: Color Theme** (the example settings use Tyrian Nocturne). The one extension also carries the opt-in Island UI.

For Zed, run **zed: install dev extension**, select `apps/zed/` and choose a Tyrian theme. See the [companion settings](apps/zed/README.md) for semantic highlighting and typography.

## Terminal and Desktop Files

See [Ghostty](terminal/ghostty/README.md), [foot](terminal/foot/README.md), [fish](terminal/fish/README.md), [Starship](terminal/starship/README.md), [Atuin](terminal/atuin/README.md), [eza](terminal/eza/README.md), [KDE Plasma](desktop/kde/README.md), [Caelestia](desktop/caelestia/README.md), [DMS](desktop/dms/README.md) and [Noctalia](desktop/noctalia/README.md). Linked files follow the checkout, so `git pull` updates them.

## Authority and Repository Layout

- `source/*.cjs` are typed data modules: `bun run check` rejects shape errors and unknown fields; loaders validate only cross-file references and value ranges.
- `source/themeRoleContract.cjs`: role membership.
- `source/themeCatalog.cjs`: ordered family membership, per-appearance terminal defaults, each theme's Island effect profile.
- `source/islandEffects.cjs`: hand-tuned Island effect profiles (shadows, borders, glow opacity); colors come from roles.
- `source/themeColorBindings.cjs`: role aliases and alpha derivations; unlisted roles own one opaque pigment.
- `source/themeOpacityContract.cjs`: the family opacity policy, with appearance-only overrides.
- `source/themeFamilyContract.cjs`: the default theme, pigment vocabulary, hue profiles, the energy line and its branches, syntax tiers with contrast steps and colorfulness ceilings, saturation bands, branch hue limits.
- `source/themePigmentPolicy.cjs`: the green-through-cyan reservation.
- `source/themes/`: each variant's OKLCH lightness and chroma for UI, terminal and status pigments, plus its syntax targets.
- `source/themeSafetyContract.cjs`: hard contrast and state-identity requirements for every catalog theme.
- `scripts/colorScience.mjs`: policy-free sRGB, contrast, OKLab/OKLCH, distance and richness math.
- `scripts/projections/`: consumer-specific key and grammar mappings.
- `scripts/generate.mjs`: the generator registry (`bun run generate`; `--check`, `--product`, `--tracked`, `--untracked`).
- `source/union-css/`: reusable component geometry and interaction rules.
- `examples/theme-preview/`: the real-editor inspection corpus and a generated workbench; guidance, not a scored gate.
- `apps/vscode/` and `apps/zed/`: the editor products.
- `terminal/` and `desktop/`: generated assets, committed for use from a checkout; `bun run verify` fails when they are stale.

Island code: `islandShell.ts` orchestrates commands, `islandPatchPlan.ts` derives the ordered file changes and checks patch invariants, `islandFileSystem.ts` writes them atomically, `islandRegistry.ts` owns desired state, discovery and quarantine, and `islandLock.ts` gives every mutating command one per-user OS lock. Each command records its intent, then converges the files, so rerunning an interrupted one completes it. Startup reconciliation and Repair run as the single `converge` command, reading and acting on the saved style under that lock.

## Development

```sh
bun install --frozen-lockfile
bun run color:audit
bun run color:audit -- --theme=tyrian-nocturne --diagnostics
bun run verify
bun run package:vscode
```

`color:audit` reports accessibility and brand-policy failures separately; `--diagnostics` adds, without scoring them, each role's APCA and WCAG contrast, OKLCH and richness, each contrast pair's contrast and metric, and the OKLab and simulated color-vision distances between state colors.

CI packages the VS Code product and runs the shipped Island CLI on Linux, macOS and Windows; Linux also runs the full gate. The fish tests need `fish` on `PATH`.

## Contributing

Found a language, scope, or component state that needs work? [Open an issue](https://github.com/renbkna/tyrian-night/issues).

## License

[Apache License 2.0](LICENSE) © [renbkna](https://github.com/renbkna)
