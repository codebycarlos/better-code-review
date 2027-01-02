// What the connected agent does to a comment or a summary point: Edit, Draft reply, Explain, Address and Check changes, with
// the box under the comment. The service worker holds a job and saves what it wrote, so a reload finds it again and two
// tabs cannot save it twice. Address runs are kept by the adapter and read back with `addresses`.
interface Prr { agent?: any }
(function () {
  'use strict';
  const PRR: any = self.PRR, UI: any = self.PRRUI;
  const POLL_MS = 500, RUN_POLL_MS = 5000, APPLIED = 'prr.addressApplied', DISMISSED = 'prr.addressDismissed';
  const TRIED = 'prr.addressTried', REVERTED = 'prr.addressReverted', GIVE_UP = 5;
  const boxes = new Map<string, any>();      // comment or point id -> what its box shows
  const points = new Map<string, any>();     // summary points the page drew: id -> {title, more, path, line, author}

  let ctx: PrrPageCtx | null = null, run: { id: string; started: number; timer?: number; nodes: string[]; fails?: number } | null = null, looked = '', lookFails = 0, addressing = false, halts = 0;
  // Stop pressed before the run has an id waits for it; `halting` is the stop in flight
  let starting: { stop: boolean; done: Promise<boolean>; end(stopped: boolean): void } | null = null, halting: Promise<boolean> | null = null;
  const jobbed = new Set<string>();      // comments whose Address run is saved, so a reload finds it
  const outcomes = new Map<string, Promise<any>>();      // run and comment -> what applying its result said, tried once a page, or by its button
  const WORKING: Record<string, [string, string]> = { reword: ['Edit', 'is editing this'], draft: ['Draft reply', 'is drafting a reply'], explain: ['Explain', 'is explaining this'],
    address: ['Address', 'is addressing this'], check: ['Check changes', 'is checking what changed'] };
  const JOBS: Record<string, string> = { reword: 'improve', draft: 'reply', explain: 'explain', check: 'check' };
  const ANSWERS: Record<string, string> = { addressed: 'Looks addressed.', partly: 'Partly addressed.', not_addressed: 'Not addressed yet.' };

  const el = (...a: any[]) => UI.kit.el(...a);
  const send = async (type: string, fields: object): Promise<any> => {
    try { return (await (self as any).PRR_SWITCH.send(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false }; } catch (e) { return { ok: false }; }
  };
  const log = (event: string, detail?: object) => (self as any).PRR_SWITCH.log?.(event, detail);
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

  const messages = new Map<string, string>();      // commit -> its message, for a check's commit card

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
      const newest = (facts.commits || []).find((c: any) => c.sha === got.head);
      if (newest) messages.set(got.head, String(newest.message));
    }
    return { list: list.concat(own), keys: keys.concat(own.map((o) => o.key)), head: got.head };
  }

  function put(node: string, state: object) {
    boxes.set(node, Object.assign({}, boxes.get(node), { running: false }, state));
    redraw();
  }
  const list = async (key: string) => ((await chrome.storage.local.get(key))[key] || []) as string[];
  const add = async (key: string, mark: string) => { const held = await list(key); if (!held.includes(mark)) await chrome.storage.local.set({ [key]: held.concat(mark).slice(-200) }); };
  const locked = <T>(work: () => Promise<T>) => navigator.locks.request('prr-apply', work) as Promise<T>;
  function dismiss(node: string) {
    const at = boxes.get(node);
    boxes.delete(node);
    if (at && at.kind === 'address' && at.run) locked(() => add(DISMISSED, at.run.id + ' ' + node));
    if (points.has(node) && savedOf(node).ai && (!at || at.kind === 'check')) { delete savedOf(node).ai; save(node, { ai: null }); }
    // the comment keeps its own saved copy, which must not come back once this one is closed
    if (at && at.kind === 'check' && at.verdict && !points.has(node)) PRR.reply?.dismissCheck(node);
    // the answer is saved, so it is cleared there too
    // an open explanation is cleared whatever the page's copy holds
    if (at ? at.kind === 'explain' : savedOf(node).explain) { delete savedOf(node).explain; save(node, { explain: null }); }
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

  // ---- Edit, Draft reply, Explain and a point's check: one job, saved by the service worker
  async function prompts(kind: string, nodes: string[]): Promise<{ list: any[]; keys: string[]; head: string; problem?: string; items: Record<string, any> }> {
    const items: Record<string, any> = {};
    if (kind === 'reword') {
      await PRR.block.refresh();
      const list: any[] = [], keys: string[] = [];
      nodes.forEach((node) => {
        const row = rowOf(node);
        if (!row || !row.pending || !row.mine) { put(node, { title: 'Edit', tone: 'bad', error: 'This comment is no longer pending. Nothing was changed.' }); return; }
        if (typeof row.body !== 'string' || !row.body) { put(node, { title: 'Edit', tone: 'bad', error: 'The comment could not be read. Reload the page and try again.' }); return; }
        const earlier = (row.thread ? data().comments.filter((r: any) => r.thread === row.thread && r.node_id !== node && !(r.pending && !r.mine)) : [])
          .map((r: any) => ({ author: r.author || 'unknown', mine: !!r.mine, body: r.body || '' }));
        const out: any = { key: node, thread: earlier.concat({ author: row.author, mine: true, body: row.body }) };
        if (Number(row.id) > 0) out.id = Number(row.id);
        if (row.path) { out.path = row.path; out.side = row.old ? 'LEFT' : 'RIGHT'; }
        if (row.line > 0) out.line = row.line;
        const thread = row.thread ? data().comments.filter((r: any) => r.thread === row.thread) : [row];
        const notes = thread.map((r: any) => String(savedOf(r.node_id).request || '').trim()).filter(Boolean).join('\n\n');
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

  async function start(kind: string, nodes: string[]) {
    const mine = nodes.filter((node) => !busy(node) && !(PRR.reply && PRR.reply.busy(node)));
    if (!mine.length) { log(kind + ' skipped, already running', { nodes }); return; }
    log(kind + ' starting', { nodes: mine });
    const boxed = new Map(mine.map((node) => [node, { kind, running: true, started: Date.now() }]));
    boxed.forEach((box, node) => boxes.set(node, box));
    redraw();
    const live = () => mine.filter((node) => boxes.get(node) === boxed.get(node));
    const fail = (list: string[], error: string) => list.forEach((node) => put(node, failure(kind, error)));
    const made = await prompts(kind, mine);
    log(kind + ' prompts', { live: live().length, count: made.list?.length, problem: made.problem });
    if (!live().length) return;
    if (made.problem) return fail(live(), made.problem);
    const list = made.list.filter((one: any) => live().includes(one.key));
    if (!list.length) return fail(live(), 'No comment could be read.');
    const save_ = kind === 'check' ? undefined : place({ items: made.items });
    const sent = await send(JOBS[kind]!, { input: { pr: prInput(made.head), comments: list }, save: save_ });
    log(kind + ' job sent', { ok: sent.ok, job: sent.job, why: sent.ok ? undefined : words(sent) });
    if (!sent.ok) return fail(live(), words(sent));
    // Stop was pressed on some while the job was being started: nothing is saved for those
    list.forEach((one: any) => { if (!live().includes(one.key)) send('cancel', { job: sent.job, key: one.key }); });
    live().forEach((node) => { boxes.get(node).job = sent.job; boxes.get(node).seen = made.items[node] && made.items[node].seen; save(node, { job: kind + ':' + sent.job }); });
    if (!live().length) { send('cancel', { job: sent.job }); return; }
    await follow(kind, sent.job, live(), made.head);
  }

  const failure = (kind: string, error: string) => ({ tone: 'bad', title: 'Couldn\u2019t ' + { reword: 'edit this', draft: 'draft a reply', explain: 'explain this', check: 'check this', address: 'address this' }[kind as 'reword'],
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
    log(kind + ' finished', { node, ok: result.ok, state: result.state, why: result.ok ? undefined : words(result),
      errors: result.output?.results?.map((r: any) => r.error).filter(Boolean) });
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
      const sha = head || PRR.anchors.head();
      const ai = { answer: one.answer, why: String(one.text || ''), sha, ...PRR.reply.commitWords(messages.get(sha)) };
      save(node, { ai });
      announce(agentName() + ' check: ' + checked(ai).verdict);
      return put(node, checked(ai));
    }
    if (!one.text) return fail('The agent gave no ' + (kind === 'draft' ? 'reply.' : 'answer.'));
    if (kind === 'explain') { announce('Explanation ready'); return put(node, explained(one.text)); }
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
    announce('Edited');
    put(node, { tone: 'done', title: 'Edited', old: box.seen, now: applied.body, undo: typeof box.seen === 'string' });
  }
  const explained = (text: string) => ({ kind: 'explain', tone: 'info', title: 'Explanation', sub: 'only visible to you', text });
  const checked = (ai: any) => ({ kind: 'check', tone: 'info', title: agentName() + ' check', verdict: ANSWERS[ai.answer] || 'Unsure.', text: ai.why, small: 'Checked commit', commits: [commit(ai.sha, ai.title, ai.description)] });
  const commit = (sha: string, title?: string, description?: string) => ({ hash: sha, title: title || 'Commit ' + sha.slice(0, 7), description: description || '', url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/commit/' + sha });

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
  const unchanged = () => ({ kind: 'address', running: false, tone: 'info', title: 'Stopped. Nothing changed' });
  async function address(nodes: string[]) {
    if (addressing) return;
    const mine = nodes.filter((node) => !busy(node));
    if (!mine.length) return;
    addressing = true;
    let end!: (stopped: boolean) => void;
    const mineStarting = { stop: false, done: new Promise<boolean>((next) => { end = next; }), end: (stopped: boolean) => end(stopped) };
    starting = mineStarting;
    mine.forEach((node) => boxes.set(node, { kind: 'address', running: true, started: Date.now() }));
    redraw();
    const over = (state: () => object) => { mine.forEach((node) => { if (busy(node)) put(node, state()); }); starting = null; addressing = false; redraw(); mineStarting.end(true); };
    const failed = (error: string) => over(() => failure('address', error));
    const boxed = new Map(mine.map((node) => [node, boxes.get(node)]));
    const at = ctx!;
    const moved = () => mine.some((node) => boxes.get(node) !== boxed.get(node));
    const left = (stopped: boolean) => { if (starting === mineStarting) starting = null; mineStarting.end(stopped); };
    const made: any = await comments(mine);
    // another pull request is on the page now: these comments must not be sent for it
    if (moved()) return left(true);
    if (mineStarting.stop) return over(unchanged);
    if (made.problem) return failed(made.problem);
    if (!made.list.length) return failed('No comment could be read.');
    const reply = await send('address', { input: { pr: prInput(made.head), comments: made.list } });
    // the page moved on while the run was starting: it is saved on the pull request it was started for
    if (!ctx || ctx.owner !== at.owner || ctx.repo !== at.repo || ctx.pr !== at.pr) {
      if (reply.ok) mine.forEach((node) => PRR.block.save(at, { node_id: node }, { job: 'address:' + reply.output.id }));
      return left(!reply.ok);
    }
    if (!reply.ok) return failed(words(reply));
    run = { id: reply.output.id, started: Date.now(), nodes: mine };
    mine.forEach((node) => { jobbed.add(node); save(node, { job: 'address:' + run!.id }); });
    starting = null;
    if (mineStarting.stop) mineStarting.end(await halt()); else mineStarting.end(false);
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
    if (!run || run.id !== id) return;
    clearTimeout(run.timer);
    run.fails = found ? 0 : (run.fails || 0) + 1;
    if (!found && (run.fails >= GIVE_UP || ['none', 'permission', 'missing'].includes(reply.state))) return lose(reply.ok ? agentName() + ' no longer lists this run.' : words(reply));
    if (!found || found.state === 'running') run.timer = window.setTimeout(poll, document.hidden ? RUN_POLL_MS * 3 : RUN_POLL_MS);
    else { run = null; addressing = false; redraw(); }
  }

  // The agent stopped answering: the spinners end. The saved job stays, so a reload looks for the run again.
  function lose(why: string) {
    run!.nodes.forEach((node) => { if (busy(node) && boxes.get(node).kind === 'address') put(node, failure('address', why)); });
    run = null; addressing = false;
    redraw();
  }

  // once after the page's comments are read: what was running before a reload is picked up again
  async function look() {
    const at = ctx && ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (!at || looked === at || !data() || !PRR.reply.flags().check) return;
    looked = at;
    const waiting = new Map<string, string[]>(), ran = new Map<string, string[]>();
    Object.keys(data().data).forEach((node) => {
      const job = data().data[node].job;
      if (job && !boxes.has(node)) waiting.set(job, (waiting.get(job) || []).concat(node));
    });
    waiting.forEach((nodes, job) => {
      const cut = job.indexOf(':'), kind = job.slice(0, cut), id = job.slice(cut + 1);
      if (kind === 'address') { ran.set(id, nodes); nodes.forEach((node) => jobbed.add(node)); return; }
      if (!JOBS[kind]) return;
      nodes.forEach((node) => boxes.set(node, { kind, running: true, started: Date.now(), job: id }));
      redraw();
      follow(kind, id, nodes, '');
    });
    const reply = await send('addresses', { input: { pr: prInput() } });
    if (looked !== at) return;
    if (!reply.ok) {
      // a saved run may still be going: ask again, a few times
      if (ran.size && ++lookFails < GIVE_UP) setTimeout(() => { if (looked === at) { looked = ''; look(); } }, RUN_POLL_MS);
      return;
    }
    if (addressing) return;
    const last = reply.output.runs.slice().sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    if (!last) return;
    const nodes = (ran.get(last.id) || []).filter((node) => !boxes.has(node)), started = Date.parse(last.created_at) || Date.now();
    nodes.forEach((node) => boxes.set(node, { kind: 'address', running: true, started }));
    if (last.state === 'running') { run = { id: last.id, started, nodes }; addressing = true; redraw(); poll(); }
    else await show(last, nodes);
  }

  function addressed(found: any, result: any) {
    const commits = result.outcome === 'addressed' ? found.commits : [];
    return { kind: 'address', run: found, running: false, commits,
      tone: result.error ? 'bad' : result.outcome === 'addressed' ? 'done' : 'info',
      title: result.error ? 'Couldn\u2019t address this' : result.outcome === 'addressed' ? 'Addressed' : 'No code changed',
      error: result.error || null, details: result.error ? found.details : null, text: result.note || null };
  }

  // What a result changes is applied once, whatever page reads it, and marked only after it worked. A reply is saved
  // without a press only the first time: a failed one is tried again only with the box's button
  const apply = (found: any, result: any, row: any, pressed?: boolean) => locked(async () => {
    const node = result.key, mark = found.id + ' ' + node;
    if ((await list(APPLIED)).includes(mark)) return {};
    let said: any = {};
    if (result.outcome !== 'addressed' && result.reply && row) {
      if (!pressed && (await list(TRIED)).includes(mark)) return { text: result.reply, small: 'Not saved on GitHub.', retry: 'Save as pending reply' };
      await add(TRIED, mark);
      const sent = await PRR.block.ask(PRR.contract.op.REPLY_PENDING, place({ comment_id: row.id, text: result.reply }));
      // the draft stays in the box until it is saved
      if (!sent.ok || !sent.added) return { text: result.reply, error: sent.reason === 'pending-reply' ? 'You already have a pending reply here.' : words(sent), retry: 'Save as pending reply' };
      said = { small: 'Saved as a pending reply.' };
      addReply(node, sent.html, result.reply);
    }
    await add(APPLIED, mark);
    return said;
  });

  async function show(found: any, restored: string[] = []) {
    const closed = await list(DISMISSED), reverted = (await list(REVERTED)).includes(found.id);
    // a newer job's box on the comment is not this run's to replace
    const other = (node: string) => !!(boxes.get(node) && boxes.get(node).kind !== 'address');
    for (const result of found.results) {
      const node = result.key, row = rowOf(node), mark = found.id + ' ' + node;
      if (!row && !points.has(node)) continue;
      if (run && !run.nodes.includes(node)) run.nodes.push(node);
      if (other(node)) continue;
      if (closed.includes(mark)) { boxes.delete(node); continue; }
      if (reverted) { boxes.set(node, revertedBox(found)); continue; }
      boxes.set(node, Object.assign(addressed(found, result), !row && result.outcome !== 'addressed' && result.reply ? { text: result.reply } : {}));
      if (result.error) continue;
      if (!outcomes.has(mark)) outcomes.set(mark, apply(found, result, row));
      const said = await outcomes.get(mark);
      const at = boxes.get(node);
      if (at && at.kind === 'address') Object.assign(at, said, said.retry ? { again: () => { outcomes.set(mark, apply(found, result, row, true)); show(found); } } : {});
    }
    if (found.state !== 'running') {
      const nodes = new Set((run && run.id === found.id ? run.nodes : []).concat(restored, found.results.map((r: any) => r.key)));
      nodes.forEach((node) => {
        // a newer job saved on the comment keeps its place
        if (jobbed.delete(node) && !(other(node) && busy(node))) save(node, { job: null });
        const box = boxes.get(node);
        if (!box || box.kind !== 'address' || !box.running) return;
        if (closed.includes(found.id + ' ' + node)) { boxes.delete(node); return; }
        boxes.set(node, found.state === 'stopped' ? stoppedBox(found)
          : Object.assign({ kind: 'address', run: found, running: false, details: found.details }, failure('address', (found.state === 'failed' && found.message) || 'Address ended without a result.')));
      });
    }
    redraw();
  }

  const stoppedBox = (found: any) => ({ kind: 'address', run: found, running: false, tone: 'info', commits: found.commits,
    title: found.commits.length ? 'Stopped. The commit was kept' : 'Stopped. Nothing changed',
    text: !found.commits.length && found.folder ? 'No commits were made. Unfinished edits may be in ' + found.folder + '.' : null });

  // answers whether it stopped
  function stop(node: string): Promise<boolean> {
    const box = boxes.get(node);
    if (!box || !box.running) return halting || Promise.resolve(true);
    if (box.kind !== 'address') {
      delete savedOf(node).job;
      save(node, { job: null });
      put(node, { tone: 'info', title: 'Stopped. Nothing changed' });
      // a job for several comments runs on while one of them still wants it, and saves nothing for this one
      if (box.job) {
        send('cancel', { job: box.job, key: node });
        if (!Array.from(boxes.values()).some((other) => other.running && other.job === box.job)) send('cancel', { job: box.job });
      }
      return Promise.resolve(true);
    }
    if (starting) { starting.stop = true; return starting.done; }
    return halting || halt();
  }
  function halt(): Promise<boolean> {
    if (!run) return Promise.resolve(false);
    const id = run.id;
    halting = (async () => {
      await send('stop', { input: { pr: prInput(), id } });
      const reply = await send('addresses', { input: { pr: prInput() } });
      const found = reply.ok && reply.output.runs.find((r: any) => r.id === id);
      if (!found || found.state === 'running') {
        // still working: its box and Stop stay, and the poll carries on
        announce('Couldn\u2019t stop. ' + (reply.ok ? agentName() + ' is still working.' : agentName() + ' could not be reached.'));
        redraw();
        return false;
      }
      if (run && run.id === id) clearTimeout(run.timer);
      await show(found);
      run = null; addressing = false;
      redraw();
      if (found.commits.length) offerRevert(found);
      return true;
    })().finally(() => { halting = null; });
    return halting;
  }
  async function offerRevert(found: any) {
    const one = found.commits.length === 1;
    const revertIt = await UI.confirm.ask({
      title: 'Keep what ' + agentName() + ' committed?', wide: true,
      lines: [(one ? 'It was' : 'They were') + ' committed before you pressed Stop.'],
      content: el('div', {}, UI.resultBox.commits(found.commits), el('p', {}, 'Revert makes a new commit that undoes ' + (one ? 'it.' : 'them.'))),
      confirmLabel: 'Revert', cancelLabel: 'Leave it', plain: true, runningLabel: 'Reverting\u2026',
      run: () => revert(found),
    });
    if (!revertIt) redraw();
  }

  const revertedBox = (found: any, commits?: any[]) => ({ kind: 'address', run: found, running: false, tone: 'done', title: 'Reverted', commits });
  async function revert(found: any) {
    const reply = await PRR.block.ask(PRR.contract.op.REVERT, place({ folder: found.folder, commits: found.commits.map((c: any) => c.hash) }));
    const done = reply.ok && reply.reverted;
    if (done) await locked(() => add(REVERTED, found.id));
    boxes.forEach((box, node) => {
      if (!box.run || box.run.id !== found.id) return;
      boxes.set(node, done ? revertedBox(found, reply.commits)
        : { kind: 'address', run: found, running: false, tone: 'bad', title: 'Couldn\u2019t revert', commits: found.commits, error: reply.message || words(reply), details: reply.details });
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
    if (at.running && !at.shown) { at.shown = true; log(at.kind + ' running box built', { node }); }
    const row = rowOf(node) || points.get(node);
    const loc = row && row.path ? row.path.split('/').pop() + (row.line ? ':' + row.line : '') : '';
    if (at.running) {
      const [action, doing] = WORKING[at.kind]!;
      return UI.resultBox.box({ running: true, started: at.started, action, loc, words: agentName() + ' ' + doing }, { stop: () => stop(node) });
    }
    return UI.resultBox.box(Object.assign({ loc }, at), { dismiss: () => dismiss(node), undo: () => undo(node), retry: at.again });
  }

  PRR.agent = {
    box, busy, start, checking: (node: string) => boxes.get(node)?.kind === 'check', address: (nodes: string[]) => address(nodes), stop,
    // Stop for a whole bulk run: what has not started yet must not start
    halt: () => { halts++; }, halts: () => halts,
    committed: (nodes: string[]) => nodes.some((node) => { const at = boxes.get(node); return !!(at && at.kind === 'address' && at.commits && at.commits.length); }),
    explain: (node: string) => start('explain', [node]),
    sig: (node: string) => (boxes.has(node) || savedOf(node).explain || (points.has(node) && savedOf(node).ai) ? version + 1 : 0),
    point: (key: string, point: object) => points.set(key, point),
    failed: (node: string) => !!(boxes.get(node) && boxes.get(node).tone === 'bad'),
    addressing: () => addressing,
    open(next: PrrPageCtx) { if (!ctx || ctx.owner !== next.owner || ctx.repo !== next.repo || ctx.pr !== next.pr) { boxes.clear(); points.clear(); if (run) clearTimeout(run.timer); run = null; addressing = false; looked = ''; lookFails = 0; jobbed.clear(); outcomes.clear(); } ctx = next; },
    look,
  };
})();
