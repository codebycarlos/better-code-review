// Builds a helper release: node_modules/.bin/bun scripts/helper-release.ts [folder] [--this-computer]
// With --install it builds the helper for this computer and installs it (npm run local).
//
// better-code-review-helper-<os>-<arch>.gz is the helper for one platform: one program, with Bun inside it.
// better-code-review-helper.sh is the file people download: it holds each program's SHA-256.
// Mac programs are signed on macOS, so a full release is built there. --this-computer builds only the one for this computer.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { gzipSync } from 'node:zlib';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
export const SCRIPT = 'better-code-review-helper.sh';
export const TARGETS: Record<string, string> = {
  'darwin-arm64': 'bun-darwin-arm64', 'darwin-x64': 'bun-darwin-x64-baseline',
  'linux-arm64': 'bun-linux-arm64', 'linux-x64': 'bun-linux-x64-baseline',
};
export const archiveName = (platform: string): string => `better-code-review-helper-${platform}.gz`;

export const version = (): string => JSON.parse(readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8')).version;

/** The store's ID once protocol.ts names one, else the one the manifest's key gives. */
export function extensionId(): string {
  const source = readFileSync(path.join(ROOT, 'extension', 'lib', 'protocol.ts'), 'utf8');
  const store = /const STORE_ID = '([a-p]{32})?';/.exec(source);
  if (!store) throw new Error('extension/lib/protocol.ts has no STORE_ID line, or what it holds is not an extension ID.');
  if (store[1]) return store[1];
  const { key } = JSON.parse(readFileSync(path.join(ROOT, 'extension', 'manifest.json'), 'utf8'));
  const digest = createHash('sha256').update(Buffer.from(key, 'base64')).digest('hex').slice(0, 32);
  return [...digest].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

export function compile(platform: string, out: string): void {
  if (platform.startsWith('darwin') && process.platform !== 'darwin') throw new Error('Mac programs have to be signed on macOS.');
  execFileSync(path.join(ROOT, 'node_modules', '.bin', 'bun'), ['build', '--compile', '--no-compile-autoload-dotenv',
    '--no-compile-autoload-bunfig', `--target=${TARGETS[platform]}`, `--outfile=${out}`, path.join(ROOT, 'helper', 'main.ts')],
    { cwd: ROOT, stdio: 'inherit' });
  if (platform.startsWith('darwin')) {
    execFileSync('codesign', ['--remove-signature', out], { stdio: 'inherit' });
    execFileSync('codesign', ['-f', '-s', '-', out], { stdio: 'inherit' });
    execFileSync('codesign', ['--verify', out], { stdio: 'inherit' });
  }
}

/** Writes each program's archive and the install script. A platform left out gets a checksum nothing matches. */
export function pack(folder: string, programs: Record<string, string>): void {
  mkdirSync(folder, { recursive: true });
  let script = readFileSync(path.join(ROOT, 'scripts', 'release', 'install-helper.sh.in'), 'utf8')
    .replaceAll('@VERSION@', version()).replaceAll('@EXTENSION_ID@', extensionId());
  for (const platform of Object.keys(TARGETS)) {
    let sha = 'not-built';
    if (programs[platform]) {
      const packed = gzipSync(readFileSync(programs[platform]));
      writeFileSync(path.join(folder, archiveName(platform)), packed);
      sha = createHash('sha256').update(packed).digest('hex');
    }
    script = script.replace(`@SHA256_${platform.toUpperCase().replace('-', '_')}@`, sha);
  }
  writeFileSync(path.join(folder, SCRIPT), script);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const here = `${process.platform}-${process.arch}`;
  if (args.includes('--install')) {
    const work = mkdtempSync(path.join(tmpdir(), 'bcr-helper-'));
    try {
      compile(here, path.join(work, 'helper'));
      execFileSync(path.join(work, 'helper'), ['install'], { stdio: 'inherit' });
    } finally { rmSync(work, { recursive: true, force: true }); }
    process.exit();
  }
  const folder = path.resolve(args.find((a) => !a.startsWith('--')) ?? 'release');
  const platforms = args.includes('--this-computer') ? [here] : Object.keys(TARGETS);
  const work = path.join(folder, '.programs');
  const programs = Object.fromEntries(platforms.map((p) => [p, path.join(work, p)]));
  for (const platform of platforms) compile(platform, programs[platform]!);
  pack(folder, programs);
  rmSync(work, { recursive: true, force: true });
  console.log(folder);
}
