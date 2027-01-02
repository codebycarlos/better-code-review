// Service worker: content scripts reach the helper and the connected agent only through here.
interface PrrPendingIds { comments: any[]; others: any[]; unavailable: string }
interface PrrEarlier { review_id: string; review: any; findings: any[] }
'use strict';
declare function importScripts(...urls: string[]): void;
importScripts('lib/protocol.js', 'lib/switch.js', 'lib/settings.js', 'lib/keep.js', 'lib/sync.js', 'lib/seen.js', 'lib/ai-answers.js', 'lib/prompts.js', 'lib/inbox.js',
  'lib/provider-schema.js', 'lib/provider-rules.js', 'lib/provider.js', 'lib/reviews.js');
const C = self.PRR_CONTRACT;
const SWITCH = self.PRR_SWITCH;
const SETTINGS = self.PRR_SETTINGS;
const KEEP = self.PRR_KEEP;
const MAX_PAGES = 200;
const KEEP_MS = 20000;
const bad = (state: string, detail?: unknown) => ({ v: C.version, ok: false, state, detail: String(detail || '').slice(0, 200) });
const recent = new Map<string, { at: number; reply: any }>();                      // owner/repo#pr@review -> {at, reply}: one gh read per 20 seconds, however often the page redraws
const earlier = new Map<string, { at: number; review: PrrEarlier | null }>();          // owner/repo#pr@key or owner/repo#pr#id -> {at, review}: an earlier review is read once and kept 5 minutes
const EARLIER_KEEP_MS = 300000;
const EARLIER_KEPT = 30;            // most earlier reviews kept at once
const NAMED_MAX = 8;                // most reviews loaded because a marker names them

// Asks the helper one thing. Every failure becomes {ok:false, state, detail}.
function callHost(op: string, fields: object | undefined, caller?: string) {
  return new Promise<any>((resolve) => {
    const fail = (state: string, detail?: unknown, helper?: unknown) => resolve({ v: C.version, ok: false, state, detail: String(detail || '').slice(0, 200), ...(helper === undefined ? {} : { helper }) });
    if (!C.allowed()) return fail('host-missing', 'The helper is not allowed yet.');
    try {
      C.ask(Object.assign({}, fields, { op }, { caller: caller || 'extension' }), (reply: any) => {
        const err = chrome.runtime.lastError;
        if (err) return fail(/not found|forbidden/i.test(err.message!) ? 'host-missing' : 'host-error', err.message);
        if (!reply || typeof reply !== 'object') return fail('host-error', 'The helper sent no reply.');
        if (!C.speaks(reply.v)) return fail('protocol', 'The helper speaks contract ' + reply.v + ', this extension speaks ' + C.version + '.', reply.v);
        // a helper that does not know a request is an older one
        if (reply.state === 'bad-op') return fail('protocol', 'The helper does not know ' + op + '.', reply.v);
        resolve(reply);
      });
    } catch (e) { fail('host-error', e); }
  });
}

// The helper, as lib/reviews.js asks it for one of its operations about this pull request.
const hostFor = (fields: object, caller?: string) => (name: string, more?: object) => callHost(name, Object.assign({}, fields, more), caller);

// The helper names the review to show (`pick`).
function pickedReview(list: any) {
  return list.reviews.find((r: any) => r && r.id === list.pick) || null;
}

// The helper's answer about your pending comments, for the cards and for the agent review row: one gh read per 20 seconds, and one
// for both when they ask at once. `fresh` skips the kept answer: the side panel and the row show what GitHub holds now.
function pendingReply(fields: any, fresh: boolean | undefined, caller: string): Promise<any> {
  const key = fields.owner + '/' + fields.repo + '#' + fields.pr + '@' + fields.review_id;
  const hit = recent.get(key);
  if (!fresh && hit && Date.now() - hit.at < KEEP_MS) return Promise.resolve(hit.reply);
  return shared(JSON.stringify(['pending', key, !!fresh, caller]), async () => {
    const reply = await callHost(C.op.PENDING_COMMENTS, fields, caller);
    if (reply.ok && !reply.unavailable) recent.set(key, { at: Date.now(), reply });
    return reply;
  });
}

