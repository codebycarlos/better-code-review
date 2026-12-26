interface PrrNotOk { ok: false; reason: string }
interface PrrProof { sha: string; path?: string; start?: number; end?: number; url: string }
interface PrrReplyOk { ok: true; view: string; state: string; reply: string; proof: PrrProof[]; note: string; why: string }
type PrrReplyResult = PrrNotOk | PrrReplyOk;
declare var PRR_REPLIES: {
  reply(raw: unknown, facts: PrrFacts, options?: { repo?: string }): PrrReplyResult;
  replies(raw: unknown, factsById: Record<string, PrrFacts>, options?: { repo?: string }): { ok: boolean; replies: Record<string, PrrReplyResult> };
  addressed(raw: unknown, facts: PrrFacts, options?: { head?: string }): PrrNotOk | { ok: true; answer: string; why: string; quote: string; sha: string };
};
(function (root: typeof globalThis) {
  'use strict';
  if (root.PRR_REPLIES) return;
  // tag characters can carry a hidden message; the England, Scotland and Wales flags are the ones that use them
  const FLAGS = /\u{1f3f4}\u{e0067}\u{e0062}(?:\u{e0065}\u{e006e}\u{e0067}|\u{e0073}\u{e0063}\u{e0074}|\u{e0077}\u{e006c}\u{e0073})\u{e007f}/gu;
  const INVISIBLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u200b-\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\ufeff\u{e0000}-\u{e007f}]/u;
  // a backtick after an odd number of backslashes is plain text
  const CODE = /(?<!(?<!\\)\\(?:\\\\)*)(```[\s\S]*?```|~~~[\s\S]*?~~~|``[^\n]*?``|`[^`\n]+`)/;
  const DID = '(?:addressed|fixed|changed|updated|removed|added|renamed|moved|replaced|resolved|done)';
  // a claim in the person's own name, or one that names a commit: never drafted without proof
  const CLAIM = new RegExp([
    "\\b(?:i|we)(?:['\u2019](?:ve|m|d))?(?: have| had| was| am)?(?: now| already| just| also)?(?: been)? " + DID + '\\b',
    "\\b(?:i|we)(?:['\u2019]ll| will| am going to| are going to|['\u2019]m going to|['\u2019]re going to)(?: now| also)? (?:fix|change|update|address|add|remove|rename|move|do)\\b",
    '\\b(?:addressed|fixed|resolved) (?:this |that |it )?in (?:commit\\b|[0-9a-f]{7,40}\\b)',
    '^' + DID + '(?=[.!,:]|$| (?:it|this|that|in)\\b)'
  ].join('|'), 'im');
  // words that only sound like a change: the draft stays, with a note
  const MAYBE = new RegExp([
    "\\b(?:it|this|that)(?:['\u2019]s)?(?: has| is| was)?(?: now| already| just| also)?(?: been)? " + DID + '\\b',
    '\\b' + DID + ' (?:this |that |it )?(?:in|with|by)\\b',
    "\\b(?:will|going to) (?:fix|change|update|address|add|remove|rename|move|do)\\b",
    '^' + DID + '\\b',
    '\\b(?:now|already) (?:addressed|fixed|handled|changed|updated|removed|added|renamed|resolved)\\b'
  ].join('|'), 'im');
  const SHAS = /\b(?=[0-9a-f]*\d)(?=[0-9a-f]*[a-f])[0-9a-f]{7,40}\b/gi;
  const VIEWS = ['agrees', 'disagrees', 'unsure'];
  const STATES = ['changed', 'answered', 'needs_you'];
  const ANSWERS = ['addressed', 'partly', 'not_addressed', 'unsure'];
  const REPLY_MAX = 2000;
  const FORM = 'The AI did not answer in the expected form. Try again.';
  const NOTHING = 'The AI found nothing it could say from what it was given. Write the reply yourself.';
  const no = (reason: string): PrrNotOk => ({ ok: false, reason });
  const isObject = (value: unknown) => Object.prototype.toString.call(value) === '[object Object]';
  const text = (value: unknown) => (typeof value === 'string' ? value.replace(/\r\n/g, '\n').trim() : '');
  const oneOf = <O>(value: any, list: string[], other: O): string | O => (list.includes(value) ? value : other);

  function json(raw: unknown) {
    const value = root.PRR_JSON.read(raw);
    return isObject(value) ? value as Record<string, any> : null;
  }

  const prose = (value: string) => value.split(CODE).filter((_, i) => i % 2 === 0).join(' ');
  function links(value: string) {
    const found: string[] = prose(value).match(/(?:https?:\/\/|www\.)[^\s<>()\]]+|\]\([^)\n]*\)|^\s*\[[^\]\n]+\]:\s*\S+|<\/?[a-z][^>\n]*>/gim) || [];
    return found.map((s) => s.trim().replace(/[.,;:!?]+$/, ''));
  }
  const mentions = (value: string) => (prose(value).match(/(?<![\w.])@[a-z0-9][a-z0-9-]*(?:\/[a-z0-9_-]+)?/gi) || []).map((s) => s.toLowerCase());

  function supplied(facts: PrrFacts) {
    const out = [facts.code, facts.diff_hunk, facts.notes];
    (facts.thread || []).forEach((c) => out.push(c.body));
    (facts.commits || []).forEach((c) => out.push(c.sha, c.message, c.diff));
    return out.map((s) => String(s || '')).join('\n');
  }

  function unfit(value: string, facts: PrrFacts) {
    const known = supplied(facts);
    const lower = known.toLowerCase();
    const hidden = [INVISIBLE.test(value.replace(FLAGS, '')), value.includes('<!--')].includes(true);
    if (value.length > REPLY_MAX) return 'The AI returned a far longer reply than asked for.';
    if (hidden) return 'The reply held hidden text.';
    if (links(value).some((l) => !known.includes(l))) return 'The reply added a link that the thread does not have.';
    if (mentions(value).some((m) => !mentions(known).includes(m))) return 'The reply added a mention that the thread does not have.';
    const shas: string[] = value.match(SHAS) || [];
    if (shas.some((s) => !lower.includes(s.toLowerCase()))) return 'The reply named a commit that is not on this pull request.';
    return '';
  }

  function commitOf(sha: unknown, facts: PrrFacts) {
    const wanted = text(sha).toLowerCase();
    if (!/^[0-9a-f]{7,40}$/.test(wanted)) return null;
    const found = (facts.commits || []).filter((c) => c.sha.startsWith(wanted));
    return found.length === 1 ? found[0] : null;
  }

  function changesTheLine(commit: PrrCommit, facts: PrrFacts) {
    if (commit.merge) return false;
    if (commit.touches === 'line') return true;
    return facts.file_comment ? commit.touches === 'file' : false;
  }

  function linkTo(repo: string | undefined, commit: PrrCommit) {
    if (!repo) return '';
    const path = String(commit.path).split('/').map(encodeURIComponent).join('/');
    let lines = '';
    if (commit.start) lines = '#L' + commit.start + (commit.end! > commit.start ? '-L' + commit.end : '');
    return 'https://github.com/' + repo + '/blob/' + commit.sha + '/' + path + lines;
  }

  function proofs(list: unknown, facts: PrrFacts, repo?: string): PrrProof[] {
    const out = new Map<string, PrrProof>();
    (Array.isArray(list) ? list : []).filter(isObject).forEach((item: any) => {
      const commit = commitOf(item.sha, facts);
      if (!commit) return;
      if (!changesTheLine(commit, facts)) return;
      if (![commit.path, facts.path].includes(item.path)) return;
      out.set(commit.sha, { sha: commit.sha, path: commit.path, start: commit.start, end: commit.end, url: linkTo(repo, commit) });
    });
    return Array.from(out.values());
  }

  function one(value: any, facts: PrrFacts, repo?: string): PrrReplyResult {
    if (!isObject(facts)) return no('The facts for this comment are missing. Try again.');
    if (facts.missing) return no(String(facts.missing));
    if (!isObject(value)) return no(FORM);
    if (typeof value.reply !== 'string') return no(FORM);
    // '' is an AI that gives no opinion on the comment, so none is shown
    const view = value.view === '' ? '' : oneOf(value.view, VIEWS, 'unsure');
    let state = oneOf(value.state, STATES, 'needs_you');
    let reply = text(value.reply);
    const proof = proofs(value.proof, facts, repo);
    const note = INVISIBLE.test(text(value.note).replace(FLAGS, '')) ? '' : text(value.note).slice(0, 300);
    const out = (more: Partial<PrrReplyOk>): PrrReplyOk => Object.assign({ ok: true as const, view, state, reply, proof, note, why: '' }, more);
    const empty = (why: string) => out({ reply: '', state: 'needs_you', why });

    const wrong = unfit(reply, facts);
    if (wrong) return empty(wrong + ' Write the reply yourself.');
    let doubt = '';
    if (!proof.length) {
      const said = prose(reply);
      if (MAYBE.test(said)) doubt = 'Check this: no commit changes this line.';
      const claimed = state === 'changed' ? true : CLAIM.test(said);
      // with notes, the claim may be the person's own, so the draft stays for them to check
      if (claimed && facts.notes) { doubt = 'Check this: no commit changes this line.'; state = 'answered'; }
      else if (claimed) return empty('The AI said the code changed, but no commit on this pull request changes that line. Write the reply yourself.');
    }
    if (state === 'changed') reply = ['It was addressed in ' + proof[0].sha.slice(0, 7) + '.', reply].filter(Boolean).join(' ');
    const nothing = note || NOTHING;
    if (!reply) return empty(nothing);
    return out({ why: doubt });
  }

  function reply(raw: unknown, facts: PrrFacts, { repo }: { repo?: string } = {}) {
    const value = json(raw);
    return value ? one(value, facts, repo) : no(FORM);
  }

  function replies(raw: unknown, factsById: Record<string, PrrFacts>, { repo }: { repo?: string } = {}) {
    const value = json(raw);
    const inner = value ? value.replies : null;
    const given = isObject(inner) ? inner : null;
    const out: Record<string, PrrReplyResult> = {};
    const each = (id: string) => {
      if (!given) return no(FORM);
      if (!Object.prototype.hasOwnProperty.call(given, id)) return no('The AI gave no reply for this comment. Draft it alone.');
      return one(given[id], factsById[id], repo);
    };
    Object.keys(factsById).forEach((id) => { out[id] = each(id); });
    return { ok: Boolean(given), replies: out };
  }

  const bare = (line: string) => line.replace(/^[+-]/, '').replace(/\s+/g, ' ').trim();
  const isChange = (line: string) => /^[+-](?![+-]{2} )/.test(line);

  function quoted(quote: unknown, facts: PrrFacts) {
    const changed = new Set<string>();
    (facts.commits || []).filter((c) => !c.merge).forEach((c) => String(c.diff || '').split('\n').filter(isChange).forEach((l) => changed.add(bare(l))));
    const lines = text(quote).split('\n').filter((l) => !/^\s*(?:```|@@)/.test(l)).map(bare).filter(Boolean);
    if (!lines.some((l) => l.length >= 4)) return false;
    return lines.every((l) => changed.has(l));
  }

  function addressed(raw: unknown, facts: PrrFacts, { head }: { head?: string } = {}): PrrNotOk | { ok: true; answer: string; why: string; quote: string; sha: string } {
    const value = json(raw);
    if (!value) return no(FORM);
    if (!ANSWERS.includes(value.answer)) return no(FORM);
    let answer = value.answer;
    let why = text(value.why).slice(0, 300);
    if (unfit(why, facts)) why = '';
    const proven = quoted(value.quote, facts);
    const claims = ['addressed', 'partly'].includes(answer);
    const unproven = claims ? !proven : false;
    if (unproven) {
      answer = 'unsure';
      why = 'The AI could not quote changed lines that show it.';
    }
    return { ok: true, answer, why, quote: proven ? text(value.quote) : '', sha: head || '' };
  }

  root.PRR_REPLIES = { reply, replies, addressed };
})(typeof self === 'undefined' ? globalThis : self);
