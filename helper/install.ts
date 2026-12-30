// The `install` and `uninstall` subcommands. The release's better-code-review-helper.sh downloads the program and runs
// `install`, which copies the program into the home folder and tells Chrome where it is. Safe to run again.
// The Claude adapter is inside the program. Your own adapters are kept outside helper/, so an update never touches them.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, copyFileSync, chmodSync, writeFileSync } from 'node:fs';
import { userInfo } from 'node:os';
import path from 'node:path';
import manifest from '../extension/manifest.json' with { type: 'json' };
import interfaceGuide from '../interface/INTERFACE.md' with { type: 'text' };
import schema from '../interface/schema.json' with { type: 'text' };
import adaptersGuide from './adapters/README.md' with { type: 'text' };
import * as reviews from './adapters/claude/reviews.ts';
import { dbFile, home } from './db.ts';
import * as mcp from './mcp_register.ts';
import * as checklist from './ops/checklist.ts';
import * as github from './ops/github.ts';
import { PROTOCOL } from './ops/index.ts';

const HOST_NAME = 'com.better_code_review.helper';
const PROGRAM = 'better-code-review-helper';
const RUNNING = 'An agent review is running. Wait for it to finish, or stop it.';
const USAGE = 'Usage: install [--extension-id ID] | uninstall';
const HELP = 'If the helper has a problem, open Preferences, then Helper.';
// [macOS folder under ~/Library/Application Support, Linux folder under ~/.config, always written]
const BROWSERS: [string, string | null, boolean][] = [
  ['Google/Chrome', 'google-chrome', true], ['Chromium', 'chromium', false], ['Microsoft Edge', 'microsoft-edge', false],
  ['BraveSoftware/Brave-Browser', 'BraveSoftware/Brave-Browser', false], ['Arc/User Data', null, false]];

class Stop extends Error {}

const share = (): string => path.join(home(), '.local', 'share', 'ai-pr-review');
const data = (): string => path.join(home(), '.local', 'share', 'better-code-review');
const savedId = (): string => path.join(share(), 'extension-id');
const isExtensionId = (text: string): boolean => /^[a-p]{32}$/.test(text);

/** The Chrome Web Store extension's ID, as last given to --extension-id, or ''. */
function storeId(): string {
  const text = existsSync(savedId()) ? readFileSync(savedId(), 'utf8').trim() : '';
  return isExtensionId(text) ? text : '';
}

/** The ID the manifest's key gives. */
function extensionId(): string {
  const digest = createHash('sha256').update(Buffer.from(manifest.key, 'base64')).digest('hex').slice(0, 32);
  return [...digest].map((c) => String.fromCharCode(97 + parseInt(c, 16))).join('');
}

function nativeFolders(): { root: string; always: boolean }[] {
  const mac = process.platform === 'darwin';
  return BROWSERS.flatMap(([macName, linuxName, always]) => {
    if (mac) return [{ root: path.join(home(), 'Library', 'Application Support', macName), always }];
    return linuxName ? [{ root: path.join(home(), '.config', linuxName), always }] : [];
  });
}

const quote = (text: string): string => `'${text.replaceAll("'", `'\\''`)}'`;

function sayHello(launcher: string): void {
  const body = Buffer.from(JSON.stringify({ v: PROTOCOL, op: 'hello' }));
  const head = Buffer.alloc(4);
  head.writeUInt32LE(body.length);
  const done = spawnSync(launcher, [], { input: Buffer.concat([head, body]), timeout: 30_000, env: { HOME: home(), PATH: '/usr/bin:/bin' } });
  let reply: { ok?: boolean; host_version?: string };
  try {
    reply = JSON.parse(done.stdout.subarray(4, 4 + done.stdout.readUInt32LE(0)).toString('utf8'));
  } catch {
    throw new Stop('The new helper did not answer. Nothing was changed for Chrome.');
  }
  if (!reply.ok || reply.host_version !== manifest.version) {
    throw new Stop(`The new helper gave a wrong answer: ${JSON.stringify(reply).slice(0, 200)}. Nothing was changed for Chrome.`);
  }
}

/** Stages the program, checks it answers, then puts it at helper/<version>/. Returns its launcher. */
function installHelper(program: string): string {
  const base = path.join(share(), 'helper');
  const final = path.join(base, manifest.version);
  const staged = path.join(base, `.new-${process.pid}`), old = path.join(base, `.old-${process.pid}`);
  rmSync(staged, { recursive: true, force: true });
  mkdirSync(staged, { recursive: true });
  copyFileSync(program, path.join(staged, PROGRAM));
  chmodSync(path.join(staged, PROGRAM), 0o755);
  const search = [...new Set((process.env.PATH || '/usr/bin:/bin').split(path.delimiter))].join(path.delimiter);
  const accounts = process.env.CLAUDE_CONFIG_DIR
    ? `CLAUDE_CONFIG_DIR=${quote(process.env.CLAUDE_CONFIG_DIR)}; export CLAUDE_CONFIG_DIR\n` : '';
  const launcher = path.join(staged, 'launcher');
  // Chrome passes the extension's address as the first argument, so anything but a subcommand means host
  writeFileSync(launcher, `#!/bin/sh