// GitHub's ids for the findings' pending comments. Never fatal: without them the page is matched by marker, file, line and text.
// `unavailable` says why the ids could not be read. `others` are the pending comments whose marker names another review of the
// pull request, each with that review's key.
async function pendingIds(msg: any, reviewId: string, caller: string, fresh?: boolean): Promise<PrrPendingIds> {
  const reply = await pendingReply({ owner: msg.owner, repo: msg.repo, pr: msg.pr, review_id: reviewId, ...(fresh ? { fresh: true } : {}) }, fresh, caller);
  const comments = reply.ok && Array.isArray(reply.comments) ? reply.comments : [];
  const others = reply.ok && Array.isArray(reply.others) ? reply.others.filter((c: any) => c && typeof c.review === 'string') : [];
  const unavailable = reply.ok ? String(reply.unavailable || '') : String(reply.detail || reply.state || 'GitHub could not be read.');
  return { comments, others, unavailable: unavailable.slice(0, 200) };
}

function withIds(findings: any[], comments: any[]) {
  const by = new Map<string, any>(comments.map((c) => [String(c.finding), c]));
  return findings.map((f) => {
    const c = by.get(String(f.id));
    return c ? Object.assign({}, f, { comment_id: c.comment_id, comment_node_id: c.comment_node_id }) : f;
  });
}

// Every page of one review, named by its id or by the key a marker holds: {ok: true, first, findings}, or the failed reply.
async function readReview(fields: object, caller: string, once: PrrReviewsOnce): Promise<any> {
  const findings: any[] = [];
  let first: any = null, offset = 0;
  for (let pages = 0; pages < MAX_PAGES; pages++) {
    const asked = Object.assign({}, fields, { offset });
    const page = await self.PRR_REVIEWS.get(asked, hostFor(asked, caller), once);
    if (!page.ok) return page;
    if (!Array.isArray(page.findings) || (!first && (!page.review || typeof page.review !== 'object'))) return bad('review-unreadable', 'The helper sent a page with no findings.');
    first = first || page;
    findings.push(...page.findings);
    if (page.next == null) return { ok: true, first, findings };
    if (!Number.isInteger(page.next) || page.next <= offset) return bad('review-unreadable', 'The helper sent a page that does not move on.');   // never loop on a reply that repeats
    offset = page.next;
  }
  // A review read only in part is never shown as the whole review.
  return bad('review-unreadable', 'The review is too long to read in full.');
}

// An earlier review of the same pull request, read once and kept: {review_id, review, findings}, or null when it cannot be read.
// `name` is the cache key and `fields` name the review to the helper. A miss is kept 20 seconds, so a key no review holds is not asked for on every pass.
async function earlierReview(name: string, fields: object, caller: string, once: PrrReviewsOnce) {
  const hit = earlier.get(name);
  if (hit && Date.now() - hit.at < (hit.review ? EARLIER_KEEP_MS : KEEP_MS)) return hit.review;
  const got = await readReview(fields, caller, once);
  const review: PrrEarlier | null = got.ok ? { review_id: got.first.review.id, review: got.first.review, findings: got.findings } : null;
  if (earlier.size >= EARLIER_KEPT) earlier.delete(earlier.keys().next().value!);
  earlier.set(name, { at: Date.now(), review });
  return review;
}

