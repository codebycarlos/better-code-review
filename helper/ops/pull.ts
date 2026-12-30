// Which pull request a request is about, and where the helper looks for programs.
import { accessSync, constants, statSync } from 'node:fs';
import path from 'node:path';
import { home } from '../db.ts';
import { HostError } from './index.ts';

const NAME = /^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/;
const REPO = /^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$/;
const EXTRA_PATH = ['.local/bin', '/opt/homebrew/bin', '/usr/local/bin'];

/** PATH with the usual install places added. Chrome starts the helper with a short PATH. */
export function searchPath(): string {
  const have = (process.env.PATH ?? '').split(path.delimiter).filter(Boolean);
  const extra = EXTRA_PATH.map((p) => path.resolve(home(), p)).filter((p) => !have.includes(p));
  return [...have, ...extra].join(path.delimiter);
}

/** Whether this is a file that can be run. */
export function runnable(file: string): boolean {
  try {
    if (!statSync(file).isFile()) return false;
    accessSync(file, constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

/** The full path of a program on the search path, or null. */
export function which(name: string, search: string = searchPath()): string | null {
  return search.split(path.delimiter).map((folder) => path.join(folder, name)).find(runnable) ?? null;
}

export function target(msg: Msg): PrKey {
  const owner = String(msg.owner ?? ''), repo = String(msg.repo ?? ''), pr = String(msg.pr ?? '');
  if (!NAME.test(owner) || !REPO.test(repo) || !/^[0-9]{1,9}$/.test(pr) || !Number(pr)) {
    throw new HostError('bad-message', 'owner, repo and pr are needed');
  }
  return [owner, repo, Number(pr)];
}
