// Finding and ending a process and everything it started.
import { spawnSync } from 'node:child_process';

const GRACE = 10;
type Found = Map<number, [parent: number, group: number, born: string]>;

/** Every process that is not a zombie. */
function processes(): Found {
  const ran = spawnSync('ps', ['-axo', 'pid=,ppid=,pgid=,stat=,lstart='],
    { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, env: { ...process.env, LC_ALL: 'C', TZ: 'UTC' } });
  const found: Found = new Map();
  for (const line of (ran.stdout ?? '').split('\n')) {
    const hit = /^\s*(\d+)\s+(\d+)\s+(\d+)\s+(\S+)\s+(.+)$/.exec(line);
    if (hit && !hit[4]!.startsWith('Z')) found.set(Number(hit[1]), [Number(hit[2]), Number(hit[3]), hit[5]!.trim()]);
  }
  return found;
}

export const born = (pid: number): string => processes().get(pid)?.[2] ?? '';

/**
 * These, their children, and the members of any group one of them leads, so that a child whose parent has gone is still found.
 * Never this process.
 */
function grown(seen: Set<number>, all: Found): Set<number> {
  const found = new Set(seen);
  for (let grew = true; grew;) {
    grew = false;
    for (const [pid, [parent, group]] of all) {
      if (!found.has(pid) && pid !== process.pid && (found.has(parent) || found.has(group))) {
        found.add(pid);
        grew = true;
      }
    }
  }
  return found;
}

function signal(pids: Set<number>, how: NodeJS.Signals): void {
  for (const pid of pids) {
    try { process.kill(pid, how); } catch { /* gone */ }
  }
}

/** Ends the whole tree at once. */
export function kill(pid: number): void {
  signal(grown(new Set([pid]), processes()), 'SIGKILL');
}

/** Asks the whole tree to end, and ends what is left after 10 seconds by force. */
export async function end(pid: number): Promise<void> {
  let seen = grown(new Set([pid]), processes());
  for (const [how, wait] of [['SIGTERM', GRACE], ['SIGKILL', 2]] as const) {
    signal(seen, how);
    for (const until = Date.now() + wait * 1000; Date.now() < until;) {
      const all = processes();
      seen = grown(seen, all);
      if (![...seen].some((p) => all.has(p))) return;
      await Bun.sleep(100);
    }
  }
}
