// Explain and Address: run by the connected agent through the helper, with their result boxes under the comment.
// Explain's answer is kept for the page only. Address runs are kept by the adapter and read back with `addresses`.
interface Prr { agent?: any }
(function () {
  'use strict';
  const PRR: any = self.PRR, UI: any = self.PRRUI;
  const POLL_MS = 500, RUN_POLL_MS = 5000, APPLIED = 'prr.addressApplied';
  const boxes = new Map<string, any>();      // node id -> what its box shows
  let ctx: PrrPageCtx | null = null, run: { id: string; started: number; timer?: number } | null = null, looked = '', addressing = false, stopping = false;

  const el = (...a: any[]) => UI.kit.el(...a);
  const send = async (type: string, fields: object): Promise<any> => {
    try { return (await (self as any).PRR_SWITCH.send(Object.assign({ v: PRR.contract.version, type: 'ai.' + type }, fields))) || { ok: false }; } catch (e) { return { ok: false }; }
  };
  const data = () => PRR.block.state().data;
  const rowOf = (node: string) => (data() ? data().comments.find((r: any) => r.node_id === node) : null);
  const place = (more: object) => Object.assign({ owner: ctx!.owner, repo: ctx!.repo, pr: ctx!.pr }, more);
  const prInput = (head?: string) => {
    const pr: { url: string; head_sha?: string } = { url: 'https://github.com/' + ctx!.owner + '/' + ctx!.repo + '/pull/' + ctx!.pr };
    const sha = head || PRR.anchors.head();
    if (/^[0-9a-f]{40}$/.test(sha)) pr.head_sha = sha;
    return pr;
  };
  const words = (reply: any) => reply.message || UI.errors.words(reply);
  let version = 0;
  const redraw = () => { version++; PRR.block.redraw(); };
  const busy = (node: string) => !!(boxes.get(node) && boxes.get(node).running);

  // the comments as the adapter takes them, with their annotations
  async function comments(nodes: string[]) {
    const rows = nodes.map(rowOf).filter(Boolean);
    const got = await PRR.block.ask(PRR.contract.op.REPLY_FACTS, place({ comment_ids: rows.map((r: any) => r.id) }));
    if (!got.ok) return { problem: words(got) };
    const list: object[] = [], keys: string[] = [];
    for (const row of rows as any[]) {
      const facts = got.facts[String(row.id)];
      if (!facts || facts.missing) { put(row.node_id, { error: (facts && facts.missing) || 'That comment could not be read.' }); continue; }
      list.push(PRR.reply.comment(row.node_id, facts, got.viewer));
      keys.push(row.node_id);
    }
    return { list, keys, head: got.head };
  }

  function put(node: string, state: object) {
    boxes.set(node, Object.assign({ kind: 'address' }, boxes.get(node), { running: false }, state));
    redraw();
  }
  function dismiss(node: string) { boxes.delete(node); redraw(); if (PRR.block.focusBack) PRR.block.focusBack(node, 'ai'); }

  async function explain(node: string) {
    if (busy(node)) return;
    const mine: any = { kind: 'explain', running: true, started: Date.now() };
    boxes.set(node, mine);
    redraw();
    const stale = () => boxes.get(node) !== mine;
    const fail = (error: string) => { if (!stale()) put(node, { error }); };
    const made: any = await comments([node]);
    if (stale()) return;
    if (made.problem) return fail(made.problem);
    if (!made.list.length) return;
    const sent = await send('explain', { input: { pr: prInput(made.head), comments: made.list } });
    if (!sent.ok) return fail(words(sent));
    mine.job = sent.job;
    for (;;) {
      if (stale()) { send('cancel', { job: sent.job }); return; }
      const reply = await send('job', { job: sent.job });
      if (!reply.ok) return fail(words(reply));
      if (reply.state === 'done') {
        const out = reply.result && reply.result.output;
        const one = out && out.results.find((r: any) => r.key === node);
        if (!one || one.error) return fail((one && one.error) || words(reply.result || {}));
        if (!stale()) put(node, { text: one.text });
        return;
      }
      await new Promise((done) => setTimeout(done, POLL_MS));
    }
  }

  // ---- Address: one run at a time on a pull request
  async function address(nodes: string[]) {
    if (addressing) return;
    addressing = true;
    nodes.forEach((node) => boxes.set(node, { kind: 'address', running: true, started: Date.now() }));
    redraw();
    const failed = (error: string) => { nodes.forEach((node) => { if (busy(node)) put(node, { error }); }); addressing = false; redraw(); };
    const made: any = await comments(nodes);
    if (made.problem) return failed(made.problem);
    if (!made.list.length) return failed('No comment could be read.');
    const reply = await send('address', { input: { pr: prInput(made.head), comments: made.list } });
    if (!reply.ok) return failed(words(reply));
    run = { id: reply.output.id, started: Date.now() };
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

  // once after the page's comments are read: a run started before a reload is picked up again
  async function look() {
    const at = ctx && ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    if (!at || looked === at || !data() || !PRR.reply.flags().check) return;
    looked = at;
    const reply = await send('addresses', { input: { pr: prInput() } });
    if (!reply.ok) return;
    const last = reply.output.runs.slice().sort((a: any, b: any) => String(b.created_at).localeCompare(String(a.created_at)))[0];
    if (!last) return;
    if (last.state === 'running') { run = { id: last.id, started: Date.parse(last.created_at) || Date.now() }; addressing = true; poll(); }
    else await show(last);
  }

  // each result is applied to its comment once, whatever page reads it
  async function claim(mark: string) {
    const held = ((await chrome.storage.local.get(APPLIED))[APPLIED] || []) as string[];
    if (held.includes(mark)) return false;
    await chrome.storage.local.set({ [APPLIED]: held.concat(mark).slice(-200) });
    return true;
  }

  async function show(found: any) {
    for (const result of found.results) {
      const node = result.key, row = rowOf(node);
      if (!row) continue;
      const before = boxes.get(node);
      boxes.set(node, { kind: 'address', run: found, result, error: result.error || null, running: false, replied: before && before.replied });
      if (result.error || !(await claim(found.id + ' ' + node))) continue;
      // the only status an agent changes by itself
      if (result.outcome === 'addressed') {
        const saved = await PRR.block.save(ctx, row, { status: 'addressed', seen_id: row.last_id || row.id });
        if (saved && saved.ok === false) continue;
      } else if (result.reply) {
        const sent = await PRR.block.ask(PRR.contract.op.REPLY_PENDING, place({ comment_id: row.id, text: result.reply }));
        boxes.get(node).replied = sent.message || (sent.ok && sent.added ? 'A reply was added to your pending review.' : words(sent));
      }
    }
    if (found.state !== 'running') {
      boxes.forEach((box, node) => {
        if (box.kind !== 'address' || !box.running) return;
        const error = found.state === 'failed' ? found.message || 'Address ended without a result.' : null;
        boxes.set(node, { kind: 'address', run: found, running: false, error, note: found.state === 'stopped' ? stoppedWords(found) : error ? '' : 'Address ended without a result.' });
      });
    }
    redraw();
  }

  const stoppedWords = (found: any) => found.commits.length ? 'Stopped.' : 'Stopped. No commits were made.' + (found.folder ? ' Unfinished edits may be in ' + found.folder + '.' : '');

  async function stop(node: string) {
    const box = boxes.get(node);
    if (!box) return;
    if (box.kind === 'explain') { if (box.job) send('cancel', { job: box.job }); boxes.set(node, { kind: 'explain', running: false, note: 'Stopped. Nothing changed.' }); redraw(); return; }
    if (!run || stopping) return;
    stopping = true;
    const id = run.id;
    await send('stop', { input: { pr: prInput(), id } });
    const reply = await send('addresses', { input: { pr: prInput() } });
    stopping = false;
    const found = reply.ok && reply.output.runs.find((r: any) => r.id === id);
    if (!found) return;
    clearTimeout(run.timer);
    run = null; addressing = false;
    await show(found);
    if (found.commits.length) {
      UI.confirm.ask({
        title: 'Revert the commits already made?', content: commitList(found.commits), wide: true,
        lines: ['Address was stopped after making these commits.'],
        confirmLabel: 'Revert', cancelLabel: 'Leave it', danger: true, runningLabel: 'Reverting…',
        run: () => revert(node, found),
      });
    }
  }

  async function revert(node: string, found: any) {
    const reply = await PRR.block.ask(PRR.contract.op.REVERT, place({ folder: found.folder, commits: found.commits.map((c: any) => c.hash) }));
    boxes.forEach((box, key) => {
      if (box.run && box.run.id === found.id) {
        boxes.set(key, Object.assign({}, box, reply.ok && reply.reverted ? { result: null, error: null, note: 'Reverted', reverted: reply.commits }
          : { error: reply.message || words(reply), details: reply.details }));
      }
    });
    redraw();
  }

  // one commit block everywhere: title, short hash, description, and Open
  function commitList(commits: any[]) {
    return el('ul', { class: 'prr-commits' }, ...commits.map((c) => el('li', { class: 'prr-commit' },
      el('div', { class: 'prr-commit-text' },
        el('a', { href: c.url, target: '_blank', rel: 'noopener', class: 'prr-commit-title' }, c.title), ' ',
        el('a', { href: c.url, target: '_blank', rel: 'noopener', class: 'prr-commit-hash' }, el('code', {}, String(c.hash).slice(0, 7))),
        c.description ? el('p', { class: 'prr-commit-description' }, c.description) : null),
      el('a', { href: c.url, target: '_blank', rel: 'noopener', class: 'prr-button prr-button-small prr-commit-open', 'aria-label': 'Open commit ' + String(c.hash).slice(0, 7) + ' on GitHub' }, 'Open'))));
  }

  const clock = (from: number) => { const s = Math.max(0, Math.floor((Date.now() - from) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

  function box(node: string): HTMLElement | null {
    const at = boxes.get(node);
    if (!at) return null;
    const title = at.kind === 'explain' ? 'Explain' : 'Address';
    const heading = el('p', { class: 'prr-result-head' }, UI.kit.icon(at.kind === 'explain' ? 'book' : 'check'), el('strong', {}, title),
      at.kind === 'explain' ? el('span', { class: 'prr-result-private' }, 'only visible to you') : null);
    const body: unknown[] = [];
    if (at.running) {
      const time = el('span', { class: 'prr-result-time' }, clock(at.started));
      const timer = setInterval(() => { if (!time.isConnected) clearInterval(timer); else time.textContent = clock(at.started); }, 1000);
      const press = UI.kit.button('Stop', { 'data-act': 'stop-agent' }, 'small');
      press.addEventListener('click', () => { press.setAttribute('aria-disabled', 'true'); stop(node); });
      heading.append(time, press);
      body.push(el('p', { role: 'status' }, at.kind === 'explain' ? 'The agent is explaining' : 'The agent is addressing this'));
    } else {
      const close = UI.kit.button(UI.kit.icon('x'), { 'data-act': 'dismiss-result', 'aria-label': 'Dismiss ' + title }, 'small');
      close.addEventListener('click', () => dismiss(node));
      heading.append(close);
      const result = at.result;
      if (at.text) body.push(el('p', { class: 'prr-result-text', role: 'status' }, at.text));
      if (at.error) body.push(el('p', { role: 'alert' }, at.error));
      const details = at.details || (at.error && at.run && at.run.details);
      if (details) body.push(el('details', {}, el('summary', {}, 'Read details'), el('pre', {}, details)));
      if (at.note) body.push(el('p', { role: 'status' }, at.note));
      if (result && result.note) body.push(el('p', { class: 'prr-result-text' }, result.note));
      if (at.replied) body.push(el('p', {}, at.replied));
      const commits = at.reverted || (result && at.run.commits);
      if (commits && commits.length) body.push(commitList(commits));
    }
    return el('div', { class: 'prr-result-box', role: 'group', 'aria-label': title + ' result' }, heading, ...body);
  }

  PRR.agent = {
    box, busy, explain, sig: (node: string) => (boxes.has(node) ? version : 0), address: (nodes: string[]) => address(nodes), stop,
    addressing: () => addressing,
    open(next: PrrPageCtx) { if (!ctx || ctx.owner !== next.owner || ctx.repo !== next.repo || ctx.pr !== next.pr) { boxes.clear(); if (run) clearTimeout(run.timer); run = null; addressing = false; } ctx = next; },
    look,
  };
})();
