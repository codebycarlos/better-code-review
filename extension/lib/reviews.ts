// The service worker's AI review. A person's own reviewer command (commands.json) is run by the helper, and wins. With
// none, the connected AI makes and keeps the review (lib/provider.js), and its answers are turned into the shapes the pages
// already draw. Reviews saved by a command show either way.
// One load passes `once`, so the AI is asked for its reviews one time for the whole load, not again for every page.
type PrrReviewsOnce = { made?: Promise<any> };
interface PrrReviewFields { owner?: string; repo?: string; pr?: string | number; head?: string; review_id?: string; review_key?: string; part?: string; offset?: number }
declare var PRR_REVIEWS: {
  hasCommand(host: PrrWalkHost): Promise<boolean>;
  command(): Promise<'none' | 'missing' | 'ok'>;
  list(fields: PrrReviewFields, host: PrrWalkHost, once?: PrrReviewsOnce): Promise<any>;
  get(fields: PrrReviewFields, host: PrrWalkHost, once?: PrrReviewsOnce): Promise<any>;
  getPart(fields: PrrReviewFields, host: PrrWalkHost): Promise<any>;
  status(fields: PrrReviewFields, host: PrrWalkHost): Promise<any>;
  start(fields: PrrReviewFields, sinceReview: unknown, host: PrrWalkHost): Promise<any>;
  cancel(fields: PrrReviewFields, host: PrrWalkHost): Promise<any>;
  bodies(fields: PrrReviewFields): Promise<Record<string, Record<string, string>>>;
  ticket(fields: PrrReviewFields, host: PrrWalkHost): Promise<any>;
  follow(fields: PrrReviewFields, watched: boolean): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const DECISION: Record<string, string> = { approve: 'Approve', comment: 'Comment', request_changes: 'Request changes' };
  const ONLY_WHOLE = 'The connected AI reviews only the whole pull request.';
  const urlOf = (fields: PrrReviewFields) => 'https://github.com/' + fields.owner + '/' + fields.repo + '/pull/' + fields.pr;
  const named = (fields: PrrReviewFields) => !!(fields && fields.owner && fields.repo && fields.pr);

  // the AI's own reviews of this pull request, newest first; none when no AI can list them
  async function made(fields: PrrReviewFields): Promise<{ reviews: any[]; unread: string[]; failed?: PrrJobResult }> {
    const none = { reviews: [] as any[], unread: [] as string[] };
    if (!named(fields)) return none;
    const got = await root.PRR_PROVIDER.begin('reviews', { pr: { url: urlOf(fields) } });
    return got.ok ? Object.assign({}, got.output, { reviews: got.output.reviews.map(ended) }) : Object.assign(none, { failed: got });
  }

  // a review that says it is running and has been quiet this long is never going to finish
  const LOST_MS = 2 * 60 * 60 * 1000;
  const ended = (r: any) => (r.state === 'running' && Date.now() - Date.parse(r.updated_at || r.created_at) >= LOST_MS
    ? Object.assign({}, r, { state: 'failed', message: 'The review ended without saying why.' }) : r);
  // the provider answered and said it went wrong. An AI that is not there or not answering is not mentioned on GitHub.
  const broke = (failed?: PrrJobResult) => !!failed && ['failed', 'setup', 'version', 'form'].includes(failed.state!);

  const madeOnce = (fields: PrrReviewFields, once?: PrrReviewsOnce): ReturnType<typeof made> => (once ? (once.made ||= made(fields)) : made(fields));

  async function command(): Promise<'none' | 'missing' | 'ok'> {
    const ai = await root.PRR_PROVIDER.hello(false);
    if (ai.state === 'none') return 'none';
    return ai.state === 'ready' && !ai.jobs.includes('review') ? 'missing' : 'ok';
  }

  // whether the helper has a reviewer command to run: a broken file counts, so that the helper says what is wrong with it
  async function hasCommand(host: PrrWalkHost) {
    const got = await host('hello');
    return !!(got.ok && got.commands && got.commands !== 'missing');
  }

  const done = (reviews: any[]) => reviews.filter((r) => r.state === 'done');
  const pick = (reviews: any[], head: string) => done(reviews).find((r) => r.head_sha === head) || done(reviews)[0] || null;
  const rowOf = (r: any) => ({ id: r.id, head_sha: r.head_sha, created_at: r.created_at, findings: r.findings.length, state: r.state });
  const unreadOf = (own: { unread: string[] }) => own.unread.map((reason) => ({ file: 'Review', reason }));

  // tells the side panel's list about the newest run
  async function note(fields: PrrReviewFields, own: { reviews: any[]; failed?: PrrJobResult }, watched: boolean) {
    if (!root.PRR_SEEN || !named(fields) || own.failed) return;
    const r = own.reviews[0];
    await root.PRR_SEEN.review(fields as PrrWhere, r ? { id: r.id, state: r.state, findings: r.findings.length } : null, watched).catch(() => {});
  }
  const follow = async (fields: PrrReviewFields, watched: boolean) => note(fields, await made(fields), watched);

  // the ticket of the connected AI's review, for the walkthrough; null when it has none or a command saved a newer review
  async function ticket(fields: PrrReviewFields, host: PrrWalkHost): Promise<any> {
    const picked = pick((await made(fields)).reviews, String(fields.head || ''));
    const found = picked && picked.ticket;
    if (!found) return null;
    const saved = await host('list_reviews');
    const theirs = saved.ok && (saved.reviews || []).find((r: any) => r && r.id === saved.pick);
    if (theirs && Date.parse(theirs.created_at) > Date.parse(picked.created_at)) return null;
    return { state: found.state, title: found.title || '', url: found.url || '', answer: found.answer || '',
      points: (found.points || []).map((p: any) => ({ text: p.text || '', state: p.state || '', note: p.note || '' })) };
  }

  // the newer of the two: the AI's reviews, or the ones a reviewer command saved
  async function list(fields: PrrReviewFields, host: PrrWalkHost, once?: PrrReviewsOnce): Promise<any> {
    const [own, saved] = await Promise.all([madeOnce(fields, once), host('list_reviews')]);
    const picked = pick(own.reviews, String(fields.head || ''));
    const theirs = saved.ok && (saved.reviews || []).find((r: any) => r && r.id === saved.pick);
    if (picked && !(theirs && Date.parse(theirs.created_at) > Date.parse(picked.created_at))) {
      return { ok: true, reviews: done(own.reviews).map(rowOf), pick: picked.id, pick_matches_head: picked.head_sha === fields.head, unreadable: unreadOf(own) };
    }
    // with no helper to ask, the AI's own answer stands
    if (!saved.ok && !own.failed) return { ok: true, reviews: [], pick: '', pick_matches_head: false, unreadable: unreadOf(own) };
    return saved;
  }

  // ---- one review, as get_review and get_part send it
  const header = (r: any) => ({ id: r.id, key: r.id, head_sha: r.head_sha, created_at: r.created_at, summary: r.summary || '' });
  const notRead = (r: any): any[] => (r.files && r.files.not_read) || [];
  function findingOf(f: any) {
    const convention = f.convention || {};
    const out: Record<string, any> = { id: f.id, path: f.path || '', line: f.line || null, start_line: f.start_line || null, side: f.side === 'LEFT' ? 'LEFT' : 'RIGHT',
      headline: f.title || '', body: f.body, convention: convention.title || '', convention_text: convention.text || '',
      convention_url: convention.url || '', convention_source: convention.source || '' };
    if (f.comment && f.comment.result === 'not_added') out.not_added = true;
    return out;
  }

  function page(r: any) {
    return { ok: true, review: header(r), verdict: { decision: DECISION[r.verdict] || '', counts: {} }, findings: r.findings.map(findingOf),
      next: null, total: r.findings.length, left_out: 0,
      coverage: r.files ? notRead(r).map((f) => ({ path: f.path, read: false, reason_not_read: f.why || '' })) : undefined };
  }

  async function get(fields: PrrReviewFields, host: PrrWalkHost, once?: PrrReviewsOnce): Promise<any> {
    const id = fields.review_id || fields.review_key;
    const found = (await madeOnce(fields, once)).reviews.find((r) => r.id === id);
    return found ? page(found) : host('get_review');
  }

  function partOf(r: any, part?: string) {
    const all = new Map<string, any>(r.findings.map((f: any) => [f.id, { id: f.id, title: f.title || f.path || 'Comment', path: f.path || '', line: f.line || null }]));
    const conventions = r.conventions || null;
    if (part === 'conventions') {
      const rows = ((conventions && conventions.list) || []).map((c: any) => ({ title: c.title, state: c.state, section: c.section || '', text: c.text || '', url: c.url || '', source: c.source || '',
        findings: (c.findings || []).filter((id: string) => all.has(id)).map((id: string) => ({ id, title: all.get(id).title })) }));
      return { data: { conventions: rows }, rows_key: 'conventions', total: rows.length };
    }
    const row = (name: string, state: string, note: string, found: any[]) => ({ name, state, note, found_count: found.length, ids: found.map((f) => f.id), findings: found });
    const listed = new Set<string>();
    const checks = (r.checks || []).map((c: any) => {
      const ids = Array.from(new Set<string>(c.findings || [])).filter((id) => all.has(id));
      ids.forEach((id) => listed.add(id));
      return row(c.name, c.state, c.note || '', ids.map((id) => all.get(id)));
    });
    const other = Array.from(all.values()).filter((f) => !listed.has(f.id));
    if (checks.length && other.length) checks.push(row('Other comments', 'ran', '', other));
    const files = r.files || {};
    const url = String((r.ticket && r.ticket.url) || '');
    const ticket = r.ticket && ['read', 'not_read'].includes(r.ticket.state)
      ? { state: r.ticket.state, title: r.ticket.title || '', url: url.startsWith('https://') ? url : '',
        points: r.ticket.state === 'read' ? (r.ticket.points || []).map((p: any) => ({ text: p.text || '', state: p.state || '', note: p.note || '' })) : [] } : null;
    return { rows_key: 'checks', total: checks.length, data: { checks, ticket, created_at: r.created_at,
      conventions: conventions ? { state: conventions.state, note: conventions.note || '', count: Number.isInteger(conventions.count) ? conventions.count : null } : null,
      files: { total: Number.isInteger(files.total) ? files.total : null, not_read_count: notRead(r).length, not_read: notRead(r).slice(0, 60).map((f) => ({ path: f.path, why: f.why || '' })) } } };
  }

  async function getPart(fields: PrrReviewFields, host: PrrWalkHost): Promise<any> {
    const found = ['tab', 'conventions'].includes(fields.part!) && !fields.offset ? (await made(fields)).reviews.find((r) => r.id === fields.review_id) : null;
    if (!found) return host('get_part');
    return Object.assign({ ok: true, review: { id: found.id, key: found.id, head_sha: found.head_sha }, part: fields.part, next: null }, partOf(found, fields.part));
  }

  // ---- what the Reviewers row asks while it waits
  const seconds = (since: string) => Math.max(0, Math.round((Date.now() - Date.parse(since)) / 1000)) || 0;

  function runningOf(r: any) {
    const progress = r.progress || {};
    return { stage: progress.text || 'Starting', done: progress.done, of: progress.total, started_at: r.created_at,
      elapsed_seconds: seconds(r.created_at), quiet_seconds: r.updated_at ? seconds(r.updated_at) : 0, message: '', can_stop: r.can_stop !== false };
  }

  // how the newest run ended, when it did not end as a whole review
  function lastOf(r: any) {
    if (!r || r.state === 'running') return null;
    const skipped = (r.checks || []).filter((c: any) => c.state === 'failed');
    const state = r.state === 'done' ? (skipped.length ? 'partial' : '') : r.state;
    if (!state) return null;
    const headline = ({ partial: 'Reviewed, but a check did not run', failed: 'The review failed', stopped: 'Stopped' } as Record<string, string>)[state];
    const reason = state === 'partial' ? skipped.map((c: any) => c.name + (c.note ? ': ' + c.note : '')).join(', ').slice(0, 200) : r.message || '';
    return { state, headline, reason, not_added: 0, checks: [], log_tail: (r.details || '').split('\n').filter(Boolean).slice(-20),
      started_at: r.created_at, finished_at: r.updated_at || r.created_at, answer: '' };
  }

  function commentsOf(r: any) {
    const results = r ? r.findings.map((f: any) => f.comment).filter(Boolean) : [];
    if (!results.length) return null;
    const count = (name: string) => results.filter((c: any) => c.result === name).length;
    const added = count('added'), failed = count('not_added');
    const why = results.find((c: any) => c.result === 'not_added' && c.why);
    return { state: failed ? 'partial' : 'done', reason: why ? why.why : '', added, skipped: count('already_there'), failed, total: added + failed };
  }

  async function status(fields: PrrReviewFields, host: PrrWalkHost): Promise<any> {
    // the helper's answer: its command's runs, and the decision and last run of the reviews it saved
    const saved = await host('review_status');
    const commanded = !!(saved.ok && saved.commands && saved.commands !== 'missing');
    if (saved.ok && (saved.running || (commanded && (saved.review || saved.last)))) return saved;
    const own = await made(fields);
    await note(fields, own, true);
    const head = String(fields.head || '');
    const running = own.reviews.find((r) => r.state === 'running');
    const picked = pick(own.reviews, head);
    const review = picked && { id: picked.id, head_sha: picked.head_sha, created_at: picked.created_at, findings: picked.findings.length,
      matches_head: head ? picked.head_sha === head : null, decision: DECISION[picked.verdict] || '',
      rules: picked.conventions && picked.conventions.count, message: picked.message || '' };
    // a page left over from before an update can start nothing, AI or not
    if (saved.state === 'host-error' && /extension was reloaded/i.test(String(saved.detail))) return saved;
    const before = saved.ok ? saved : {};
    // with no helper and no AI there is nothing to say but why
    if (!saved.ok && !own.reviews.length && (await root.PRR_PROVIDER.hello(false)).state !== 'ready') return broke(own.failed) ? own.failed : saved;
    // reviews that could not be read say so: the row would otherwise look as if there were none
    const lost = broke(own.failed) ? [{ file: 'Review', reason: own.failed!.detail || '' }] : [];
    return { ok: true, running: running ? runningOf(running) : null, last: own.reviews.length ? lastOf(own.reviews[0]) : before.last || null,
      review: review || before.review || null, comments: picked ? commentsOf(picked) : before.comments || null,
      unreadable: unreadOf(own).concat(lost, before.unreadable || []), fix: lost.length ? own.failed!.state : '', commands: commanded ? saved.commands : await command() };
  }

  // ---- what a page starts or stops. `host` carries the prompt and the repository folder for the helper's command.
  async function start(fields: PrrReviewFields, sinceReview: unknown, host: PrrWalkHost): Promise<any> {
    if (await hasCommand(host)) return host('start_review', sinceReview ? { since_review: true } : {});
    const ai = await root.PRR_PROVIDER.hello(false);
    const refused = (reason?: string, message?: string) => ({ ok: true, started: false, reason, message });
    if (ai.state !== 'ready') return refused('no-command', ai.detail);
    if (!ai.jobs.includes('review')) return refused('no-command', 'The connected AI does not do this.');
    const given: { pr: { url: string }; since_sha?: string } = { pr: { url: urlOf(fields) } };
    if (sinceReview) {
      if (!ai.jobs.includes('review_since')) return refused('since', ONLY_WHOLE);
      // as with a command: from your last submitted review, and the whole pull request when there is none or after a force push
      const since = await host('since_check', { comment_ids: [] });
      if (since.ok) {
        if (since.review && !since.force_pushed) given.since_sha = since.review.sha;
      } else {
        // with no helper, or when it cannot read GitHub, the AI's own last review is where to start
        const last = done((await made(fields)).reviews)[0];
        if (!last) return refused('github', since.message || since.detail || 'GitHub could not be read. Try again.');
        given.since_sha = last.head_sha;
      }
    }
    const got = await root.PRR_PROVIDER.begin('review', given);
    if (got.ok) {
      if (root.PRR_SEEN) await root.PRR_SEEN.review(fields as PrrWhere, { id: got.output.id, state: 'running', findings: 0 }, true).catch(() => {});
      return { ok: true, started: true, id: got.output.id };
    }
    return refused(got.state, got.state === 'off' ? 'AI review is switched off in Preferences.' : got.detail);
  }

  async function cancel(fields: PrrReviewFields, host: PrrWalkHost): Promise<any> {
    const stopped = await host('cancel_review');
    if (stopped.ok && stopped.cancelled) return stopped;
    const own = await made(fields);
    const running = own.reviews.find((r) => r.state === 'running');
    // with the list unread, nobody can say there was nothing to stop
    if (!running) return broke(own.failed) ? own.failed : { ok: true, cancelled: false };
    const got = await root.PRR_PROVIDER.begin('stop', { pr: { url: urlOf(fields) }, id: running.id });
    return got.ok ? { ok: true, cancelled: true } : got;
  }

  // the words each comment of the AI's reviews was added with: what "delete the AI's comments" compares with
  async function bodies(fields: PrrReviewFields) {
    const out: Record<string, Record<string, string>> = {};
    for (const r of (await made(fields)).reviews) out[r.id] = Object.fromEntries(r.findings.map((f: any) => [f.id, f.body]));
    return out;
  }

  root.PRR_REVIEWS = { hasCommand, command, list, get, getPart, status, start, cancel, bodies, ticket, follow };
})(typeof self === 'undefined' ? globalThis : self);
