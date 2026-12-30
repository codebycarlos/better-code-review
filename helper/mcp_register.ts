// Adds the helper's `mcp` mode to the AI coding tools on this computer, and takes it off. A tool that is missing is skipped.
import { spawnSync } from 'node:child_process';
import * as pull from './ops/pull.ts';

const NAME = 'better-code-review';
// tool -> arguments before the name, to add and to remove
const TOOLS: Record<string, { add: string[]; remove: string[] }> = {
  claude: { add: ['mcp', 'add', '--scope', 'user'], remove: ['mcp', 'remove', '--scope', 'user'] },
};

const run = (exe: string, args: string[]): boolean => spawnSync(exe, args, { stdio: 'ignore', timeout: 30_000 }).status === 0;
const found = (tool: string): string | null => pull.which(tool, process.env.PATH ?? '');

export function unregister(): void {
  for (const [tool, { remove }] of Object.entries(TOOLS)) {
    const exe = found(tool);
    if (exe) run(exe, [...remove, NAME]);
  }
}

/** The tools it was added to. */
export function register(launcher: string): string[] {
  const done: string[] = [];
  for (const [tool, { add, remove }] of Object.entries(TOOLS)) {
    const exe = found(tool);
    if (!exe) continue;
    run(exe, [...remove, NAME]);      // the launcher's path changes with the version
    if (run(exe, [...add, NAME, '--', launcher, 'mcp'])) done.push(tool);
  }
  return done;
}
