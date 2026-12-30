// For reply.spec.ts: ai-support.ts with the reply requests added.
// Headless only. Nothing here reaches GitHub or an AI.
'use strict';
const A = require('./ai-support.ts');
import type { Page } from 'playwright';

const SHA = 'b'.repeat(40);

// in the page: wraps the stand-in helper. `fake.since`, `fake.send`, `fake.drafts` and `fake.touches` set what it answers.
function extend(opts: Record<string, unknown>) {
  const state = (window as any).fake;
  Object.assign(state, { sends: [], started: [], drafts: {}, send: null, touches: 'line', author: 'me', since: null }, opts);
  const first = (window as any).chrome.runtime.sendMessage;
  const facts = (id: number) => ({ id, path: 'src/a.ts', last_id: id, thread: [{ id, author: 'sam-k', body: 'Comment ' + id }], history_changed: false, code: '12 return price;', diff_hunk: '@@ -12 +12 @@',
    commits: [{ sha: 'b'.repeat(40), message: 'guard', author: 'me', date: '', merge: false, touches: state.touches, path: 'src/a.ts', start: 12, end: 12, diff: '@@ -12 +12 @@\n-return price;\n+return item ? price : 0;' }] });
  (window as any).chrome.runtime.sendMessage = async (m: any) => {
    const f = m.fields || {};
    const mine: Record<string, number> = { reply_drafts: 1, reply_draft_save: 1, reply_send: 1, reply_facts: 1, since_check: 1, start_review: 1, revert: 1 };
    if (m.type !== 'row.op' || !mine[m.op]) {
      const out = await first(m);
      if (m.op === 'pr_comments') out.author = state.author;
      if (m.op === 'comment_save' && 'ai' in f) { state.data[f.node_id] = Object.assign({}, state.data[f.node_id], { ai: f.ai }); out.ai = f.ai; }
      return out;
    }
    state.calls.push(m.op);
    await new Promise((r) => setTimeout(r, 20));
    if (m.op === 'reply_drafts') return { ok: true, drafts: JSON.parse(JSON.stringify(state.drafts)) };
    if (m.op === 'reply_draft_save') { if (f.text) state.drafts[f.node_id] = { text: f.text }; else delete state.drafts[f.node_id]; return { ok: true }; }
    if (m.op === 'reply_send') {
      state.sends.push(f);
      await new Promise((r) => setTimeout(r, 150));
      return state.send || { ok: true, sent: true, reply_id: 99, url: 'https://github.com/acme/widgets/pull/42#discussion_r99', message: 'Reply sent.' };
    }
    if (m.op === 'reply_facts') return { ok: true, head: 'c'.repeat(40), facts: Object.fromEntries(f.comment_ids.map((id: number) => [String(id), facts(id)])) };
    if (m.op === 'revert') return { ok: true, reverted: true, commits: [{ hash: '5d6e7f8', title: 'Revert "Round each line after summing"', description: 'This reverts commit 1a2b3c4.', url: 'https://github.com/acme/widgets/commit/5d6e7f8' }] };
    if (m.op === 'start_review') { state.started.push(f); return { ok: true, started: true }; }
    const s = state.since || {};
    return { ok: true, head: s.head || 'c'.repeat(40), review: { sha: 'd'.repeat(40) }, force_pushed: !!s.forced, new_commits: s.commits == null ? 2 : s.commits, since_command: s.command !== false,
      comments: Object.fromEntries(f.comment_ids.map((id: number) => [String(id), { changed: s.changed !== false, newer_commits: s.commits == null ? 2 : s.commits, newer_reply: false }])) };
  };
}

// `shape` is 'waiting' (others' comments on your pull request) or 'posted' (yours, on a colleague's)
async function arrange(page: Page, shape: 'waiting' | 'posted', opts: Record<string, unknown> = {}, count = 0) {
  await page.evaluate('(' + extend + ')(' + JSON.stringify(Object.assign({ author: shape === 'waiting' ? 'me' : 'sam-k' }, opts)) + ')');
  await page.evaluate(([kind, n]: [string, number]) => {
    const rows: any[] = (window as any).fake.rows;
    rows.forEach((r) => Object.assign(r, { pending: false, mine: kind === 'posted', author: kind === 'posted' ? 'me' : 'sam-k', body: 'Comment ' + r.id }));
    for (let i = rows.length; i < n; i++) rows.push(Object.assign({}, rows[0], { id: 5000 + i, node_id: 'X' + i, thread: 'TX' + i, body: 'Comment ' + (5000 + i) }));
    (window as any).fake.data = {};
    self.PRR.block.reset();
    self.PRR.loop.schedule();
  }, [shape, count] as [string, number]);
  await page.clock.runFor(1200);
}

module.exports = Object.assign({}, A, { SHA, arrange });