// The other reviews the page's pending comments came from: the ones their markers name, as gh read them (`ids.others`) or as the
// page read them (`msg.keys`). No other review is loaded.
async function earlierReviews(msg: any, list: any, picked: any, shown: any, ids: PrrPendingIds, caller: string, once: PrrReviewsOnce) {
  const pr = msg.owner + '/' + msg.repo + '#' + msg.pr;
  const where = { owner: msg.owner, repo: msg.repo, pr: msg.pr };
  const fromPage = Array.isArray(msg.keys) ? msg.keys.filter((k: unknown) => typeof k === 'string' && k && k.length <= 200) : [];
  const keys = Array.from(new Set(ids.others.map((c) => c.review).concat(fromPage))).filter((k) => k !== shown.key).slice(0, NAMED_MAX);
  const out: PrrEarlier[] = [], have = new Set([picked.id]);
  const add = (one: PrrEarlier | null, comments: any[]) => {
    if (!one || have.has(one.review_id)) return;
    have.add(one.review_id);
    // A review saved as a folder holds no date of its own: the list of reviews has the one the helper read from the folder.
    const row = list.reviews.find((r: any) => r && r.id === one.review_id);
    const dated = one.review.created_at || !row ? one.review : Object.assign({}, one.review, { created_at: String(row.created_at || '') });
    out.push({ review_id: one.review_id, review: dated, findings: withIds(one.findings, comments) });
  };
  for (const key of keys) add(await shared(JSON.stringify([pr, key, caller]), () => earlierReview(pr + '@' + key, Object.assign({ review_key: key }, where), caller, once)), ids.others.filter((c) => c.review === key));
  return out;
}

// Two parts of a page ask for the same review at the same moment: the work is done once for both.
const underway = new Map<string, Promise<any>>();
function shared<T>(name: string, run: () => Promise<T>): Promise<T> {
  const going = underway.get(name);
  if (going) return going;
  const made = run().finally(() => { underway.delete(name); });
  underway.set(name, made);
  return made;
}

// The review to show and its comments' ids, or `failed`: the reply that says why there is none.
async function shownReview(msg: any, caller: string, fresh?: boolean): Promise<any> {
  const where = { owner: msg.owner, repo: msg.repo, pr: msg.pr };
  const asked = Object.assign({ head: String(msg.head || '') }, where);
  const once: PrrReviewsOnce = {};
  const list = await self.PRR_REVIEWS.list(asked, hostFor(asked, caller), once);
  if (!list.ok) return { failed: list };
  if (!Array.isArray(list.reviews)) return { failed: bad('host-error', 'The helper sent a list of reviews that is not a list.') };
  if (!list.reviews.length) return { failed: { v: C.version, ok: false, state: 'no-review', detail: msg.owner + '/' + msg.repo + '#' + msg.pr } };
  const picked = pickedReview(list);
  if (!picked) return { failed: bad('host-error', 'The helper named no review to show.') };
  const [got, ids] = await Promise.all([readReview(Object.assign({ review_id: picked.id }, where), caller, once), pendingIds(msg, picked.id, caller, fresh)]);
  return got.ok ? { list, picked, got, ids, once } : { failed: got };
}

async function loadReview(msg: any, caller: string, fresh?: boolean): Promise<any> {
  const name = JSON.stringify([msg.owner, msg.repo, msg.pr, String(msg.head || ''), caller, !!fresh]);
  const { failed, list, picked, got, ids, once } = await shared(name, () => shownReview(msg, caller, fresh));
  if (failed) return failed;
  const first = got.first;
  const older = await earlierReviews(msg, list, picked, first.review, ids, caller, once);
  return { v: C.version, ok: true, review_id: picked.id, review: first.review, verdict: first.verdict, coverage: Array.isArray(first.coverage) ? first.coverage : undefined,
           findings: withIds(got.findings, ids.comments), left_out: Number.isInteger(first.left_out) ? first.left_out : 0,
           stale: !!msg.head && picked.head_sha !== msg.head, pending_unavailable: ids.unavailable, older: older.length ? older : undefined };
}

