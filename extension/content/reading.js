// What the saved review says about reading the change, read once per pull request for the review bar and the file-header chips.
(function (PRR) {
  'use strict';
  if (PRR.reading) return;
  const A = PRR.anchors;
  const M = PRR.contract.message;
  const RETRY_MS = 20000;
  const MAX_PAGES = 50;
  const ROLES = ['Logic', 'Types', 'Setup', 'Styles', 'Config', 'Tests', 'Docs', 'Lockfile', 'Other'];
  const WHY = {
    Logic: 'The behaviour changes in these files.',
    Types: 'Types and data shapes the logic relies on.',
    Setup: 'These files register or export the new code.',
    Styles: 'Styling only.',
    Config: 'Configuration and build settings.',
    Tests: 'Tests for the change.',
    Docs: 'Documentation only.',
    Lockfile: 'A generated lockfile.',
    Other: 'Files that fit no other group.'
  };
  const REST = { name: 'Other files', why: 'Files the review put in no chapter.' };

  const str = (v) => (typeof v === 'string' ? v : '');
  const rowsOf = (v) => (Array.isArray(v) ? v.filter((r) => typeof r === 'object').filter(Boolean) : []);
  const sha256 = async (text) => Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text)))).map((b) => b.toString(16).padStart(2, '0')).join('');

  async function ask(message) {
    const failure = { ok: false, state: 'host-error' };
    try {
      return (await chrome.runtime.sendMessage(Object.assign({ v: PRR.contract.version }, message))) ?? failure;
    } catch (e) { return failure; }
  }

  // The review's own chapters, each a group, with the files no chapter names in a last group.
  function topicGroups(part, files) {
    const topics = rowsOf(part.chapters).filter((c) => c.kind === 'topic').filter((c) => Array.isArray(c.files));
    const taken = new Set();
    const groups = topics.map((c) => {
      const paths = c.files.map(str).filter(Boolean).filter((p) => !taken.has(p));
      paths.forEach((p) => taken.add(p));
      const why = str(c.why) || str(c.text);
      return { id: str(c.id), name: PRR.clean(str(c.title), 40), why: PRR.clean(why, 300), paths };
    }).filter((g) => g.paths.length);
    const rest = files.map((f) => f.path).filter((p) => !taken.has(p));
    const leftover = groups.length > 0 && rest.length > 0;
    if (leftover) groups.push({ id: '', name: REST.name, why: REST.why, paths: rest });
    return groups;
  }

  // One group per role, ordered by where the walkthrough's reading order first names one of its files.
  function roleGroups(part, files) {
    const named = files.filter((f) => f.role);
    if (!named.length) return [];
    const order = new Map();
    rowsOf(part.reading).map((r) => str(r.path)).filter(Boolean).forEach((p) => { order.set(p, order.get(p) ?? order.size); });
    const far = order.size + files.length;
    const place = (p) => order.get(p) ?? far;
    const by = new Map();
    files.forEach((f) => {
      const role = ROLES.includes(f.role) ? f.role : 'Other';
      by.set(role, (by.get(role) ?? []).concat(f.path));
    });
    const groups = Array.from(by.entries()).map(([role, paths]) => {
      const sorted = paths.map((p, at) => ({ p, at })).sort((a, b) => place(a.p) - place(b.p) || a.at - b.at).map((x) => x.p);
      return { id: '', name: role, why: WHY[role], paths: sorted };
    });
    const lead = (g) => Math.min(...g.paths.map(place));
    return groups.sort((a, b) => lead(a) - lead(b) || ROLES.indexOf(a.name) - ROLES.indexOf(b.name));
  }

  function groupsOf(part, files) {
    const own = topicGroups(part, files);
    return own.length ? own : roleGroups(part, files);
  }

  async function wholePart(reviewId) {
    let data = null, offset = 0;
    for (let pages = 0; pages < MAX_PAGES; pages++) {
      const reply = await ask({ type: M.PART, review_id: reviewId, part: 'walkthrough', offset });
      if (!reply.ok) return data;
      const rows = rowsOf(Object(reply.data).files);
      if (data) data.files.push(...rows);
      else data = Object.assign({}, reply.data, { files: rows.slice() });
      const more = Number.isInteger(reply.next) ? reply.next > offset : false;
      if (!more) return data;
      offset = reply.next;
    }
    return data;
  }

  async function read(ctx) {
    const loaded = await ask({ type: M.LOAD, owner: ctx.owner, repo: ctx.repo, pr: ctx.pr, head: A.head() });
    const state = str(loaded.state) || 'host-error';
    if (!loaded.ok) return { ok: false, state };
    const review = Object(loaded.review);
    const part = (await wholePart(review.id)) ?? { files: [] };
    const files = [];
    for (const f of part.files) {
      const path = str(f.path);
      if (path) files.push({ path, role: str(f.role), note: PRR.clean(str(f.note), 300), hash: await sha256(path) });
    }
    const groups = groupsOf(part, files);
    const byPath = new Map(), byHash = new Map(files.map((f) => [f.hash, f.path]));
    const noteOf = new Map(files.map((f) => [f.path, f.note]));
    groups.forEach((group, g) => group.paths.forEach((path, at) => byPath.set(path, { group, g, at, note: noteOf.get(path) ?? '' })));
    const findings = rowsOf(loaded.findings);
    return { ok: true, review, findings, part, files, groups, byPath, byHash };
  }

  let held = { key: '', at: 0, promise: null, ok: false };
  // Answers from the one read kept for this pull request, and reads again 20 seconds after a read that failed.
  function load(ctx) {
    const key = ctx.owner + '/' + ctx.repo + '#' + ctx.pr;
    const same = held.key === key;
    const waiting = held.ok === null;
    const good = held.ok === true || waiting || Date.now() - held.at < RETRY_MS;
    const keep = same && good;
    if (keep) return held.promise;
    const mine = { key, at: Date.now(), promise: null, ok: null };
    mine.promise = read(ctx).then((got) => { mine.ok = got.ok; mine.at = Date.now(); return got; }, () => { mine.ok = false; mine.at = Date.now(); return { ok: false, state: 'host-error' }; });
    held = mine;
    return mine.promise;
  }

  PRR.reading = { load, groupsOf, forget: () => { held = { key: '', at: 0, promise: null, ok: false }; } };
})(self.PRR);
