// The side panel's list: one record per pull request and GitHub login in chrome.storage.local, holding what this browser last
// saw unfinished. Not exported with a backup: visiting a pull request makes its record again.
interface PrrSeenRecord { schema: number; login: unknown; owner: string; repo: string; pr: string; title: string; pending: number; ids: string[]; kept: number; ai?: PrrSeenReview; hidden?: boolean; seen?: number }
interface PrrSeenReview { id: string; state: string; findings: number; unseen: boolean }
interface PrrSeenCard { owner: string; repo: string; pr: string; title: string; pending: number; improve: number; ready: number; notes: number; drafts: number; ai?: PrrSeenReview; seen: number }
interface PrrSeenReading { login?: unknown; owner?: unknown; repo?: unknown; pr?: unknown; title?: unknown; total?: number | null; drawn?: unknown; closed?: unknown; visit?: unknown }
declare var PRR_SEEN: {
  PREFIX: string; LOGIN: string; CAP: number;
  update(reading: PrrSeenReading): Promise<{ pending: number }>;
  list(all: Record<string, any>): PrrSeenCard[];
  waiting(all: Record<string, any>): number;
  stored(): Promise<number>;
  watch(changed: () => void): void;
  review(where: PrrWhere, run: { id: string; state: string; findings: number } | null, watched: boolean): Promise<void>;
  running(): Promise<PrrSeenCard[]>;
  remove(card: PrrSeenCard): Promise<void>;
  restore(card: PrrSeenCard): Promise<void>;
};
(function (root: typeof globalThis) {
  'use strict';
  const KEEP = root.PRR_KEEP;
  const PREFIX = 'prr.seen.';
  const LOGIN = 'prr.login';
  const CAP = 200, IDS = 500, TITLE = 300;
  const NAME = /^[A-Za-z0-9_\[\]-]{1,60}$/;

  // 'owner/repo#n' in lower case, the part the records share with what is kept on comments
  const whereOf = (where: PrrWhere) => KEEP.keyOf(where).slice(KEEP.PREFIX.length);
  const keyOf = (login: unknown, at: string) => PREFIX + String(login).toLowerCase() + ' ' + at;

  function keptIn(held: any) {
    const all: PrrKeptEntry[] = Object.values((held && held.comments) || {});
    const notes = all.filter((e) => e.note).length, drafts = all.filter((e) => e.draft).length;
    const times = all.map((e) => Date.parse(e.updated_at!) || 0);
    return { notes, drafts, total: notes + drafts, at: Math.max(0, ...times) };
  }

  // A reading of one page: { login, owner, repo, pr, title, total, drawn, closed, visit }. `total` is GitHub's own count of
  // your pending comments, or null when the page does not say; `drawn` holds the pending comments on the page, which may not be all.
  async function update(reading: PrrSeenReading) {
    const r: PrrSeenReading = reading || ({} as PrrSeenReading);
    if (!NAME.test(String(r.login))) throw new KEEP.Refused('bad-message', 'login is needed');
    const at = whereOf(r), key = keyOf(r.login, at), keptKey = KEEP.PREFIX + at;
    const drawn = Array.from(new Set((Array.isArray(r.drawn) ? r.drawn : []).filter((id) => typeof id === 'string' && id.length <= 120))).slice(0, IDS);
    const certain = Number.isInteger(r.total) && r.total! >= 0;
    let count = 0;
    await KEEP.locked(async () => {
      const got: Record<string, any> = await chrome.storage.local.get([key, keptKey, LOGIN]);
      if (got[LOGIN] !== r.login) await chrome.storage.local.set({ [LOGIN]: r.login });
      const prev: PrrSeenRecord | undefined = got[key], kept = keptIn(got[keptKey]).total;
      const before = prev ? prev.pending : 0;
      const pending = certain ? r.total! : Math.max(before, drawn.length);
      count = pending;
      let ids = ((prev && prev.ids) || []).filter((id) => !drawn.includes(id)).concat(drawn).slice(-IDS);
      // never more ids than comments, so that a deleted one drops out: what is drawn now stays, then the latest seen
      if (certain) ids = r.total ? ids.slice(-r.total) : [];
      if (certain && drawn.length >= r.total!) ids = r.total ? drawn : [];
      // a visit reads a finished AI review; one still running keeps the card
      const ai = prev && prev.ai && Object.assign({}, prev.ai, r.visit ? { unseen: false } : {});
      const running = !!ai && ai.state === 'running';
      if (!pending && !kept && !running && !(ai && ai.unseen)) {
        if (prev) await chrome.storage.local.remove(key);
        return;
      }
      // removed by hand: it comes back on the next visit, or when something is added
      const stays = !!(prev && prev.hidden) && !r.visit && pending <= before && kept <= (prev.kept || 0);
      const record: PrrSeenRecord = { schema: 1, login: r.login, owner: String(r.owner), repo: String(r.repo), pr: String(r.pr),
        title: (typeof r.title === 'string' && r.title.slice(0, TITLE)) || (prev && prev.title) || '', pending, ids, kept };
      if (ai) record.ai = ai;
      if (stays || (r.closed && !pending && !running)) record.hidden = true;
      const same = prev && JSON.stringify(Object.assign({}, prev, { seen: 0 })) === JSON.stringify(Object.assign({}, record, { seen: 0 }));
      if (same && !r.visit) return;
      record.seen = Date.now();
      await KEEP.put({ [key]: record });
      if (!prev) await prune(key);
    });
    return { pending: count };
  }

  // The connected AI's newest review of a pull request. `watched`: a page of the pull request asked, so the person can see it.
  // null: the AI no longer has one.
  function review(where: PrrWhere, run: { id: string; state: string; findings: number } | null, watched: boolean) {
    const at = whereOf(where);
    return KEEP.locked(async () => {
      const login = (await chrome.storage.local.get(LOGIN))[LOGIN];
      if (!login) return;
      const key = keyOf(login, at);
      const got: Record<string, any> = await chrome.storage.local.get([key, KEEP.PREFIX + at]);
      const prev: PrrSeenRecord | undefined = got[key];
      const running = !!run && run.state === 'running';
      if (!prev && !running) return;
      const before = prev && prev.ai;
      const ai = run && { id: run.id, state: run.state, findings: run.findings,
        unseen: !running && !watched && !!before && (before.state === 'running' || before.id !== run.id || before.unseen) };
      const record: PrrSeenRecord = Object.assign({ schema: 1, login, owner: String(where.owner), repo: String(where.repo), pr: String(where.pr),
        title: '', pending: 0, ids: [], kept: keptIn(got[KEEP.PREFIX + at]).total }, prev);
      if (ai) record.ai = ai; else delete record.ai;
      // a new run brings back a card that was removed by hand
      if (running && !(before && before.id === run!.id)) delete record.hidden;
      if (!record.pending && !record.kept && !running && !(ai && ai.unseen)) {
        await chrome.storage.local.remove(key);
        return;
      }
      if (prev && JSON.stringify(prev.ai) === JSON.stringify(record.ai) && prev.hidden === record.hidden) return;
      record.seen = Date.now();
      await KEEP.put({ [key]: record });
      if (!prev) await prune(key);
    });
  }
  const running = async () => list(await chrome.storage.local.get(null)).filter((card) => card.ai && card.ai.state === 'running');

  async function prune(newest: string) {
    const all: Record<string, any> = await chrome.storage.local.get(null);
    const keys = Object.keys(all).filter((k) => k.startsWith(PREFIX));
    if (keys.length <= CAP) return;
    const free = keys.filter((k) => k !== newest && !keptIn(all[KEEP.PREFIX + k.slice(k.indexOf(' ') + 1)]).total);
    free.sort((a, b) => all[a].seen - all[b].seen);
    await chrome.storage.local.remove(free.slice(0, keys.length - CAP));
  }

  // The cards of the login last seen, newest first. Notes and drafts made before there were records belong to no login.
  function list(all: Record<string, any>): PrrSeenCard[] {
    const login = String(all[LOGIN] || '').toLowerCase();
    const recorded = new Set<string>(), cards: PrrSeenCard[] = [];
    Object.entries(all).forEach(([key, r]: [string, PrrSeenRecord]) => {
      if (!key.startsWith(PREFIX)) return;
      const at = key.slice(key.indexOf(' ') + 1);
      recorded.add(at);
      if (r.hidden || String(r.login).toLowerCase() !== login) return;
      const held = all[KEEP.PREFIX + at], kept = keptIn(held);
      const marked = (status: string) => Math.min(r.pending, r.ids.filter((id) => held && held.comments[id] && held.comments[id].status === status).length);
      if (r.pending || kept.total || (r.ai && (r.ai.state === 'running' || r.ai.unseen))) {
        cards.push({ owner: r.owner, repo: r.repo, pr: r.pr, title: r.title, pending: r.pending, improve: marked('improve'), ready: marked('ready'),
          notes: kept.notes, drafts: kept.drafts, ai: r.ai, seen: r.seen! });
      }
    });
    Object.entries(all).forEach(([key, held]) => {
      const m = key.startsWith(KEEP.PREFIX) && /^([^/]+)\/([^#]+)#(\d+)$/.exec(key.slice(KEEP.PREFIX.length));
      if (!m || recorded.has(m[0])) return;
      const kept = keptIn(held);
      if (kept.total) cards.push({ owner: m[1], repo: m[2], pr: m[3], title: '', pending: 0, improve: 0, ready: 0, notes: kept.notes, drafts: kept.drafts, seen: kept.at });
    });
    return cards.sort((a, b) => b.seen - a.seen);
  }

  // how many pull requests have comments you have not submitted, among the cards the panel lists
  const waiting = (all: Record<string, unknown>) => list(all).filter((card) => card.pending > 0).length;

  // for the worker, which draws the count and leaves the storage to this file
  const stored = async () => waiting(await chrome.storage.local.get(null));
  function watch(changed: () => void) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && Object.keys(changes).some((k) => k.startsWith(PREFIX) || k === LOGIN)) changed();
    });
  }

  // Removed by hand. Notes and drafts stay: only the card goes, until the pull request is opened again.
  function remove(card: PrrSeenCard) {
    const at = whereOf(card);
    return KEEP.locked(async () => {
      const login = (await chrome.storage.local.get(LOGIN))[LOGIN] || '';
      const key = keyOf(login, at);
      const prev = (await chrome.storage.local.get(key))[key] as PrrSeenRecord | undefined;
      const record = Object.assign({ schema: 1, login, owner: card.owner, repo: card.repo, pr: card.pr, title: '', pending: 0, ids: [], kept: card.notes + card.drafts, seen: 0 }, prev, { hidden: true });
      await chrome.storage.local.set({ [key]: record });
    });
  }

  function restore(card: PrrSeenCard) {
    const at = whereOf(card);
    return KEEP.locked(async () => {
      const key = keyOf((await chrome.storage.local.get(LOGIN))[LOGIN] || '', at);
      const prev = (await chrome.storage.local.get(key))[key];
      if (!prev) return;
      const record = Object.assign({}, prev as PrrSeenRecord);
      delete record.hidden;
      await chrome.storage.local.set({ [key]: record });
    });
  }

  root.PRR_SEEN = { PREFIX, LOGIN, CAP, update, list, waiting, stored, watch, review, running, remove, restore };
})(self);
