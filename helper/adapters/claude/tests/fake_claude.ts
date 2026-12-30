// Stands in for claude: keeps the prompt it was given and answers with one finding.
import { writeFileSync } from 'node:fs';
import path from 'node:path';

if (process.argv[2] === 'auth' && process.argv[3] === 'status') process.exit(0);
writeFileSync(path.join(process.env.HOME!, 'prompt.txt'), await Bun.stdin.text());
const finding = { path: 'src/basket.ts', side: 'RIGHT', line: 2, title: 'Total is overwritten', body: 'This keeps only the last price.', convention: '' };
console.log(JSON.stringify({ type: 'result', is_error: false, structured_output: { reviewed: true, problem: '', summary: 'One bug.', findings: [finding] } }));
