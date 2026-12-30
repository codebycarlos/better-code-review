// Labels on GitHub's own rows of the Checks tab. A failed check gets grey text beside its name: "Also failing on the base branch"
// or "Passes on the base branch". A workflow with such checks gets one line under its name, so the fact shows while the box is folded.
// GitHub draws the list, the states and the links. Nothing here repeats them.
// <html data-prr-check-notes-state> is idle, no-anchor, loading, none, on or message; data-prr-check-notes-count is the labelled rows.
// A page that is not a Checks tab gets the state and nothing else.
interface PrrCheckNoteRow { inherited: boolean | null; note: string }
interface PrrSuiteAt { box: Element | null; head: Element | null; title: Element | null }
interface Prr { checkNotes: { count(): number } }
interface PrrCheckNotesReply { ok: boolean; state?: string; unavailable?: string; base?: unknown; checks?: ({ state: string; inherited: unknown; note: unknown; link: unknown } | null)[] }
(function (PRR: Prr) {
  'use strict';
  if (PRR.checkNotes) return;
  const K = PRR.anchors.checks;
  const OURS = 'data-prr-check-note';
  const STYLE = 'prr-check-note-style';
  const CSS = '.prr-check-note-line{display:block;font-size:12px;font-weight:400;line-height:1.5;color:var(--fgColor-muted,#59636e)}'
    + '.prr-check-note{margin-left:var(--base-size-8, 8px);font-size:12px;font-weight:400;color:var(--fgColor-muted,#59636e)}';
  const REFRESH_MS = 60000;   // the helper keeps its answer this long, so asking sooner tells nothing new
  const LABEL = { yes: 'Also failing on the base branch', no: 'Passes on the base branch' };
  const html = document.documentElement;
  let key = '', found: Map<string, PrrCheckNoteRow> | null = null, base = '', loadedAt = 0, loading: Promise<PrrCheckNotesReply> | null = null, running = false, again = false;
  PRR.checkNotes = { count: () => document.querySelectorAll('[' + OURS + '="job"]').length };

  function stamp(state: string, detail?: unknown) {
    html.dataset.prrCheckNotesState = state;
    if (state === 'idle') delete html.dataset.prrCheckNotesCount; else html.dataset.prrCheckNotesCount = String(PRR.checkNotes.count());
    if (detail) html.dataset.prrCheckNotesDetail = String(detail).slice(0, 200); else delete html.dataset.prrCheckNotesDetail;
  }
  function context() {
    const m = location.pathname.match(/^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/checks(?:\/|$)/);
    return m ? { owner: m[1], repo: m[2], pr: m[3] } : null;
  }
  async function op(name: string, fields: object): Promise<PrrCheckNotesReply> {
    const failure = { ok: false, state: 'host-error' };
    try {
      const reply = await self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP, op: name, fields });
      return reply ? reply : failure;
    } catch (e) { return failure; }
  }
  // "<run>/<job>" -> {inherited, note} for each failed check. inherited is null where the helper could not compare it with the base branch.
  function indexOf(reply: PrrCheckNotesReply) {
    const out = new Map<string, PrrCheckNoteRow>();
    (Array.isArray(reply.checks) ? reply.checks : []).forEach((c) => {
      if (!c || c.state !== 'failed') return;
      const at = K.jobKey(c.link);
      if (at) out.set(at, { inherited: typeof c.inherited === 'boolean' ? c.inherited : null, note: typeof c.note === 'string' ? c.note : '' });
    });
    return out;
  }

  function addStyle() {
    if (document.getElementById(STYLE)) return;
    const style = document.createElement('style');
    style.id = STYLE;
    style.textContent = CSS;
    (document.head || html).appendChild(style);
  }
  function removeAll() { document.querySelectorAll('[' + OURS + ']').forEach((n) => n.remove()); }

  function label(link: Element, row: PrrCheckNoteRow, kept: Set<Element>) {
    const said = row.inherited ? LABEL.yes : LABEL.no;
    const text = row.note ? said + '. ' + row.note : said;
    const next = link.nextElementSibling;
    const have = next && next.getAttribute(OURS) === 'job' ? next : null;
    if (have && have.textContent === text) { kept.add(have); return; }
    const node = PRR.el('span', 'prr-check-note', text);
    node.setAttribute(OURS, 'job');
    link.after(node);
    kept.add(node);
  }
  function lineText(rows: PrrCheckNoteRow[]) {
    const n = rows.length, also = rows.filter((r) => r.inherited).length, on = ' on ' + (base || 'the base branch');
    const passes = rows.filter((r) => r.inherited === false).length;
    if (!also && passes < n) return passes + ' of ' + n + ' failed checks ' + (passes === 1 ? 'passes' : 'pass') + on;
    if (!also) return (n === 1 ? 'The failed check passes' : 'All ' + n + ' failed checks pass') + on;
    if (also < n) return also + ' of ' + n + ' failed checks also fail' + on;
    return (n === 1 ? 'The failed check also fails' : 'All ' + n + ' failed checks also fail') + on;
  }
  function line(suite: PrrSuiteAt, rows: PrrCheckNoteRow[], kept: Set<Element>) {
    const text = lineText(rows);
    const have = suite.head!.querySelector('[' + OURS + '="suite"]');
    if (have && have.textContent === text) { kept.add(have); return; }
    const node = PRR.el('span', 'prr-check-note-line', text);
    node.setAttribute(OURS, 'suite');
    if (suite.title) suite.title.after(node); else suite.head!.appendChild(node);
    kept.add(node);
  }
  function draw(list: Element) {
    const kept = new Set<Element>(), suites = new Map<Element | null, { suite: PrrSuiteAt; rows: PrrCheckNoteRow[] }>();
    K.jobs(list).forEach((link: Element) => {
      const row = found!.get(K.jobKey(link.getAttribute('href')));
      if (!row) return;
      if (row.inherited !== null) label(link, row, kept);
      const suite: PrrSuiteAt = K.suiteOf(link);
      if (!suite.head) return;
      if (!suites.has(suite.box)) suites.set(suite.box, { suite, rows: [] });
      suites.get(suite.box)!.rows.push(row);
    });
    suites.forEach(({ suite, rows }) => { if (rows.some((r) => r.inherited !== null)) line(suite, rows, kept); });
    document.querySelectorAll('[' + OURS + ']').forEach((n) => { if (!kept.has(n)) n.remove(); });
  }

  async function apply() {
    if (running) { again = true; return; }
    running = true;
    try {
      const ctx = PRR.isOff() ? null : context();
      if (!ctx) { if (key) { key = ''; found = null; loading = null; removeAll(); } stamp('idle'); return; }
      const now = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
      if (now !== key) { key = now; found = null; loading = null; loadedAt = 0; removeAll(); }
      const list = K.find().elements[0];
      if (!list) { removeAll(); stamp('no-anchor', 'list'); return; }
      if (!K.jobs(list).length) { removeAll(); stamp('no-anchor', 'jobs'); return; }
      const fresh = found ? Date.now() - loadedAt < REFRESH_MS : false;
      if (!fresh) {
        if (loadedAt && Date.now() - loadedAt < REFRESH_MS) return;
        if (!found) stamp('loading');
        loading = loading || op('pr_checks', ctx);
        const reply = await loading;
        loading = null;
        if (key !== now) return;
        loadedAt = Date.now();
        if (!reply.ok || reply.unavailable) { found = null; removeAll(); stamp('message', reply.ok ? reply.unavailable : reply.state); return; }
        found = indexOf(reply);
        base = typeof reply.base === 'string' ? reply.base : '';
      }
      addStyle();
      draw(list);
      stamp(PRR.checkNotes.count() ? 'on' : 'none');
    } catch (e) {
      stamp('message', String(e));
    } finally {
      running = false;
      if (again) { again = false; schedule(); }
    }
  }

  const schedule = () => PRR.loop.schedule();
  PRR.loop.register('check-notes', apply, { surfaces: ['check notes'], stamp: 'prrCheckNotes' });
})(self.PRR);