// Who sent a message: a page of this extension (the side panel) or a content script on a GitHub tab.
function callerOf(sender: chrome.runtime.MessageSender) {
  return sender.url && sender.url.indexOf('chrome-extension://' + chrome.runtime.id + '/') === 0 ? 'extension' : 'github';
}

// The agent review row and the page's own surfaces may ask for these, through `row.op`.
// Some only read: facts from gh and git, or from the saved review.
const ROW_OPS = [C.op.START_REVIEW, C.op.CANCEL_REVIEW, C.op.REVIEW_STATUS, C.op.GITHUB_INFO, C.op.GET_REVIEW,
  C.op.PR_CHECKS, C.op.PR_COMMENTS, C.op.PR_FILES, C.op.COMMENT_SAVE, C.op.PENDING_COMMENTS, C.op.COMMENT_UPDATE,
  C.op.PR_SEEN, C.op.REPLY_PENDING, C.op.REVERT, C.op.REPLY_FACTS, C.op.CHANGES_CHECK,
  C.op.FIND_CHECKOUTS, C.op.SYNC_PULL];

// What you keep is answered here, from this browser's storage, with or without the helper.
const KEPT: Record<string, (fields: any) => unknown> = { [C.op.COMMENT_SAVE]: (fields) => KEEP.save(fields),
  [C.op.PR_SEEN]: (fields) => self.PRR_SEEN.update(fields) };
async function kept(op: string, fields: any) {
  try {
    return Object.assign({ v: C.version, ok: true }, await KEPT[op](fields) as object);
  } catch (e) { return bad((e as { state?: string }).state || 'storage', (e as Error).message); }
}

// The page asks for this with `sync.pull`: your changes are pushed, then the agent's are pulled into this browser. One run at a
// time for each pull request, so two tabs do not write over each other.
const syncing = new Map<string, Promise<object>>();
let sharedFields: unknown[] | null = null;   // the fields the helper shares, asked for until it names them
async function helperTakes(name: string) {
  if (!sharedFields || !sharedFields.includes(name)) sharedFields = (await callHost(C.op.HELLO, {})).shared as unknown[] || null;
  return !!sharedFields && sharedFields.includes(name);
}
async function sync(fields: any, caller: string) {
  try {
    const key = KEEP.keyOf(fields);
    let run = syncing.get(key);
    if (!run) {
      run = self.PRR_SYNC.run(fields, (op, more) => callHost(op, more, caller), helperTakes).finally(() => syncing.delete(key));
      syncing.set(key, run);
    }
    return Object.assign({ v: C.version, ok: true }, await run);
  } catch (e) { return bad((e as { state?: string }).state || 'storage', (e as Error).message); }
}

// GitHub's side comes from the helper and what you noted from storage, so it shows even when GitHub cannot be read. A change
// this extension made on GitHub is then noted here too.
async function withKept(op: string, fields: any, reply: any) {
  try {
    if (op === C.op.PR_COMMENTS) return Object.assign({}, reply, { data: await KEEP.shown(fields) });
    if (op === C.op.COMMENT_UPDATE && reply.ok && reply.updated) await KEEP.save(Object.assign({}, fields, { suggestion: null, note: undefined, ai: undefined }));
  } catch (e) { /* GitHub has the change; what is kept here stays as it was */ }
  return reply;
}

// The last read of each pull request, so a revisit draws at once. storage.session is memory only, closed to pages, and emptied
// when the extension reloads or the browser shuts.
const LASTS = 10;
const lastKey = (fields: any) => 'prr.last.' + (fields.owner + '/' + fields.repo).toLowerCase() + '#' + fields.pr;
async function lastRead(fields: any) {
  let last = null, data = {};
  try { last = (await chrome.storage.session.get(lastKey(fields)))[lastKey(fields)] || null; } catch (e) { /* none kept */ }
  try { data = await KEEP.shown(fields); } catch (e) { /* none noted */ }
  return { v: C.version, ok: true, last, data };
}
async function keepRead(fields: any, reply: any) {
  if (!reply.ok || reply.unavailable) return;
  // only the latest few are kept: session storage is small, and agent answers need room in it
  try {
    const key = lastKey(fields), order = 'prr.lasts';
    const held: string[] = (await chrome.storage.session.get(order))[order] as string[] || [];
    const keep = held.filter((k) => k !== key).concat(key);
    const old = keep.splice(0, keep.length - LASTS);
    if (old.length) await chrome.storage.session.remove(old);
    await chrome.storage.session.set({ [key]: reply, [order]: keep });
  } catch (e) { /* too big: the next visit reads it again */ }
}

