// The one stand-in for the helper. Its reply keys are compared with the real helper's in tests/helper/test-ext-standin.py.
'use strict';

// runs inside the service worker, so it can use nothing from outside itself
function install(fx: any) {
  const scope = self as any;
  scope.__fx = fx;
  scope.__calls = [];
  (chrome.runtime as any).sendNativeMessage = (_name: string, msg: any, cb: (reply: unknown) => void) => {
    const f = scope.__fx;
    scope.__calls.push({ op: msg.op, caller: msg.caller, at: Date.now(), fields: msg });
    const copy = (value: unknown) => JSON.parse(JSON.stringify(value));
    const ok = (extra?: unknown) => Object.assign({ v: 2, ok: true }, copy(extra));
    const bad = (state: string, detail: unknown) => ({ v: 2, ok: false, state, detail });
    const at = '2026-12-20T10:00:00Z';
    const head = f.reviewHead ?? f.head;
    const findings = f.findings ?? [];
    const review = { id: 'rev-1', key: 'k', head_sha: head, created_at: at, summary: '' };
    const row = { id: 'rev-1', owner: 'acme', repo: 'widgets', pr: '42', head_sha: head, created_at: at, findings: f.total ?? findings.length, state: 'done' };
    const replies: Record<string, () => unknown> = {
      hello: () => ok({ commands: f.status?.commands ?? 'ok' }),
      review_status: () => ok(Object.assign({ running: null, last: null, review: null, comments: null, unreadable: [], commands: 'ok', limits: { running: 0, max: 3 } }, f.status)),
      github_info: () => ok(Object.assign({ login: 'secretperson', state: 'OPEN', author: 'someone', head: f.pageHead ?? f.head, own: false, unavailable: '' }, f.info)),
      list_reviews: () => (msg.board
        ? ok({ error: '', checked_at: at, cards: f.cards ?? [] })
        : ok({ reviews: f.none ? [] : [row], pick: f.none ? '' : row.id, pick_matches_head: !f.none && head === f.head, unreadable: f.unread ?? [] })),
      get_review: () => ok(Object.assign({ review, verdict: { decision: 'Request changes', counts: {} }, findings, next: null, total: f.total ?? findings.length, left_out: 0 },
        f.coverage ? { coverage: f.coverage } : {})),
      get_part: () => ok({ review: { id: 'rev-1', key: 'k', head_sha: head }, part: msg.part, data: (f.parts ?? {})[msg.part] ?? f.part ?? {}, rows_key: 'checks', next: null, total: 0 }),
      pending_comments: () => ok({ key: 'k', comments: f.pending ?? [], total: (f.pending ?? []).length }),
      walkthrough_get: () => ok({ answer_command: 'ok', run: null, walkthrough: null, stale: false, since: 0 }),
      walkthrough_cancel: () => ok({ cancelled: false }),
      pr_checks: () => ok(f.checks),
      settings: () => ok({ features: f.features ?? [] })
    };
    const reply = f.down ? bad(f.down.state ?? 'down', f.down.detail ?? String(f.down)) : replies[msg.op] ? replies[msg.op]!() : bad('bad-op', msg.op);
    setTimeout(() => cb(reply), 5);
  };
}

// what review_status puts under running, last, review and comments when there is something to say
const running = (over?: object) => ({ stage: '', stage_key: '', done: null, of: null, started_at: '2026-12-20T10:00:00Z', elapsed_seconds: 0, quiet_seconds: 0, message: '', can_stop: true, ...over });
const last = (over?: object) => ({ state: 'failed', headline: 'The AI review failed', reason: '', not_added: 0, checks: [], log_tail: [], started_at: '', finished_at: '', answer: '', ...over });
const review = (over?: object) => ({ id: 'rev-1', head_sha: '', created_at: '2026-12-20T10:00:00Z', findings: 0, matches_head: null, decision: 'comment', rules: null, message: '', ...over });
const comments = (over?: object) => ({ state: 'done', reason: '', added: 0, skipped: 0, failed: 0, total: 0, ...over });

module.exports = { install, running, last, review, comments };
