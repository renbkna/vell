# Tyrian Night for Zed

Choose **Indigo** for cobalt or **Iris** for violet on the same ink background. **Pastel** uses pale tints on dusk and **Dawn** uses white. The example settings pair Indigo with Dawn.

After upgrading, change saved theme names such as `Tyrian Indigo` to `Indigo`. Night, Nocturne and Abyss are retired. The dev extension itself is still called Tyrian Night.

Install it locally with `zed: install dev extension` and select this `apps/zed` directory.

For closest parity with the VS Code package, treat `settings.example.json` as the authoritative companion settings file and copy it into your Zed `settings.json` where supported. The theme extension owns colors, including a calm six-depth bracket palette; font family, font features, line height, UI font, text rendering, the bracket-colorization toggle, indent guides, inlay hints, panels, AI posture, edit-prediction posture, language servers, formatters, file type mapping, terminal contrast, and semantic-token mode are Zed user settings.

For registry publishing from the parent repository, add this extension as a submodule/path entry with `path = "apps/zed"`.