// A page may only ask about the pull request its own tab shows.
function otherPage(fields: any, sender: chrome.runtime.MessageSender) {
  const url = sender.tab && sender.tab.url;
  if (!url || !fields || fields.pr === undefined) return false;
  const at = /^https:\/\/github\.com\/([^/?#]+)\/([^/?#]+)\/pull\/(\d+)/.exec(url);
  return !at || (at[1] + '/' + at[2] + '#' + at[3]).toLowerCase() !== (fields.owner + '/' + fields.repo + '#' + fields.pr).toLowerCase();
}

// A page never supplies a prompt, a path or a setting: those come from this browser's storage. An agent review is started with
// the pull request's name and nothing else of the page's.
const REVIEW_OPS = new Map<string, 'cancel' | 'status' | 'get'>([[C.op.CANCEL_REVIEW, 'cancel'], [C.op.REVIEW_STATUS, 'status'], [C.op.GET_REVIEW, 'get']]);
async function sendOp(op: string, given: unknown, caller: string): Promise<any> {
  const fields: Record<string, any> = Object.assign({}, given && typeof given === 'object' ? given : {});
  delete fields.prompt; delete fields.instructions; delete fields.saved;
  if (Object.prototype.hasOwnProperty.call(KEPT, op)) return kept(op, fields);
  if (op === C.op.PR_COMMENTS) {
    if (fields.cached === true) return lastRead(fields);
    const reply = await callHost(op, fields, caller);
    await keepRead(fields, reply);
    if (reply.ok && !reply.unavailable) { try { await KEEP.adopt(fields, reply.comments); } catch (e) { /* it stays under the old id, and moves next time */ } }
    return withKept(op, fields, reply);
  }
  if (op === C.op.START_REVIEW) {
    const { owner, repo, pr } = fields;
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,99}$/.test(String(owner)) || !/^(?!\.\.?$)[A-Za-z0-9_.][A-Za-z0-9._-]{0,99}$/.test(String(repo)) || !/^[0-9]{1,9}$/.test(String(pr))) {
      return bad('bad-message', 'owner, repo and pr are needed');
    }
    return Object.assign({ v: C.version }, await self.PRR_REVIEWS.start({ owner, repo, pr }, fields.since_review === true, hostFor({ owner, repo, pr }, caller)));
  }
  const reviewing = REVIEW_OPS.get(op);
  if (reviewing) return Object.assign({ v: C.version }, await self.PRR_REVIEWS[reviewing](fields, hostFor(fields, caller)));
  const reply = await callHost(op, fields, caller);
  if (op === C.op.CHANGES_CHECK && reply.ok) {
    const ai = await self.PRR_PROVIDER.hello(false);
    if (ai.state === 'ready') reply.since_command = ai.jobs.includes('review_since');
  }
  return withKept(op, fields, reply);
}

