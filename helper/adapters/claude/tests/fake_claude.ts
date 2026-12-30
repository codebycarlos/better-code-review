// Stands in for claude: keeps the prompt it was given. A review gets one finding and a comment job one result a key.
// An Address run commits in ~/app and reports over the record server it was given, or with the instructions "hang" starts
// a child and waits to be stopped.
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
if (args[0] === 'auth' && args[1] === 'status') process.exit(0);
const home = process.env.HOME!;
const prompt = await Bun.stdin.text();
writeFileSync(path.join(home, 'prompt.txt'), prompt);
const after = (flag: string): any => (args.includes(flag) ? JSON.parse(args[args.indexOf(flag) + 1]!) : null);
const done = (more: object) => console.log(JSON.stringify({ type: 'result', is_error: false, ...more }));
const schema = after('--json-schema'), mcp = after('--mcp-config');

if (prompt.startsWith('leave')) {
  const left = spawn('sleep', ['60'], { stdio: ['ignore', 'inherit', 'inherit'] });
  left.unref();
  writeFileSync(path.join(home, 'left.pid'), String(left.pid));
}

if (mcp && prompt.startsWith('hang')) {
  const child = spawn('sleep', ['60'], { stdio: 'ignore' });
  writeFileSync(path.join(home, 'pids.json'), JSON.stringify([process.pid, child.pid]));
  await Bun.sleep(60000);
} else if (mcp) {
  const folder = path.join(home, 'app');
  mkdirSync(folder);
  const git = (...more: string[]) => spawnSync('git', ['-C', folder, '-c', 'user.name=me', '-c', 'user.email=me@example.com', ...more], { encoding: 'utf8' }).stdout.trim();
  git('init', '-q');
  git('commit', '-q', '--allow-empty', '-m', 'Add the prices up');
  const { command, args: rest } = mcp.mcpServers.address;
  const said = [{ folder }, { commit: git('rev-parse', 'HEAD') }, { key: 'a', outcome: 'addressed', note: 'Fixed.' },
    { key: 'b', outcome: 'not_addressed', reply: 'It is the price.' }];
  const calls = said.map((one, id) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name: 'record', arguments: one } }));
  spawnSync(command, rest, { input: calls.join('\n') + '\n' });
  done({ result: 'Done.' });
} else if (schema.properties.results) {
  const keys: string[] = schema.properties.results.items.properties.key.enum;
  done({ structured_output: { results: keys.map((key) => ({ key, text: 'The total is replaced, not added to.' })) } });
} else {
  const finding = { path: 'src/basket.ts', side: 'RIGHT', line: 2, title: 'Total is overwritten', body: 'This keeps only the last price.', convention: '' };
  done({ structured_output: { reviewed: true, problem: '', summary: 'One bug.', findings: [finding] } });
}
