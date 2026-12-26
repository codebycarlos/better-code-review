// Writes a .js file beside each .ts file the browser loads, by blanking out the types. Lines and columns do not move.
// Needs only Node 22.13 or newer: node scripts/build.mjs [repo root]
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { stripTypeScriptTypes } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(process.argv[2] ?? path.join(path.dirname(fileURLToPath(import.meta.url)), '..'));
// canary, capture and live-check are pasted into pages by the specs, so they are built too
const PAGE_TOOLS = ['canary.ts', 'capture.ts', 'live-check.ts'].map((name) => path.join(root, 'tests', 'browser', name));

function sources(folder) {
  let entries;
  try { entries = readdirSync(folder, { withFileTypes: true }); } catch { return []; }
  return entries.flatMap((entry) => {
    const full = path.join(folder, entry.name);
    if (entry.isDirectory()) return entry.name === 'node_modules' ? [] : sources(full);
    return entry.name.endsWith('.ts') && !entry.name.endsWith('.d.ts') ? [full] : [];
  });
}

process.removeAllListeners('warning'); // stripTypeScriptTypes warns that it is experimental on some versions
for (const file of sources(path.join(root, 'extension')).concat(PAGE_TOOLS)) {
  let code;
  try { code = readFileSync(file, 'utf8'); } catch { continue; }
  writeFileSync(file.slice(0, -3) + '.js', stripTypeScriptTypes(code));
}
