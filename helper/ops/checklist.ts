// What the helper needs, for Preferences (through hello) and for ./install to print.
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { home } from '../db.ts';
import * as pull from './pull.ts';

export const NAMES: Record<string, string> = { claude: 'Claude Code' };
const adapters = (): string => path.join(home(), '.local', 'share', 'better-code-review', 'adapters');

/** The agents on this computer: claude by its command, any other by its adapter. */
export function ais(): string[] {
  const found = Object.keys(NAMES).filter((name) => pull.which(name));
  let own: string[] = [];
  try {
    own = readdirSync(adapters()).sort();
  } catch { /* no adapters folder */ }
  for (const name of own) {
    if (!Object.hasOwn(NAMES, name) && pull.runnable(path.join(adapters(), name, 'adapter'))) found.push(name);
  }
  return found;
}

/** The list the installer prints. */
export function lines(github: 'ok' | 'signed-out' | 'no-gh'): string[] {
  const found = ais().map((name) => NAMES[name] ?? name).join(', ');
  return ['Helper status:',
    '- Chrome: open Preferences, then Helper, to see that it is connected.',
    {
      ok: '- GitHub: signed in.',
      'signed-out': '- GitHub: not signed in. The helper needs this to read your pull requests. Run: gh auth login',
      'no-gh': '- GitHub: not signed in. The helper needs this to read your pull requests. '
        + 'Install gh from https://cli.github.com, then run: gh auth login',
    }[github],
    found
      ? `- Agent adapter (optional): ${found} found. To use it, open Preferences, then Your agent adapter, and press Connect.`
      : '- Agent adapter (optional): none found. Everything else works without it. To add one later, open Preferences, then Your agent adapter.'];
}
