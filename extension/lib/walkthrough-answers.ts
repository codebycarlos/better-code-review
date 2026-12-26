// Checks on a walkthrough answer against the pull request's own diff and commits
type PrrWtLine = [mark: string, n: number, text: string];
interface PrrWtFile { path: string; status: string; lines: PrrWtLine[] }
interface PrrWtCommit { sha: string; [key: string]: any }
interface PrrWtTicket { state: string; title: string; url: string; answer: string; points: { state?: string; text: string; note: string }[] }
interface PrrWtEntry { head: string; commits?: PrrWtCommit[]; files?: PrrWtFile[]; ticket?: PrrWtTicket | null; not_read?: any[]; answers?: string[] }
interface PrrWtBox { title: string; before: string; after: string; files: { path: string; status: string; lines: PrrWtLine[]; more: number }[]; commits: PrrWtCommit[] }
interface PrrWtPicture { nodes: { id: string; label: string; changed: boolean }[]; edges: { from: string; to: string; label: string }[] }
interface PrrWtView {
  head: string; summary: string;
  ticket: { state: string; title: string; url: string; answer: string; points: { state: string; status: string; text: string; change: number; note: string }[] } | null;
  outOfScope: { path: string; text: string }[]; boxes: PrrWtBox[]; picture: PrrWtPicture | null; notRead: any[]; unread: number[]; parts: number;
}
declare var PRR_WALKTHROUGH: { check(entry: PrrWtEntry): { ok: false; reason: string } | { ok: true; view: PrrWtView } };
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_WALKTHROUGH) return;
  // tag characters can carry a hidden message; the England, Scotland and Wales flags are the ones that use them
  const HIDDEN = /(\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f})|[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/gu;
  const BOXES_MAX = 20;
  const LINES_SHOWN = 30;
  const OTHER = 'Other changes';

  const list = (v: unknown): any[] => (Array.isArray(v) ? v : []);
  const object = (v: unknown): any => Object.assign({}, v);
  const clean = (v: unknown, max: number) => (typeof v === 'string' ? v.replace(HIDDEN, '$1').trim().slice(0, max) : '');
  const squash = (s: unknown) => String(s).replace(/\s+/g, ' ').trim();

  // The lines of one file to show: the asked range, else its first hunk
  function excerpt(file: PrrWtFile, from?: any, to?: any) {
    const rows = file.lines;
    const asked = [Number.isInteger(from), Number.isInteger(to)].every(Boolean);
    const newSide = (r: PrrWtLine) => [r[0] !== '@', r[0] !== '-', r[1] >= from, r[1] <= to].every(Boolean);
    let picked = asked ? rows.filter(newSide) : [];
    if (picked.length) {
      const first = rows.indexOf(picked[0]), last = rows.indexOf(picked[picked.length - 1]);
      // a hunk boundary stays as its own row, so two places in the file do not read as one
      picked = rows.slice(first, last + 1);
    } else {
      const start = rows.findIndex((r) => r[0] === '@') + 1;
      const rest = rows.slice(start);
      const next = rest.findIndex((r) => r[0] === '@');
      picked = next < 0 ? rest : rest.slice(0, next);
    }
    const lines = picked.slice(0, LINES_SHOWN);
    // every changed line of the file that is not on show, wherever it is
    return { lines, more: rows.filter((r) => (r[0] === '+' || r[0] === '-') && !lines.includes(r)).length };
  }

  // Before and after are shown only as a pair whose quotes are lines of the box's own files
  function pair(change: any, lines: PrrWtLine[]) {
    const code = lines.filter((r) => r[0] !== '@');
    const removedOnly = !code.some((r) => r[0] === '+');
    const found = (side: unknown, marks: string) => {
      const quote = squash(clean(object(side).quote, 400));
      if (quote.length < 3) return false;
      return code.filter((r) => marks.includes(r[0])).some((r) => squash(r[2]).includes(quote));
    };
    const before = clean(object(change.before).text, 600), after = clean(object(change.after).text, 600);
    const complete = [before, after, found(change.before, '- '), found(change.after, removedOnly ? '- ' : '+ ')].every(Boolean);
    return complete ? { before, after } : { before: '', after: '' };
  }

  function commitsOf(asked: unknown, commits: PrrWtCommit[]) {
    const out: PrrWtCommit[] = [];
    list(asked).forEach((given) => {
      const prefix = clean(given, 40).toLowerCase();
      if (prefix.length < 7) return;
      const hits = commits.filter((c) => c.sha.startsWith(prefix));
      const fresh = [hits.length === 1, !out.includes(hits[0])].every(Boolean);
      if (fresh) out.push(hits[0]);
    });
    return out;
  }

  // The boxes of one part. `taken` keeps each file in the first box that names it. Returns the answer's numbers against ours.
  function boxesOf(answer: any, facts: { files: PrrWtFile[]; commits: PrrWtCommit[] }, taken: Set<string>, boxes: PrrWtBox[]) {
    const numbers = new Map<unknown, number>();
    list(answer.changes).forEach((given, i) => {
      const change = object(given);
      const title = clean(change.title, 120);
      if (!title) return;
      if (boxes.length >= BOXES_MAX) return;
      const files: PrrWtBox['files'] = [], every: PrrWtLine[] = [];
      list(change.files).forEach((asked) => {
        const named = object(asked);
        const file = facts.files.find((f) => f.path === named.path);
        if (!file) return;
        if (taken.has(file.path)) return;
        taken.add(file.path);
        every.push(...file.lines);
        files.push(Object.assign({ path: file.path, status: file.status }, excerpt(file, named.from, named.to)));
      });
      if (!files.length) return;
      const said = pair(change, every);
      boxes.push({ title, before: said.before, after: said.after, files, commits: commitsOf(change.commits, facts.commits) });
      numbers.set(i + 1, boxes.length);
    });
    return numbers;
  }

  // Null when any check fails: such a picture is left out without a word
  function picture(given: unknown, files: PrrWtFile[]): PrrWtPicture | null {
    const nodes = list(object(given).nodes).map(object), edges = list(object(given).edges).map(object);
    const sized = [nodes.length >= 3, nodes.length <= 8, edges.length >= 2, edges.length <= 10].every(Boolean);
    if (!sized) return null;
    const made: PrrWtPicture['nodes'] = [], ids = new Set<string>(), changedFiles = new Set<unknown>();
    let pointing = 0;
    for (const n of nodes) {
      const id = clean(n.id, 30), text = clean(n.label, 41);
      const complete = [id, text, text.length <= 40, !ids.has(id)].every(Boolean);
      if (!complete) return null;
      ids.add(id);
      const file = files.find((f) => f.path === n.path);
      const unknown = [Boolean(n.path), !file].every(Boolean);
      if (unknown) return null;
      const lines = file ? file.lines : [];
      const added = lines.filter((r) => r[0] === '+').some((r) => r[1] === n.line);
      const changed = n.changed === true;
      const unproven = [changed, !added].every(Boolean);
      if (unproven) return null;
      if (changed) { pointing += 1; changedFiles.add(n.path); }
      made.push({ id, label: text, changed });
    }
    const arrows: PrrWtPicture['edges'] = [], into = new Map<string, number>(), out = new Map<string, number>(), joined = new Set([made[0].id]);
    for (const e of edges) {
      const text = clean(e.label, 41);
      const known = [ids.has(e.from), ids.has(e.to), e.from !== e.to, text.length <= 40].every(Boolean);
      if (!known) return null;
      into.set(e.to, into.has(e.to) ? into.get(e.to)! + 1 : 1);
      out.set(e.from, out.has(e.from) ? out.get(e.from)! + 1 : 1);
      arrows.push({ from: e.from, to: e.to, label: text });
    }
    made.forEach(() => {
      arrows.forEach((a) => {
        if (joined.has(a.from)) joined.add(a.to);
        if (joined.has(a.to)) joined.add(a.from);
      });
    });
    const branches = [...into.values(), ...out.values()].some((n) => n >= 2);
    const passes = [pointing >= 3, changedFiles.size >= 2, branches, joined.size === made.length].every(Boolean);
    return passes ? { nodes: made, edges: arrows } : null;
  }

  const WORDS = new Map([['met', 'Met'], ['partly', 'Partly'], ['missing', 'Missing'], ['unsure', 'Unsure']]);

  function ticketOf(ticket: PrrWtTicket | null | undefined, answers: any[], maps: Map<unknown, number>[]) {
    if (!ticket) return null;
    const given = answers.map((a) => list(a.points).map(object));
    const points = ticket.points.map((p, i) => {
      let change = 0, note = '';
      given.forEach((rows, part) => {
        if (change) return;
        const row = rows.find((r) => r.point === i + 1);
        if (!row) return;
        if (!maps[part].has(row.change)) return;
        change = maps[part].get(row.change)!;
        note = clean(row.note, 160);
      });
      const state = WORDS.has(p.state!) ? p.state! : 'unsure';
      return { state, status: WORDS.get(state)!, text: p.text, change, note: note ? note : p.note };
    });
    return { state: ticket.state, title: ticket.title, url: ticket.url, answer: ticket.answer, points };
  }

  // entry: {head, commits, files, ticket, not_read, answers} from walkthrough_get
  function check(entry: PrrWtEntry): { ok: false; reason: string } | { ok: true; view: PrrWtView } {
    const facts = { files: list(entry.files), commits: list(entry.commits) };
    const read = list(entry.answers).map((raw) => root.PRR_JSON.read(raw));
    const unread = read.map((a, i) => (a ? 0 : i + 1)).filter(Boolean);
    const answers = read.map(object);
    const taken = new Set<string>(), boxes: PrrWtBox[] = [];
    const maps = answers.map((a) => boxesOf(a, facts, taken, boxes));
    if (!boxes.length) return { ok: false, reason: 'The AI answer could not be read.' };
    const missed = facts.files.filter((f) => !taken.has(f.path));
    if (missed.length) {
      const files = missed.map((f) => Object.assign({ path: f.path, status: f.status }, excerpt(f)));
      boxes.push({ title: OTHER, before: '', after: '', files, commits: [] });
    }
    const out: { path: string; text: string }[] = [];
    answers.flatMap((a) => list(a.out_of_scope).map(object)).forEach((row) => {
      const text = clean(row.text, 300);
      const known = facts.files.some((f) => f.path === row.path);
      const fresh = !out.some((o) => o.path === row.path);
      const keep = [text, known, fresh].every(Boolean);
      if (keep) out.push({ path: row.path, text });
    });
    const drawn = answers.map((a) => picture(a.picture, facts.files)).find(Boolean);
    return {
      ok: true as const,
      view: {
        head: entry.head,
        summary: answers.map((a) => clean(a.summary, 900).replace(/\s*\n\s*/g, ' ')).filter(Boolean).join('\n\n'),
        ticket: ticketOf(entry.ticket, answers, maps),
        outOfScope: out, boxes, picture: drawn ? drawn : null, notRead: list(entry.not_read), unread, parts: answers.length
      }
    };
  }

  root.PRR_WALKTHROUGH = { check };
})(typeof self === 'undefined' ? globalThis : self);