// What a finished job writes: an edited pending comment, a pending reply, or an explanation kept here. The answer to each
// write goes back with the job, by comment.
(self as any).PRR_APPLY = async (name: string, place: any, result: any) => {
  const applied: Record<string, any> = {};
  if (!['improve', 'reply', 'explain'].includes(name)) return applied;
  const at = { owner: place.owner, repo: place.repo, pr: place.pr };
  for (const one of result.output.results) {
    const item = place.items && place.items[one.key];
    if (!item || one.error || !one.text) continue;
    try {
      if (name === 'improve') applied[one.key] = await sendOp(C.op.COMMENT_UPDATE, Object.assign({}, at, { node_id: one.key, text: one.text, seen: item.seen }), 'extension');
      else if (name === 'reply') applied[one.key] = await sendOp(C.op.REPLY_PENDING, Object.assign({}, at, { comment_id: item.comment_id, text: one.text }), 'extension');
      else applied[one.key] = await sendOp(C.op.COMMENT_SAVE, Object.assign({}, at, { node_id: one.key, explain: one.text }), 'extension');
    } catch (e) { applied[one.key] = { ok: false, message: 'It could not be saved.' }; }
  }
  return applied;
};

// The replies a page draws its agent controls from also say whether an agent is connected.
const AI_FIELD: Record<string, string> = { [C.op.REVIEW_STATUS]: 'commands', [C.op.PR_COMMENTS]: '' };
async function withAi(op: string, reply: any) {
  if (!Object.prototype.hasOwnProperty.call(AI_FIELD, op)) return reply;
  const ai = reply.ai || await self.PRR_PROVIDER.gate();
  const field = AI_FIELD[op];
  return Object.assign({}, reply, { ai }, ai === 'none' && field ? { [field]: 'none' } : {});
}

// Preferences, at one heading when `section` names it. openOptionsPage takes no address, so an open tab is sent there instead.
async function openPreferences(section: unknown) {
  if (typeof section !== 'string' || !/^h-[a-z]+$/.test(section)) return chrome.runtime.openOptionsPage();
  const page = chrome.runtime.getURL('options/options.html'), url = page + '#' + section;
  const [open] = await chrome.runtime.getContexts({ contextTypes: ['TAB' as chrome.runtime.ContextType] }).then((all) => all.filter((one) => (one.documentUrl || '').startsWith(page)));
  if (!open) { await chrome.tabs.create({ url }); return; }
  await chrome.tabs.update(open.tabId, { url, active: true });
  await chrome.windows.update(open.windowId, { focused: true });
}

// The log lines of this worker and its tabs, handed to the helper a batch at a time.
const logLines: string[] = [];
let logWriting = false;
function writeLines() {
  if (logWriting || !logLines.length) return;
  logWriting = true;
  setTimeout(async () => {
    // without a helper, or with an older one, the console is the only log
    await callHost('log', { lines: logLines.splice(0, 100) });
    logWriting = false;
    writeLines();
  }, 300);
}
function keepLine(line: string) {
  logLines.push(new Date().toISOString() + ' ' + line.replace(/\s+/g, ' ').slice(0, 600));
  if (logLines.length > 500) logLines.shift();
  writeLines();
}

// what a message asked and how it went, never what it carried
function logged(msg: any, caller: string, sendResponse: (reply?: unknown) => void) {
  const name = [msg.type, msg.op].filter(Boolean).join(' '), started = Date.now();
  // asked several times a minute: only their failures are worth a line
  const quiet = msg.type === 'ai.job' || msg.type === C.message.AI_RUNNING;
  return (reply?: any) => {
    const failed = !reply || reply.ok === false;
    if (!quiet || failed) {
      const why = failed ? 'failed ' + String(reply?.state || reply?.error?.code || '') + ' ' + String(reply?.detail || reply?.message || reply?.error?.message || '').slice(0, 200) : 'ok';
      const line = name + ' from ' + caller + ': ' + why + ' ' + (Date.now() - started) + 'ms';
      console.info('[bcr]', line);
      keepLine(line);
    }
    sendResponse(reply);
  };
}

