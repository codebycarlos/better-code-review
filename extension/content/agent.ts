// What the connected agent does to a comment or a summary point: Reword, Draft reply, Explain, Address and Check changes, with
// the box under the comment. The service worker holds a job and saves what it wrote, so a reload finds it again and two
// tabs cannot save it twice. Address runs are kept by the adapter and read back with `addresses`.
interface Prr { agent?: any }
(function () {
  'use strict';
  const PRR: any = self.PRR, UI: any = self.PRRUI;
  const POLL_MS = 500, RUN_POLL_MS = 5000, APPLIED = 'prr.addressApplied';
  const boxes = new Map<string, any>();      // comment or point id -> what its box shows
  const points = new Map<string, any>();     // summary points the page drew: id -> {title, more, path, line, author}
  const was = new Map<string, string | null>();      // the status a comment had before a run set it Addressed
  let ctx: PrrPageCtx | null = null, run: { id: string; started: number; timer?: number; nodes: string[] } | null = null, looked = '', addressing = false, stopping = false;
  const WORKING: Record<string, [string, string]> = { reword: ['Reword', 'is rewording this'], draft: ['Draft reply', 'is drafting a reply'], explain: ['Explain', 'is explaining this'],
    address: ['Address', 'is addressing this'], check: ['Check changes', 'is checking what changed'] };
  const JOBS: Record<string, string> = { reword: 'improve', draft: 'reply', explain: 'explain', check: 'check' };
  const ANSWERS: Record<string, string> = { addressed: 'Looks addressed.', partly: 'Partly addressed.', not_addressed: 'Not addressed yet.' };

  const el = (...a: any[]) => UI.kit.el(...a);
  const send = async (type: string, fields: object): Promise<any> => {
    try { return (await (self as any).PRR_SWITCH.send(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false }; } catch (e) { return { ok: false }; }
  };
  const data = () => PRR.block.state().data;
  const rowOf = (node: string) => (data() ? data().comments.find((r: any) => r.node_id === node) : null);
  const savedOf = (node: string) => (data() && data().data[node]) || {};
  const place = (more: object) => Object.assign({ owner: ctx!.owner, repo: ctx!.repo, pr: ctx!.pr }, more);
  const prInput = (head?: string) => {
    const pr: { url: string; head_sha?: string } = { url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr };
    const sha = head || PRR.anchors.head();
    if (/^[0-9a-f]{40}$/.test(sha)) pr.head_sha = sha;
    return pr;
  };
  const words = (reply: any) => reply.message || reply.detail || UI.errors.words(reply);
  const agentName = () => PRR.agentName || 'The agent';
  let version = 0;
  const redraw = () => { version++; PRR.block.redraw(); if (PRR.reply && PRR.reply.drawPoints) PRR.reply.drawPoints(); };
  const busy = (node: string) => !!(boxes.get(node) && boxes.get(node).running);
  const save = (node: string, fields: object) => PRR.block.save(ctx, { node_id: node }, fields);
  let announced: { say(words: string): void } | null = null;
  function announce(text: string) {
    if (!announced) {
      const said = UI.kit.announcer(), host = UI.shadow('div', 'prr-block', said.node).host;
      document.body.append(host);
      announced = said;
    }
    announced!.say(text);
  }

  // the comments as the adapter takes them, with their annotations
  async function comments(nodes: string[]) {
    const own = nodes.filter((node) => points.has(node)).map((node) => {
      const at = points.get(node), out: any = { key: node, thread: [{ author: at.author || 'bot', mine: false, body: [at.title, at.more].filter(Boolean).join('\n\n') }] };
      if (at.path) { out.path = at.path; out.side = 'RIGHT'; }
      if (at.line > 0) out.line = Number(at.line);
      return out;
    });
    nodes = nodes.filter((node) => !points.has(node));
    if (!nodes.length) return { list: own, keys: own.map((o) => o.key), head: '' };
    const rows = nodes.map(rowOf).filter(Boolean);
    const got = await PRR.block.ask(PRR.contract.op.REPLY_FACTS, place({ comment_ids: rows.map((r: any) => r.id) }));
    if (!got.ok) return { problem: words(got) };
    const list: object[] = [], keys: string[] = [];
    for (const row of rows as any[]) {
      const facts = got.facts[String(row.id)];
      if (!facts || facts.missing) { put(row.node_id, { tone: 'bad', title: 'Couldn\u2019t read this comment', error: (facts && facts.missing) || 'That comment could not be read.' }); continue; }
      list.push(PRR.reply.comment(row.node_id, facts, got.viewer));
      keys.push(row.node_id);
    }
    return { list: list.concat(own), keys: keys.concat(own.map((o) => o.key)), head: got.head };
  }

  function put(node: string, state: object) {
    boxes.set(node, Object.assign({}, boxes.get(node), { running: false }, state));
    redraw();
  }
  function dismiss(node: string) {
    const at = boxes.get(node);
    boxes.delete(node);
    // the answer is saved, so it is cleared there too
    if (savedOf(node).explain && (!at || at.kind === 'explain')) { delete savedOf(node).explain; save(node, { explain: null }); }
    redraw();
    if (PRR.block.focusBack) PRR.block.focusBack(node, 'ai');
  }

  // ---- the page's own comment
  const onPage = (node: string) => PRR.block.onPage().find((p: any) => { const hit = PRR.block.hit(p.container); return hit && hit.row.node_id === node; });
  // GitHub's own rendered HTML, with nothing that could run
  function rendered(html: string | undefined, text: string) {
    if (!html) return [el('p', {}, text)];
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, iframe').forEach((n) => n.remove());
    doc.querySelectorAll('*').forEach((n) => Array.from(n.attributes).forEach((a) => { if (/^on/i.test(a.name)) n.removeAttribute(a.name); }));
    return Array.from(doc.body.childNodes).map((n) => document.importNode(n, true));
  }
  function swapBody(node: string, html: string | undefined, text: string) {
    const found = onPage(node);
    const body = found && (found.bodyEl || found.container.querySelector('.js-comment-body, .markdown-body'));
    if (body) body.replaceChildren(...rendered(html, text));
    const row = rowOf(node);
    if (row) row.body = text;
  }
  function addReply(node: string, html: string | undefined, text: string) {
    const row = rowOf(node);
    const thread = row && row.thread ? data().comments.filter((r: any) => r.thread === row.thread).map((r: any) => onPage(r.node_id)).filter(Boolean) : [];
    const found = thread.pop() || onPage(node);
    if (!found) return;
    const reply = el('div', { class: 'prr-added-reply' }, el('p', {}, el('strong', {}, 'You'), ' ', el('span', { class: 'prr-chip' }, 'Pending')), el('div', {}, ...rendered(html, text)));
    found.container.after(UI.shadow('div', 'prr-block', reply).host);
  }

  // ---- Reword, Draft reply, Explain and a point's check: one job, saved by the service worker
  async function prompts(kind: string, nodes: string[]): Promise<{ list: any[]; keys: string[]; head: string; problem?: string; items: Record<string, any> }> {
    const items: Record<string, any> = {};
    if (kind === 'reword') {
      await PRR.block.refresh();
      const list: any[] = [], keys: string[] = [];
      nodes.forEach((node) => {
        const row = rowOf(node);
        if (!row || !row.pending || !row.mine) { put(node, { title: 'Reword', tone: 'bad', error: 'This comment is no longer pending. Nothing was changed.' }); return; }
        if (typeof row.body !== 'string' || !row.body) { put(node, { title: 'Reword', tone: 'bad', error: 'The comment could not be read. Reload the page and try again.' }); return; }
        const earlier = (row.thread ? data().comments.filter((r: any) => r.thread === row.thread && r.node_id !== node && !(r.pending && !r.mine)) : [])
          .map((r: any) => ({ author: r.author, mine: !!r.mine, body: r.body || '' }));
        const out: any = { key: node, thread: earlier.concat({ author: row.author, mine: true, body: row.body }) };
        if (Number(row.id) > 0) out.id = Number(row.id);
        if (row.path) { out.path = row.path; out.side = row.old ? 'LEFT' : 'RIGHT'; }
        if (row.line > 0) out.line = row.line;
        const notes = String(savedOf(node).request || '').trim();
        if (notes) out.annotations = notes;
        list.push(out); keys.push(node); items[node] = { node_id: node, seen: row.body };
      });
      return { list, keys, head: '', items };
    }
    const made: any = await comments(nodes);
    made.keys.forEach((node: string) => {
      const row = rowOf(node);
      items[node] = kind === 'draft' ? { comment_id: row && row.id } : { node_id: node };
    });
    return Object.assign(made, { items });
  }

  const jobs = new Map<string, any>();      // node -> the job it waits for
  async function start(kind: string, nodes: string[]) {
    const mine = nodes.filter((node) => !busy(node) && !(PRR.reply && PRR.reply.busy(node)));
    if (!mine.length) return;
    const boxed = new Map(mine.map((node) => [node, { kind, running: true, started: Date.now() }]));
    boxed.forEach((box, node) => boxes.set(node, box));
    redraw();
    const live = () => mine.filter((node) => boxes.get(node) === boxed.get(node));
    const fail = (list: string[], error: string) => list.forEach((node) => put(node, failure(kind, error)));
    const made = await prompts(kind, mine);
    if (!live().length) return;
    if (made.problem) return fail(live(), made.problem);
    const list = made.list.filter((one: any) => live().includes(one.key));
    if (!list.length) return fail(live(), 'No comment could be read.');
    const save_ = kind === 'check' ? undefined : place({ items: made.items });
    const sent = await send(JOBS[kind]!, { input: { pr: prInput(made.head), comments: list }, save: save_ });
    if (!sent.ok) return fail(live(), words(sent));
    live().forEach((node) => { boxes.get(node).job = sent.job; boxes.get(node).seen = made.items[node] && made.items[node].seen; save(node, { job: kind + ':' + sent.job }); });
    if (!live().length) { send('cancel', { job: sent.job }); return; }
    await follow(kind, sent.job, live(), made.head);
  }

  const failure = (kind: string, error: string) => ({ tone: 'bad', title: 'Couldn\u2019t ' + { reword: 'reword this', draft: 'draft a reply', explain: 'explain this', check: 'check this', address: 'address this' }[kind as 'reword'],
    error: error + (kind === 'reword' && !/has not changed|nothing was saved/.test(error) ? ' Your comment has not changed.' : '') });

  async function follow(kind: string, job: string, nodes: string[], head: string) {
    const held = new Map(nodes.map((node) => [node, boxes.get(node)]));
    const live = () => nodes.filter((node) => boxes.get(node) === held.get(node));
    for (;;) {
      if (!live().length) return;
      const reply = await send('job', { job });
      const done = !reply.ok || reply.state === 'done';
      if (done) {
        live().forEach((node) => finish(kind, node, reply.ok ? reply.result || { ok: false } : reply, held.get(node), head));
        return;
      }
      await new Promise((next) => setTimeout(next, POLL_MS));
    }
  }

  function finish(kind: string, node: string, result: any, box: any, head: string) {
    delete savedOf(node).job;
    save(node, { job: null });
    const fail = (error: string) => put(node, failure(kind, error));
    if (!result.ok) {
      if (result.state === 'cancelled') { boxes.delete(node); redraw(); return; }
      return fail(result.state === 'lost' ? 'The answer was lost when the extension restarted.' : words(result));
    }
    const one = result.output && result.output.results.find((r: any) => r.key === node);
    if (!one || one.error) return fail((one && one.error) || 'The agent gave no answer.');
    const applied = result.applied && result.applied[node];
    if (kind === 'check') {
      const ai = { answer: one.answer, why: String(one.text || '').slice(0, 300), sha: head || PRR.anchors.head() };
      save(node, { ai });
      return put(node, checked(ai));
    }
    if (!one.text) return fail('The agent gave no ' + (kind === 'draft' ? 'reply.' : 'answer.'));
    if (kind === 'explain') return put(node, explained(one.text));
    if (kind === 'draft') {
      if (applied && applied.ok && applied.added) {
        boxes.delete(node);
        addReply(node, applied.html, one.text);
        announce('Saved as a pending reply. Only you can see it until you submit your review.');
        redraw();
        return;
      }
      if (applied && applied.reason === 'pending-reply') return put(node, { tone: 'info', title: 'You already have a pending reply here.' });
      return fail((applied && applied.message) || 'The reply could not be saved.');
    }
    if (!applied || !applied.ok || !applied.updated) return fail((applied && applied.message) || 'The comment could not be saved.');
    swapBody(node, applied.html, applied.body);
    announce('Reworded');
    put(node, { tone: 'done', title: 'Reworded', old: box.seen, now: applied.body, undo: typeof box.seen === 'string' });
  }
  const explained = (text: string) => ({ kind: 'explain', tone: 'info', title: 'Explanation', sub: 'only visible to you', text });
  const checked = (ai: any) => ({ kind: 'check', tone: 'info', title: agentName() + ' check', verdict: ANSWERS[ai.answer] || 'Unsure.', text: ai.why, small: 'Checked commit ' + String(ai.sha).slice(0, 7) + '.' });

  async function undo(node: string) {
    const box = boxes.get(node);
    if (!box || !box.undo) return;
    boxes.set(node, Object.assign({}, box, { undo: false }));
    const reply = await PRR.block.ask(PRR.contract.op.COMMENT_UPDATE, place({ node_id: node, text: box.old, seen: box.now }));
    if (!reply.ok || !reply.updated) return put(node, { tone: 'bad', title: 'Couldn\u2019t undo', error: reply.message || words(reply), undo: false });
    swapBody(node, reply.html, reply.body);
    announce('Undone');
    dismiss(node);
  }

  // ---- Address: one run at a time on a pull request
  async function address(nodes: string[]) {
    if (addressing) return;
    const mine = nodes.filter((node) => !busy(node));
    if (!mine.length) return;
    addressing = true;
    mine.forEach((node) => boxes.set(node, { kind: 'address', running: true, started: Date.now() }));
    redraw();
    const failed = (error: string) => { mine.forEach((node) => { if (busy(node)) put(node, failure('address', error)); }); addressing = false; redraw(); };
    const made: any = await comments(mine);
    if (made.problem) return failed(made.problem);
    if (!made.list.length) return failed('No comment could be read.');
    const reply = await send('address', { input: { pr: prInput(made.head), comments: made.list } });
    if (!reply.ok) return failed(words(reply));
    run = { id: reply.output.id, started: Date.now(), nodes: mine };
    poll();
  }

  async function poll() {
    if (!run) return;
    clearTimeout(run.timer);
    const id = run.id;
    const reply = await send('addresses', { input: { pr: prInput() } });
    if (!run || run.id !== id) return;
    const found = reply.ok && reply.output.runs.find((r: any) => r.id === id);
    if (found) await show(found);
    if (!found || found.state === 'running') run.timer = window.setTimeout(poll, document.hidden ? RUN_POLL_MS * 3 : RUN_POLL_MS);
    else { run = null; addressing = false; redraw(); }
  }

  // once after the page's comments are read: what was running before a reload is picked up again
  async function look() {
    const at = ctx && ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (!at || looked === at || !data() || !PRR.reply.flags().check) return;
    looked = at;
    const waiting = new Map<string, string[]>();
    Object.keys(data().data).forEach((node) => {
      const job = data().data[node].job;
      if (job && !boxes.has(node)) waiting.set(job, (waiting.get(job) || []).concat(node));
    });
    waiting.forEach((nodes, job) => {
      const cut = job.indexOf(':'), kind = job.slice(0, cut), id = job.slice(cut + 1);
      if (!JOBS[kind]) return;
      nodes.forEach((node) => boxes.set(node, { kind, running: true, started: Date.now(), job: id }));
      redraw();
      follow(kind, id, nodes, '');
    });
    const reply = await send('addresses', { input: { pr: prInput() } });
    if (!reply.ok) return;
    const last = reply.output.runs.slice().sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    if (!last) return;
    if (last.state === 'running') { run = { id: last.id, started: Date.parse(last.created_at) || Date.now(), nodes: [] }; addressing = true; poll(); }
    else await show(last);
  }

  // each result is applied to its comment once, whatever page reads it
  async function claim(mark: string) {
    const held = ((await chrome.storage.local.get(APPLIED))[APPLIED] || []) as string[];
    if (held.includes(mark)) return false;
    await chrome.storage.local.set({ [APPLIED]: held.concat(mark).slice(-200) });
    return true;
  }

  function addressed(found: any, result: any) {
    const commits = result.outcome === 'addressed' ? found.commits : [];
    return { kind: 'address', run: found, running: false, commits,
      tone: result.error ? 'bad' : result.outcome === 'addressed' ? 'done' : 'info',
      title: result.error ? 'Couldn\u2019t address this' : result.outcome === 'addressed' ? 'Addressed' : 'No code changed',
      error: result.error || null, details: result.error ? found.details : null, text: result.note || null };
  }

  async function show(found: any) {
    for (const result of found.results) {
      const node = result.key, row = rowOf(node);
      if (!row && !points.has(node)) continue;
      if (run && !run.nodes.includes(node)) run.nodes.push(node);
      const before = boxes.get(node);
      boxes.set(node, Object.assign(addressed(found, result), { small: before && before.small }));
      if (result.error || !(await claim(found.id + ' ' + node))) continue;
      // the only status an agent changes by itself, and only where it asked for the code
      if (result.outcome === 'addressed') {
        const status = savedOf(node).status || null;
        if (status && status !== 'reply') continue;
        was.set(node, status);
        await PRR.block.save(ctx, row || { node_id: node }, row ? { status: 'addressed', seen_id: row.last_id || row.id } : { status: 'addressed' });
      } else if (result.reply && row) {
        const sent = await PRR.block.ask(PRR.contract.op.REPLY_PENDING, place({ comment_id: row.id, text: result.reply }));
        const at = boxes.get(node);
        if (sent.ok && sent.added) { at.small = 'Saved as a pending reply.'; addReply(node, sent.html, result.reply); }
        else at.small = sent.reason === 'pending-reply' ? 'You already have a pending reply here.' : words(sent);
      } else if (result.reply) boxes.get(node).text = result.reply;
    }
    if (found.state !== 'running') {
      (run ? run.nodes : []).concat(Array.from(boxes.keys())).forEach((node) => {
        const box = boxes.get(node);
        if (!box || box.kind !== 'address' || !box.running) return;
        boxes.set(node, found.state === 'stopped' ? stoppedBox(found)
          : Object.assign({ kind: 'address', run: found, running: false, details: found.details }, failure('address', (found.state === 'failed' && found.message) || 'Address ended without a result.')));
      });
    }
    redraw();
  }

  const stoppedBox = (found: any) => ({ kind: 'address', run: found, running: false, tone: 'info', commits: found.commits,
    title: found.commits.length ? 'Stopped. The commit was kept' : 'Stopped. Nothing changed',
    text: !found.commits.length && found.folder ? 'No commits were made. Unfinished edits may be in ' + found.folder + '.' : null });

  async function stop(node: string) {
    const box = boxes.get(node);
    if (!box || !box.running) return;
    if (box.kind !== 'address') {
      delete savedOf(node).job;
      save(node, { job: null });
      put(node, { tone: 'info', title: 'Stopped. Nothing changed' });
      // a job for several comments runs on while one of them still wants it
      if (box.job && !Array.from(boxes.values()).some((other) => other.running && other.job === box.job)) send('cancel', { job: box.job });
      return;
    }
    if (!run || stopping) return;
    stopping = true;
    const id = run.id;
    await send('stop', { input: { pr: prInput(), id } });
    const reply = await send('addresses', { input: { pr: prInput() } });
    stopping = false;
    const found = reply.ok && reply.output.runs.find((r: any) => r.id === id);
    if (!found) return;
    clearTimeout(run.timer);
    await show(found);
    run = null; addressing = false;
    redraw();
    if (found.commits.length) {
      const one = found.commits.length === 1;
      const revertIt = await UI.confirm.ask({
        title: 'Keep what ' + agentName() + ' committed?', wide: true,
        lines: [(one ? 'It was' : 'They were') + ' committed before you pressed Stop.'],
        content: el('div', {}, UI.resultBox.commits(found.commits), el('p', {}, 'Revert makes a new commit that undoes ' + (one ? 'it.' : 'them.'))),
        confirmLabel: 'Revert', cancelLabel: 'Leave it', runningLabel: 'Reverting\u2026',
        run: () => revert(found),
      });
      if (!revertIt) redraw();
    }
  }

  async function revert(found: any) {
    const reply = await PRR.block.ask(PRR.contract.op.REVERT, place({ folder: found.folder, commits: found.commits.map((c: any) => c.hash) }));
    const done = reply.ok && reply.reverted;
    boxes.forEach((box, node) => {
      if (!box.run || box.run.id !== found.id) return;
      boxes.set(node, done ? { kind: 'address', running: false, tone: 'done', title: 'Reverted', commits: reply.commits }
        : { kind: 'address', run: found, running: false, tone: 'bad', title: 'Couldn\u2019t revert', commits: found.commits, error: reply.message || words(reply), details: reply.details });
      if (done && was.has(node)) { const row = rowOf(node); PRR.block.save(ctx, row || { node_id: node }, { status: was.get(node) }); was.delete(node); }
    });
    if (done) announce('Reverted');
    redraw();
  }

  function box(node: string): HTMLElement | null {
    let at = boxes.get(node);
    const saved = savedOf(node);
    if (!at && saved.explain) at = explained(saved.explain);
    if (!at && points.has(node) && saved.ai) at = checked(saved.ai);
    if (!at) return null;
    const row = rowOf(node) || points.get(node);
    const loc = row && row.path ? row.path.split('/').pop() + (row.line ? ':' + row.line : '') : '';
    if (at.running) {
      const [action, doing] = WORKING[at.kind]!;
      return UI.resultBox.box({ running: true, started: at.started, action, loc, words: agentName() + ' ' + doing }, { stop: () => stop(node) });
    }
    return UI.resultBox.box(Object.assign({ loc }, at), { dismiss: () => dismiss(node), undo: () => undo(node) });
  }

  PRR.agent = {
    box, busy, start, address: (nodes: string[]) => address(nodes), stop,
    explain: (node: string) => start('explain', [node]),
    sig: (node: string) => (boxes.has(node) || savedOf(node).explain || (points.has(node) && savedOf(node).ai) ? version + 1 : 0),
    point: (key: string, point: object) => points.set(key, point),
    pointFacts: (key: string) => points.get(key),
    failed: (node: string) => !!(boxes.get(node) && boxes.get(node).tone === 'bad'),
    addressing: () => addressing,
    open(next: PrrPageCtx) { if (!ctx || ctx.owner !== next.owner || ctx.repo !== next.repo || ctx.pr !== next.pr) { boxes.clear(); points.clear(); was.clear(); if (run) clearTimeout(run.timer); run = null; addressing = false; looked = ''; } ctx = next; },
    look,
  };
})();
