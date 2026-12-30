// Where your copies of a pull request's repository are, for Open in editor.
//
//     find_checkouts {owner, repo, pr}
//         folders      the full path of each clone in your home folder that has the repository as a git remote. Often one, maybe none
//
// It reads folder names and `.git/config`, and nothing else. The look is short: a few levels deep, for a few seconds (once
// more for the folders macOS asks about). What it
// finds is kept for a week, and a folder that has gone since is looked for again.
import { closeSync, openSync, readSync, readdirSync } from 'node:fs';
import path from 'node:path';
import { cacheRead, cacheWrite, home } from '../db.ts';
import { HostError } from './index.ts';
import * as pull from './pull.ts';

const CALLERS = ['github', 'extension'];
const DEPTH = 5;
const SECONDS = 3;
const KEEP = 7 * 24 * 3600;
const MOST = 10;
const SKIP = ['node_modules', 'Library', 'Applications', 'Movies', 'Music', 'Pictures', 'Public', 'venv', 'vendor', 'target', 'dist', 'build', '__pycache__'];
// macOS asks before a program reads these, so they are read only when nothing was found elsewhere
const ASKS = ['Documents', 'Desktop', 'Downloads'];

/** A pattern for any kind of address of github.com/<repo>, between `before` and `after`. */
export function urlOf(repo: string, before = '^', after = '$', flags = 'i'): RegExp {
  const escaped = repo.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  // github.com-work is a host name of your own from ~/.ssh/config
  return new RegExp(`${before}\\S*\\bgithub\\.com[^/:\\s]*(:\\d+)?[:/]/*${escaped}(\\.git)?/?${after}`, flags);
}

/** Whether this folder is a clone with github.com/<repo> as one of its remotes, by any kind of address. */
export function isClone(folder: string, repo: string): boolean {
  let text: string;
  try {
    const fd = openSync(path.join(folder, '.git', 'config'), 'r');
    try {
      const buffer = Buffer.alloc(100_000);
      text = buffer.toString('utf8', 0, readSync(fd, buffer));
    } finally {
      closeSync(fd);
    }
  } catch {
    return false;
  }
  return urlOf(repo, '^\\s*url\\s*=\\s*', '\\s*$', 'im').test(text);
}

/** Nearest folders first, so a clone near the home folder is found even when the time runs out. */
function search(roots: string[], repo: string, skip: string[], until: number): string[] {
  const found: string[] = [];
  let level = roots;
  for (let depth = 0; depth < DEPTH; depth++) {
    const below: string[] = [];
    for (const folder of level) {
      if (performance.now() > until || found.length >= MOST) return found;
      let inside: string[];
      try {
        inside = readdirSync(folder, { withFileTypes: true })
          .filter((e) => !e.name.startsWith('.') && !skip.includes(e.name) && e.isDirectory())
          .map((e) => path.join(folder, e.name)).sort();
      } catch {
        continue;
      }
      found.push(...inside.filter((one) => isClone(one, repo)));
      below.push(...inside);
    }
    level = below;
  }
  return found.slice(0, MOST);
}

function findCheckouts(msg: Msg): Record<string, unknown> {
  if (!CALLERS.includes(msg.caller as string)) throw new HostError('not-allowed', 'find_checkouts is not open to this caller.');
  const [owner, name] = pull.target(msg);
  const repo = `${owner}/${name}`.toLowerCase();
  const kept = (cacheRead('checkouts', repo, KEEP)?.folders ?? []) as string[];
  if (kept.length && kept.every((folder) => isClone(folder, repo))) return { folders: kept };
  const until = () => performance.now() + SECONDS * 1000;
  const asks = process.platform === 'darwin' ? ASKS : [];
  let found = search([home()], repo, [...SKIP, ...asks], until());
  if (!found.length) found = search(asks.map((one) => path.join(home(), one)), repo, SKIP, until()); // its own seconds: the first look may have used all of its own
  if (found.length) cacheWrite('checkouts', repo, { folders: found });
  return { folders: found };
}

export const OPS: Ops = { find_checkouts: findCheckouts };