// Answers one message. True when the reply comes later.
function answer(msg: any, caller: string, sendResponse: (reply?: unknown) => void, sender: chrome.runtime.MessageSender) {
  // the connected agent (lib/provider.js), which checks the sender itself
  if (typeof msg.type === 'string' && msg.type.startsWith('ai.')) {
    self.PRR_PROVIDER.handle(msg, sender).then((reply) => sendResponse(Object.assign({ v: C.version }, reply)), () => sendResponse(bad('crash', 'The extension could not ask the agent.')));
    return true;
  }
  if (msg.type === C.message.LOAD) {
    loadReview(msg, caller, msg.fresh === true).then(sendResponse, (e) => sendResponse(bad('host-error', e)));
    return true;
  }
  if (msg.type === C.message.ROW_OP) {
    if (ROW_OPS.indexOf(msg.op) < 0) { sendResponse(bad('bad-op', 'A page may not ask for ' + String(msg.op).slice(0, 40))); return false; }
    // a tab that moves on still saves the words typed on the pull request it left: those stay in this browser
    if (caller === 'github' && msg.op !== C.op.COMMENT_SAVE && otherPage(msg.fields, sender)) { sendResponse(bad('refused', 'This tab shows another pull request.')); return false; }
    if (msg.op === C.op.SYNC_PULL) { sync(msg.fields || {}, caller).then(sendResponse); return true; }
    (msg.op === C.op.PENDING_COMMENTS ? pendingReply(msg.fields || {}, msg.fields?.fresh === true, caller) : sendOp(msg.op, msg.fields, caller)).then((reply) => (caller === 'github' ? withAi(msg.op, reply) : reply))
      .then(sendResponse, (e) => sendResponse(bad('host-error', e)));
    return true;
  }
  if (msg.type === C.message.OPEN_OPTIONS) {
    openPreferences(msg.section).then(() => sendResponse({ v: C.version, ok: true }), (e) => sendResponse(bad('host-error', e)));
    return true;
  }
  if (msg.type === C.message.INBOX) {
    // the list is for the side panel: a GitHub page is never given it
    if (caller !== 'extension') { sendResponse(bad('not-allowed', 'Only the side panel may ask for the inbox.')); return false; }
    self.PRR_INBOX.read({ force: msg.force === true }).then((inbox) => sendResponse({ v: C.version, ok: true, inbox }), (e) => sendResponse(bad('storage', e)));
    return true;
  }
  if (msg.type === C.message.AI_RUNNING) {
    // the side panel asks while a card says an agent review is running: the answers land in the list it reads
    if (caller !== 'extension') { sendResponse(bad('not-allowed', 'Only the side panel may ask for this.')); return false; }
    self.PRR_SEEN.running().then((cards) => Promise.all(cards.map((card) => self.PRR_REVIEWS.follow(card, false))))
      .then(() => sendResponse({ v: C.version, ok: true }), (e) => sendResponse(bad('storage', e)));
    return true;
  }
  sendResponse(bad('bad-message', 'Unknown type ' + String(msg.type).slice(0, 40)));
  return false;
}

const NOT_ON = 'Better Code Review is not turned on yet.';
chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  // Only our own pages and content scripts.
  if (sender.id !== chrome.runtime.id || !msg || msg.v !== C.version) return false;
  const caller = callerOf(sender);
  if (msg.type === 'log') { keepLine(caller + ' ' + String(msg.line)); sendResponse({ v: C.version, ok: true }); return false; }
  const respond = logged(msg, caller, sendResponse);
  if (caller === 'extension') return answer(msg, caller, respond, sender);
  // A GitHub tab is answered only once the person has agreed: the content scripts ask nothing before that, and this holds if one does.
  SWITCH.read().then((on) => {
    if (on) { answer(msg, caller, respond, sender); }
    else respond(bad('not-allowed', NOT_ON));
  });
  return true;
});

// A list read for one GitHub account is deleted when a page shows another
if (chrome.storage.onChanged) {
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[self.PRR_INBOX.LOGIN] && chrome.storage.session) self.PRR_INBOX.forget();
  });
}