# Chrome starts native hosts with a short PATH. This is the PATH the installer saw.
PATH=${quote(search)}
export PATH
${accounts}program="$(dirname "$0")/${PROGRAM}"
case \${1:-} in
  mcp) exec "$program" "$@" ;;
  *) exec "$program" host "$@" ;;
esac
`);
  chmodSync(launcher, 0o755);
  try {
    sayHello(launcher);
  } catch (err) {
    rmSync(staged, { recursive: true, force: true });
    throw err;
  }
  if (existsSync(final)) renameSync(final, old);
  renameSync(staged, final);
  rmSync(old, { recursive: true, force: true });
  return path.join(final, 'launcher');
}

function register(launcher: string): void {
  const body = {
    name: HOST_NAME, description: 'Better Code Review helper', path: launcher, type: 'stdio',
    allowed_origins: [...new Set([extensionId(), storeId()])].filter(Boolean).map((id) => `chrome-extension://${id}/`),
  };
  for (const { root, always } of nativeFolders()) {
    if (!always && !existsSync(root)) continue;
    const folder = path.join(root, 'NativeMessagingHosts');
    mkdirSync(folder, { recursive: true });
    const temp = path.join(folder, `${HOST_NAME}.${process.pid}.tmp`);
    writeFileSync(temp, JSON.stringify(body, null, 2) + '\n');
    renameSync(temp, path.join(folder, `${HOST_NAME}.json`));
  }
}

/** Adds the helper's mcp mode to the agent, or with no launcher takes it off. */
function agentTools(launcher?: string): void {
  // a test or trial install with another HOME must not touch the agent's settings
  if (path.resolve(home()) !== path.resolve(userInfo().homedir)) return;
  if (!launcher) return mcp.unregister();
  const added = mcp.register(launcher);
  if (added.length) console.log(`Your agent can now read your comments, set statuses, write drafts, and resolve conversations (added to ${added.join(' and ')}).`);
}

/** The readme and interface for a person's own adapter: [where, text]. */
function guides(): [string, string][] {
  return [[path.join(data(), 'adapters', 'README.md'), adaptersGuide],
    [path.join(data(), 'adapter-kit', 'INTERFACE.md'), interfaceGuide],
    [path.join(data(), 'adapter-kit', 'schema.json'), schema as unknown as string]];
}

function status(): string {
  let signed: 'ok' | 'signed-out' | 'no-gh' = 'ok';
  try {
    github.gh(['auth', 'token', '--hostname', 'github.com']);
  } catch (err) {
    signed = String(err).includes('not installed') ? 'no-gh' : 'signed-out';
  }
  return checklist.lines(signed).join('\n');
}

function doInstall(given: string, program: string): void {
  if (given) {
    mkdirSync(share(), { recursive: true });
    writeFileSync(savedId(), given + '\n');
  }
  const launcher = installHelper(program);
  register(launcher);
  agentTools(launcher);
  for (const [file, text] of guides()) {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, text);
  }
  console.log(`The helper is installed. It adds to what the extension already does, such as tracking the files you have viewed.
Next: open Preferences, then Helper. If you see Allow the helper, press it.
(Extension ID: ${storeId() || extensionId()})
${HELP}`);
  console.log(status());
}

function doUninstall(): void {
  for (const { root } of nativeFolders()) rmSync(path.join(root, 'NativeMessagingHosts', `${HOST_NAME}.json`), { force: true });
  agentTools();
  rmSync(path.join(share(), 'helper'), { recursive: true, force: true });
  rmSync(savedId(), { force: true });
  for (const [file] of guides()) rmSync(file, { force: true });
  console.log(`The helper is removed.
Kept: your reviews, comments, settings and your own adapters, in ${share()} and ${data()}.
Your statuses and drafts are in the browser: to keep them, export them in Preferences before you remove the extension on chrome://extensions.`);
}

function guarded(work: () => void): number {
  if (process.platform !== 'darwin' && process.platform !== 'linux') {
    console.error('The helper is not supported on this system.');
    return 1;
  }
  try {
    if (existsSync(dbFile()) && reviews.runningAny()) throw new Stop(RUNNING);
    work();
    return 0;
  } catch (err) {
    console.error((err as Error).message);
    return 1;
  }
}

/** args is what follows `install`. program is the file to install: the compiled helper that is running. */
export function install(args: string[] = [], program: string = process.execPath): number {
  const id = args.length === 2 && args[0] === '--extension-id' ? args[1]! : '';
  if (args.length && !id) {
    console.error(USAGE);
    return 2;
  }
  if (id && !isExtensionId(id)) {
    console.error(`${id} is not an extension ID: it is 32 letters from a to p. Copy it from chrome://extensions.`);
    return 2;
  }
  return guarded(() => doInstall(id, program));
}

export function uninstall(args: string[] = []): number {
  if (args.length) {
    console.error(USAGE);
    return 2;
  }
  return guarded(doUninstall);
}
