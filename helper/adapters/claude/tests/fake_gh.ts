// Stands in for gh. One invented pull request, kept in ~/github.json.
import { readFileSync, writeFileSync } from 'node:fs';
import path from 'node:path';

const HEAD = '4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a';
const DIFF = `diff --git a/src/basket.ts b/src/basket.ts
index 1111111..2222222 100644
--- a/src/basket.ts
+++ b/src/basket.ts
@@ -1,3 +1,3 @@
 let total = 0
-for (const item of items) total += item.price
+for (const item of items) total = item.price
 return total
`;
const args = process.argv.slice(2);
const store = path.join(process.env.HOME!, 'github.json');
let state: { pending: string | null; comments: string[]; mutations: string[][] };
try {
  state = JSON.parse(readFileSync(store, 'utf8'));
} catch {
  state = { pending: null, comments: [], mutations: [] };
}
const text = args.join(' ');
const say = (value: unknown) => console.log(JSON.stringify(value));
if (args[0] === 'auth') console.log('fake');
else if (args[0] === 'pr' && args[1] === 'view') say({ headRefOid: HEAD, baseRefOid: 'b'.repeat(40), title: 'Sum the basket', body: '', state: 'OPEN', id: 'PR_1' });
else if (args[0] === 'pr' && args[1] === 'diff') process.stdout.write(DIFF);
else if (text.includes('addPullRequestReviewThread')) {
  state.comments.push(args.find((a) => a.startsWith('body='))!.slice(5));
  state.mutations.push(args);
  const n = state.comments.length;
  say({ data: { addPullRequestReviewThread: { thread: { comments: { nodes: [{ id: `C_${n}`, fullDatabaseId: String(1000 + n) }] } } } } });
} else if (text.includes('addPullRequestReview')) {
  state.pending = 'R_1';
  state.mutations.push(args);
  say({ data: { addPullRequestReview: { pullRequestReview: { id: 'R_1' } } } });
} else if (args.includes('graphql')) {
  const nodes = state.comments.map((body, i) => ({ comments: { nodes: [{ id: `C_${i + 1}`, fullDatabaseId: String(1001 + i), body, author: { login: 'me' } }] } }));
  say({ data: { viewer: { login: 'me' }, repository: { pullRequest: {
    id: 'PR_1', state: 'OPEN', headRefOid: HEAD, reviews: { nodes: state.pending ? [{ id: state.pending, author: { login: 'me' } }] : [] },
    reviewThreads: { pageInfo: { hasNextPage: false, endCursor: null }, nodes } } } } });
} else {
  console.error('unexpected gh call: ' + text);
  process.exit(1);
}
writeFileSync(store, JSON.stringify(state));
