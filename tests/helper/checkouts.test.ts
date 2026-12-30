// Open in editor: the helper finds your copies of a repository by their git remotes.
import { expect, test } from 'bun:test';
import { mkdirSync, mkdtempSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { close } from '../../helper/db.ts';
import { OPS } from '../../helper/ops/checkouts.ts';

test('none, one and several copies are found', () => {
  const home = mkdtempSync(path.join(tmpdir(), 'bcr-checkouts-'));
  const before = process.env.HOME;
  process.env.HOME = home;
  try {
    const clone = (folder: string, url: string): string => {
      mkdirSync(path.join(home, folder, '.git'), { recursive: true });
      writeFileSync(path.join(home, folder, '.git', 'config'), `[remote "origin"]\n\turl = ${url}\n`);
      return path.join(home, folder);
    };
    const find = () => (OPS.find_checkouts!({ caller: 'github', owner: 'Acme', repo: 'widgets', pr: 1 } as Msg) as { folders: string[] }).folders;
    clone('code/widgets-extra', 'https://github.com/acme/widgets-extra.git');
    clone('code/node_modules/widgets', 'https://github.com/acme/widgets.git');
    expect(find()).toEqual([]);
    const one = clone('code/umbrella/widgets', 'git@github.com:acme/widgets.git');
    expect(find()).toEqual([one]);
    renameSync(one, one + '-moved'); // the kept answer is checked before it is used
    const two = clone('widgets', 'https://github.com/acme/widgets');
    expect(find()).toEqual([two, one + '-moved']);
  } finally {
    close();
    process.env.HOME = before;
    rmSync(home, { recursive: true, force: true });
  }
});
