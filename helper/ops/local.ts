// What Preferences asks about this computer: the helper's folders and log, the reviews folder, and Delete all data.
//
//     open_logs                       opened: true or false, and path
//     set_reviews_folder {folder}     folder null is the default. saved: true with reviews_folder, or false with message
//     delete_data                     deleted: true or false, and message
//     log {lines}                     written: true. The extension's own log, extension.log
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, realpathSync, rmSync } from 'node:fs';
import path from 'node:path';
import manifest from '../../extension/manifest.json' with { type: 'json' };
import * as reviews from '../adapters/claude/reviews.ts';
import { db, home, tx } from '../db.ts';
import { HostError } from './index.ts';
import * as pull from './pull.ts';
import * as store from './store.ts';

const TABLES = ['entry', 'number', 'agent_log', 'reply', 'cache', 'adapter_config', 'adapter_job'];
const BUSY = 'A review is running. Wait for it to finish, or stop it.';

function fromExtension(msg: Msg, op: string): void {
  if (msg?.caller !== 'extension') throw new HostError('not-allowed', `${op} is not open to this caller.`);
}

export const folders = (): Record<string, string> => ({
  reviews_folder: store.reviewsFolder(), default_reviews_folder: store.defaultReviewsFolder(), install_folder: path.join(store.dataFolder(), 'helper', manifest.version), log_file: store.logFile(),
});

/** Takes no path: it only ever opens the helper's log. */
function openLogs(msg: Msg): Record<string, unknown> {
  fromExtension(msg, 'open_logs');
  const file = store.logFile();
  store.writeLog('log opened');
  const [name, ...args] = process.platform === 'darwin' ? ['open', '-t'] : ['xdg-open'];
  const program = pull.which(name!, `${pull.searchPath()}${path.delimiter}/usr/bin`);
  const show = (path: string) => Boolean(program) && spawnSync(program!, [...args, path], { stdio: 'ignore', timeout: 10_000 }).status === 0;
  const opened = show(file);
  if (existsSync(store.extensionLogFile())) show(store.extensionLogFile());
  return { opened, path: file };
}

function setReviewsFolder(msg: Msg): Record<string, unknown> {
  fromExtension(msg, 'set_reviews_folder');
  if (reviews.runningAny()) return { saved: false, message: BUSY };
  try {
    return { saved: true, reviews_folder: store.setReviewsFolder(msg.folder) };
  } catch (err) {
    if (!(err instanceof store.ReviewError)) throw err;
    return { saved: false, message: err.message };
  }
}

const real = (file: string): string => {
  try {
    return realpathSync.native(file);
  } catch {
    return path.resolve(file);
  }
};

/** Removes `file`, but nothing that is inside `keep`, and none of the folders that lead to it. */
function remove(file: string, keep: string): void {
  const at = real(file);
  if (keep && (at === keep || at.startsWith(keep + path.sep))) return;
  if (keep && keep.startsWith(at + path.sep)) {
    for (const name of readdirSync(file)) remove(path.join(file, name), keep);
  } else rmSync(file, { recursive: true, force: true });
}

function deleteData(msg: Msg): Record<string, unknown> {
  fromExtension(msg, 'delete_data');
  if (reviews.runningAny()) return { deleted: false, message: BUSY };
  const folder = store.reviewsFolder();
  const custom = real(folder) === real(store.defaultReviewsFolder()) ? '' : real(folder);
  const own = path.join(home(), '.local', 'share', 'better-code-review');
  let kept: string[] = [];
  try {      // the program itself stays: removing it is uninstalling
    kept = readdirSync(store.dataFolder()).filter((name) => name !== 'helper' && name !== 'extension-id');
  } catch { /* nothing there */ }
  const gone = [
    ...kept.map((name) => path.join(store.dataFolder(), name)),
    store.stateFolder(), path.join(own, 'claude'), path.join(home(), '.config', 'ai-pr-review'), store.configFile(),
    ...(custom ? [] : [store.defaultReviewsFolder()]),
  ];
  // the database file stays, emptied: another helper may have it open
  tx(() => { for (const table of TABLES) db().run(`DELETE FROM ${table}`); });
  for (const one of gone) remove(one, custom);
  return { deleted: true, message: custom ? `Deleted. Your reviews folder, ${folder}, was left alone.` : 'Deleted.' };
}

function log(msg: any): Record<string, unknown> {
  fromExtension(msg, 'log');
  if (Array.isArray(msg.lines)) store.writeExtensionLog(msg.lines.slice(0, 100).map(String));
  return {};
}

export const OPS: Ops = { log, open_logs: openLogs, set_reviews_folder: setReviewsFolder, delete_data: deleteData };
