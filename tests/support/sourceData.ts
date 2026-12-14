import path from 'node:path';
import fs from 'node:fs';

import { loadSourceModule } from '../../scripts/sourceModule.mjs';

/** Reads a typed source data module (source/*.cjs, scripts/projections/*.cjs). */
export function readSourceData<T = any>(filePath: string): T {
  return loadSourceModule(filePath) as T;
}

/** Writes a source data module fixture; type annotations are not needed at runtime. */
export function writeSourceData(filePath: string, value: unknown): void {
  fs.writeFileSync(filePath, `module.exports = ${JSON.stringify(value)};\n`);
}

/** Change only the selected entry's label in an isolated catalog fixture. */
export function renameTheme(root: string, id: string, name: string) {
  const file = path.join(root, 'source/themeCatalog.cjs');
  const catalog =
    readSourceData<import('../../scripts/themeDefinition.mjs').ThemeCatalogEntry[]>(file);
  const entry = catalog.find((entry) => entry.id === id);
  if (!entry) throw new Error(`Missing fixture theme ${id}`);
  entry.name = name;
  writeSourceData(file, catalog);
}