// The side panel: Chrome's own, one per tab. The toolbar icon and the shortcut open it; Chrome closes it on a second click of the icon.
const PANEL_PAGE = 'panel/panel.html';
function panelSetup() {
  if (!chrome.sidePanel) return;
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  // Off for a window: in a tab whose own panel is off, as in Preferences, Chrome shows the window's instead.
  // So every tab needs its own, the ones already open too.
  chrome.sidePanel.setOptions({ enabled: false }).catch(() => {});
  chrome.tabs.query({}).then((tabs) => tabs.forEach(panelForTab)).catch(() => {});
}
function panelForTab(tab?: chrome.tabs.Tab) {
  if (!chrome.sidePanel || !tab || tab.id == null) return;
  if ((tab.url || tab.pendingUrl || '').startsWith(chrome.runtime.getURL('options/options.html'))) {
    chrome.sidePanel.setOptions({ tabId: tab.id, enabled: false }).catch(() => {});
    return;
  }
  chrome.sidePanel.setOptions({ tabId: tab.id, path: PANEL_PAGE + '?tab=' + tab.id, enabled: true }).catch(() => {});
}
chrome.runtime.onInstalled.addListener(panelSetup);
chrome.runtime.onInstalled.addListener((details) => {
  if (details && details.reason === 'install') chrome.tabs.create({ url: chrome.runtime.getURL('consent/consent.html') });
});
// reply drafts an earlier version kept are deleted: there is no box to show them in
chrome.runtime.onInstalled.addListener(() => { KEEP.dropDrafts().catch(() => {}); });
chrome.runtime.onStartup.addListener(panelSetup);
chrome.runtime.onStartup.addListener(() => { self.PRR_PROVIDER.hello(true); });
if (chrome.tabs && chrome.tabs.onUpdated) {
  chrome.tabs.onUpdated.addListener((id, change, tab) => { if (change.status === 'loading' || change.url) panelForTab(tab); });
  chrome.tabs.onCreated.addListener(panelForTab);
  chrome.tabs.onReplaced.addListener((id) => { chrome.tabs.get(id).then(panelForTab).catch(() => {}); });
}
// Which panels are open, so the shortcut can close one. Each panel holds a port named for its tab, or its window when it has no tab.
const openPanels = new Map<string, chrome.runtime.Port>();
chrome.runtime.onConnect.addListener((port) => {
  const sender = port.sender;
  if (!port.name.startsWith('prr-panel:') || !sender || sender.id !== chrome.runtime.id || !String(sender.url).startsWith(chrome.runtime.getURL(PANEL_PAGE))) return;
  openPanels.set(port.name, port);
  port.onDisconnect.addListener(() => { if (openPanels.get(port.name) === port) openPanels.delete(port.name); });
});
// Nothing may be awaited before sidePanel.open: Chrome allows it only while the key press is being handled.
// Closing needs sidePanel.close (Chrome 141); before that a second press leaves the panel open.
function panelShortcut(tab: chrome.tabs.Tab) {
  if (tab.id == null || !chrome.sidePanel) return;
  const tabKey = 'prr-panel:tab:' + tab.id, windowKey = 'prr-panel:window:' + tab.windowId;
  const key = openPanels.has(tabKey) ? tabKey : windowKey;
  const panels = chrome.sidePanel as typeof chrome.sidePanel & { close?: (options: { tabId?: number; windowId?: number }) => Promise<void> };
  if (!panels.close || !openPanels.has(key)) { chrome.sidePanel.open({ tabId: tab.id }).catch(() => {}); return; }
  openPanels.delete(key);
  panels.close(key === tabKey ? { tabId: tab.id } : { windowId: tab.windowId }).catch(() => {});
}
if (chrome.commands && chrome.commands.onCommand) {
  chrome.commands.onCommand.addListener((name, tab) => { if (name === 'open-side-panel' && tab) panelShortcut(tab); });
}
