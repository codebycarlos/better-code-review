// node scripts/typecheck.mjs: the extension on its own, then everything with Node's types, then the helper with Bun's.
// Specs, tests and stories each run as their own module, but a spec that only uses require() looks like a shared script
// to tsc, so those are read with an "export {}" on the end.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OWN_SCOPE = /\/(tests|stories|scripts|\.storybook)\/.*\.c?ts$/;
let found = 0;

for (const name of ['tsconfig.json', 'tsconfig.dev.json', 'helper/tsconfig.json']) {
  const config = ts.getParsedCommandLineOfConfigFile(path.join(root, name), {}, { ...ts.sys, onUnRecoverableConfigFileDiagnostic: () => {} });
  const host = ts.createCompilerHost(config.options);
  const read = host.readFile.bind(host);
  host.readFile = (file) => {
    const text = read(file);
    return text !== undefined && OWN_SCOPE.test(file) && !file.includes('/node_modules/') ? text + '\nexport {};\n' : text;
  };
  const program = ts.createProgram(config.fileNames, config.options, host);
  const problems = ts.getPreEmitDiagnostics(program);
  found += problems.length;
  process.stdout.write(ts.formatDiagnostics(problems, { getCurrentDirectory: () => root, getCanonicalFileName: (f) => f, getNewLine: () => '\n' }));
}
process.exit(found ? 1 : 0);
