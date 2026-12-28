// The states of the AI review row, worked out from what the helper answered. No DOM: the row module draws the result.
// Contract: PRRUI.reviewerState = { compute(input), confirmLines(input, view), mount() }, and mount does nothing.
interface PrrControl { id: string; label: string; aria?: string; hint?: string }
interface PrrViewLink { text: string; href: string }
interface PrrView {
  key: string;
  text: string;
  code: string;
  pill: { text: string; tone: string } | null;
  direct: PrrControl[];
  menu: PrrControl[];
  reason: string;
  written: string[];
  links: PrrViewLink[];
  notes: string[];
  unread: boolean;
  reload?: boolean;
  answer?: string;
  hidden?: boolean;
  since?: boolean;
}
interface PrrInfo { ok?: boolean; state?: string; own?: boolean; login?: string | null; head?: string | null }
interface PrrSavedReview { id?: string; head_sha?: string | null; decision?: string; rules?: number; findings?: number; created_at?: string; message?: string | null; matches_head?: boolean | null }
interface PrrCommentsOutcome { added: number; skipped: number; failed: number; total: number; reason?: string | null }
interface PrrLastRun { state: string; started_at?: string; finished_at?: string; reason?: string | null; headline?: string | null; answer?: string | null; log_tail?: string | null; partial?: boolean }
interface PrrRunning { message?: string | null; can_stop?: boolean; quiet_seconds: number; done?: number; of?: number; stage?: string }
interface PrrStatus {
  ok: boolean;
  state?: string;
  detail?: string;
  ai?: string;
  fix?: string;
  commands?: string;
  running?: PrrRunning | null;
  review?: PrrSavedReview | null;
  comments?: PrrCommentsOutcome | null;
  last?: PrrLastRun | null;
  unreadable?: { file: string; reason: string }[];
}
interface PrrStateInput {
  newCommits?: { forced?: boolean } | null;
  status?: PrrStatus | null;
  info?: PrrInfo | null;
  pageUser?: string | null;
  head?: string | null;
  changes?: ((sha: string) => string | null | undefined) | null;
  pr: { owner: string; repo: string; pr: number | string };
  started?: unknown;
  pending?: { count?: number | null; unavailable?: string | boolean } | null;
}
interface PrrStartReply { ok?: boolean; started?: boolean; reason?: string; message?: string; state?: string; detail?: string }
interface PrrStartOptions {
  call: () => Promise<PrrStartReply>;
  info?: PrrInfo | null;
  view?: Partial<PrrView>;
  opener?: Element | null;
  ask?: boolean;
  words?: ((reply: PrrStartReply) => string) | null;
  going?: (() => void) | null;
}
type PrrStarted = { started: true; words?: undefined; reason?: undefined } | { started: false; words: string; reason?: string };
interface PrrReviewerState {
  compute(input?: PrrStateInput | null): PrrView;
  confirmLines(input?: { info?: PrrInfo | null }, view?: Partial<PrrView>): string[];
  mount(): { update(): void; destroy(): void };
}
interface PrrUi { startReview: (options: PrrStartOptions) => Promise<PrrStarted | null>; reviewerState: PrrReviewerState }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  const QUIET_SECONDS = 600;
  const DECISIONS: Record<string, { text: string; tone: string }> = {
    'Request changes': { text: 'AI suggests changes', tone: 'neutral' },
    Approve: { text: 'AI suggests approving', tone: 'neutral' },
    Comment: { text: 'AI left comments', tone: 'neutral' }
  };
  // once there are newer commits, the verdict is about an old one
  const PAST: Record<string, string> = { 'Request changes': 'AI suggested changes', Approve: 'AI suggested approving', Comment: 'AI left comments' };
  const FAILED_HELPER: Record<string, string> = {
    'host-error': 'The helper did not answer. Reload the page.',
    'not-allowed': 'The helper does not allow that here.'
  };
  const cleaner = root.PRR ? root.PRR.clean : null;
  const clean = (value: unknown, max?: number) => (cleaner ? cleaner(value, max) : String(value == null ? '' : value).slice(0, max ?? 200));
  const str = (value: unknown) => (typeof value === 'string' ? value : '');
  const first = (...values: (string | null | undefined)[]) => values.find((v) => v) ?? '';
  const noun = (n: number, one: string, many: string) => n + ' ' + (n === 1 ? one : many);
  const same = (a: unknown, b: unknown) => str(a).toLowerCase() === str(b).toLowerCase();

  const CONTROLS = {
    review: { id: 'review', label: 'Run AI review', aria: 'Run AI review of this pull request' },
    retry: { id: 'retry', label: 'Try again', aria: 'Try again: start an AI review of this pull request' },
    cancel: { id: 'cancel', label: 'Stop', aria: 'Stop the review' }
  };
  const ITEMS = {
    again: { id: 'rereview', label: 'Run AI review again' },
    since: { id: 'since', label: 'Review new commits', aria: 'Review new commits with AI' },
    refused: { id: 'copy-refused', label: 'Copy comments not added' },
    copy: { id: 'copy', label: 'Copy details' },
    answer: { id: 'answer', label: 'Read the answer' },
    prompt: { id: 'prompt', label: 'Edit prompt' },
    preferences: { id: 'preferences', label: 'Open Preferences' }
  };
  const FORCED = 'The history changed, so this reviews the whole pull request.';

  // direct: the buttons drawn on the row. menu: the items of its one dropdown.
  function base(key: string, text: string, extra?: Partial<PrrView>): PrrView {
    return Object.assign({ key, text, code: '', pill: null, direct: [], menu: [], reason: '', written: [], links: [], notes: [], unread: false }, extra ?? {});
  }

  function notes(info: PrrInfo | null) {
    const out: string[] = [];
    const state = info ? info.state : '';
    const own = info ? info.own : false;
    if (state === 'MERGED') out.push('Merged, so an AI review adds no comments');
    if (state === 'CLOSED') out.push('Closed, so an AI review adds no comments');
    if (own) out.push('This is your pull request');
    return out;
  }

  function links(review: PrrSavedReview | null | undefined, input: PrrStateInput) {
    if (!review) return [];
    const pr = input.pr;
    const prefix = '/' + pr.owner + '/' + pr.repo + '/pull/' + pr.pr;
    const out: PrrViewLink[] = [];
    const count = input.pending ? input.pending.count : null;
    if (count! > 0) out.push({ text: noun(count!, 'pending comment', 'pending comments'), href: prefix + '/files' });
    if (Number.isInteger(review.rules)) out.push({ text: 'Checked ' + noun(review.rules!, 'convention', 'conventions'), href: prefix + '/checks#ai-review' });
    return out;
  }

  // GitHub's page for the commits after the AI review. The page gives the address, and none when that commit was rewritten away.
  function changesLink(review: PrrSavedReview, input: PrrStateInput) {
    const href = review.head_sha && input.changes ? input.changes(review.head_sha) : '';
    return href ? [{ text: 'See what changed', href }] : [];
  }

  function failure(status: PrrStatus) {
    if (status.state === 'host-error' && /extension was reloaded/i.test(str(status.detail))) return base('unavailable', 'Reload this page to finish the update.', { reload: true });
    if (status.state === 'host-missing' && /forbidden/i.test(str(status.detail))) return base('no-helper', 'The helper is set up for a different copy of this extension', { reload: true });
    if (status.state === 'host-missing') return base('no-helper', 'Set up the helper to run AI reviews', { reload: true });
    return base('unavailable', first(status.state === 'protocol' && root.PRR && root.PRR.contract ? (root.PRR.contract.protocolWords as (given: unknown) => string)(status) : '', FAILED_HELPER[status.state!], clean(status.detail, 200), 'Something went wrong. Try again.'), { reload: status.state !== 'not-allowed' });
  }

  // A partial run saved this review itself, so the review is newer than the start: it is matched on the run's own times.
  function partOf(status: PrrStatus, review: PrrSavedReview) {
    const last = status.last;
    if (!last || last.state !== 'partial') return null;
    const made = str(review.created_at);
    if (made < str(last.started_at)) return null;
    return !last.finished_at || made <= str(last.finished_at) ? last : null;
  }

  const clock = (ms: number) => new Date(ms).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

  // written: the reviewer's own words, drawn exactly as given.
  function running(status: PrrStatus) {
    const run = status.running!;
    const written = run.message ? [clean(run.message, 200)] : [];
    const direct = run.can_stop === true ? [CONTROLS.cancel] : [];
    const saved = Math.round((Date.now() - run.quiet_seconds * 1000) / 60000) * 60000;
    if (run.quiet_seconds >= QUIET_SECONDS) return base('reviewing', 'Still running', { reason: 'Last update at ' + clock(saved), direct, written });
    const count = Number.isInteger(run.done) && Number.isInteger(run.of) && !str(run.stage).includes(run.done + ' of ' + run.of) ? ', ' + run.done + ' of ' + run.of : '';
    return base('reviewing', 'Reviewing… ' + clean(run.stage, 80) + count, { direct, written });
  }

  function isStale(review: PrrSavedReview, head: string) {
    if (review.matches_head === false) return true;
    if (!head) return false;
    if (!review.head_sha) return false;
    return review.head_sha !== head;
  }

  const comments_ = (n: number) => noun(n, 'comment was', 'comments were');

  // What adding the comments came to: {text, reason}, or null when an ordinary finished review says it all.
  function outcome(comments: PrrCommentsOutcome): { text?: string; reason: string } | null {
    const { added, skipped, failed, total } = comments;
    if (failed > 0) return { text: added + ' of ' + comments_(total) + ' added', reason: comments.reason ? clean(comments.reason, 200) : 'GitHub refused ' + failed };
    if (added > 0 || !skipped) return null;
    return { reason: 'No new comments. ' + (skipped === 1 ? 'The 1 was' : 'All ' + skipped + ' were') + ' already here' };
  }

  // How the newest run ended, when it did not end as a review.
  function unfinished(status: PrrStatus, review: PrrSavedReview | null | undefined) {
    const last = status.last;
    if (!last) return null;
    // A review file saved by hand has no start time: its end stands for it.
    if (review && !(first(last.started_at, last.finished_at) > str(review.created_at))) return null;
    const written = last.reason ? [clean(last.reason, 200)] : [];
    const said = (headline: string) => first(clean(last.headline, 120), headline);
    const direct = [CONTROLS.retry];
    switch (last.state) {
      case 'failed': return base('failed', said('The review failed'), { written, direct, menu: [ITEMS.copy] });
      case 'stopped': return base('stopped', said('Stopped'), { written, direct });
      case 'unreadable': return base('unreadable', said('The review could not be read'), { written, direct });
      case 'no_review': return base('no-review', 'The AI ran but did not save a review', { reason: 'So no comments were added', direct,
        answer: str(last.answer), menu: (str(last.answer) ? [ITEMS.answer] : []).concat(ITEMS.prompt) });
      case 'cancelled': return base('cancelled', 'Review cancelled', { direct });
      default: return null;
    }
  }

  function finished(status: PrrStatus, info: PrrInfo | null, input: PrrStateInput) {
    const review = status.review!;
    const head = first(input.head, info ? info.head : '');
    const comments = status.comments;
    const told = comments ? outcome(comments) : null;
    const written = review.message ? [clean(review.message, 200)] : [];
    const sha = str(review.head_sha).slice(0, 7);
    const at = sha ? 'Reviewed commit ' + sha : 'Reviewed';
    const menu = [ITEMS.again];
    // Missing comments stay said after new commits.
    if (isStale(review, head)) {
      const was = PAST[review.decision!] && sha ? PAST[review.decision!] + ' at ' + sha : at;
      const reason = comments && comments.failed > 0 ? told!.text! : input.newCommits && input.newCommits.forced ? FORCED : '';
      return base('new-commits', was, { reason, direct: input.newCommits ? [ITEMS.since] : [], menu, links: changesLink(review, input), written });
    }
    const partial = partOf(status, review);
    if (partial && !(comments && comments.failed > 0)) {
      return base('partial', first(clean(partial.headline, 120), 'Reviewed, but not every check ran'), { reason: clean(partial.reason, 200), menu, direct: [CONTROLS.retry], written });
    }
    if (told) return base('result', told.text ?? at, { reason: told.reason, written, menu });
    return base('reviewed', at, { pill: DECISIONS[review.decision!] ?? null, reason: review.findings === 0 ? 'No problems found' : '', menu, written });
  }

  function ended(status: PrrStatus, info: PrrInfo | null, input: PrrStateInput) {
    const review = status.review;
    const other = unfinished(status, review);
    if (other) return other;
    return review ? finished(status, info, input) : base('not-reviewed', 'Not reviewed', { direct: [CONTROLS.review] });
  }

  function mismatch(info: PrrInfo | null, pageUser: string | null | undefined) {
    if (!info) return false;
    if (!info.login) return false;
    if (!pageUser) return false;
    return !same(info.login, pageUser);
  }

  function infoOf(input: { info?: PrrInfo | null }) {
    const given = input.info;
    if (!given) return null;
    return given.ok === false ? null : given;
  }

  const AI = ['review', 'retry', 'rereview', 'since'];
  const NO_REVIEWER = 'No AI reviewer is set up';
  const UNREADABLE_COMMANDS = 'The commands file cannot be read';

  function compute(input?: PrrStateInput | null) {
    const status = input ? input.status : null;
    if (!status) return base('loading', 'Reading the state…');
    // with a connection made and no helper, this row could only ask for ./install: AI reviews do not use a connection yet
    if (!status.ok) return Object.assign(failure(status), { hidden: status.ai === 'none' || (!!status.ai && status.state === 'host-missing') });
    const info = infoOf(input!);
    let view: PrrView;
    if (status.running) view = running(status);
    else if (input!.started) view = base('reviewing', 'Reviewing… starting');
    else view = ended(status, info, input!);
    const review = status.review;
    view.links = view.links.concat(links(review, input!));
    view.unread = Boolean(review && input!.pending && input!.pending.unavailable);
    if (review && status.comments && status.comments.failed > 0) view.menu = view.menu.concat(ITEMS.refused);
    // Files the helper could not read, each with its reason.
    const bad = Array.isArray(status.unreadable) ? status.unreadable : [];
    view.written = view.written.concat(bad.map((u) => clean(u.file + ': ' + u.reason, 300)).filter((line) => !view.written.includes(line)));
    view.notes = notes(info);
    if (status.fix && UI.errors && UI.errors.inPreferences(status.fix) && !view.menu.some((spec) => spec.id === ITEMS.preferences.id)) view.menu = view.menu.concat(ITEMS.preferences);
    // With nothing saved or running there is nothing to say, unless the commands file needs mending.
    view.hidden = !review && !status.running && !input!.started && !bad.length && (status.ai === 'none' || status.commands === 'missing');
    // With no AI connected the row offers nothing that needs one.
    if (status.ai === 'none') {
      view.direct = view.direct.filter((spec) => !AI.includes(spec.id));
      view.menu = view.menu.filter((spec) => !AI.includes(spec.id));
    } else if (status.commands && status.commands !== 'ok') {
      view.direct = view.direct.filter((spec) => !AI.includes(spec.id));
      view.menu = view.menu.filter((spec) => !AI.includes(spec.id));
      if (view.key !== 'reviewing') {
        view.menu = view.menu.concat(ITEMS.preferences);
        const why = status.commands === 'broken' ? UNREADABLE_COMMANDS : NO_REVIEWER;
        if (view.key === 'not-reviewed') view.reason = why;
        else view.notes.unshift(why);
      }
    }
    // A review would be posted as the other account, so none starts from here.
    if (mismatch(info, input!.pageUser)) {
      view.direct = view.direct.filter((spec) => !AI.includes(spec.id));
      view.menu = view.menu.filter((spec) => !AI.includes(spec.id));
      view.notes.unshift('AI review is unavailable here: `gh` is signed in as ' + info!.login + ', so comments would post from that account. Run `gh auth login` and sign in as ' + input!.pageUser + '.');
    }
    // with no button to say so, the words do
    if (view.key === 'new-commits' && !view.reason && !view.direct.some((spec) => spec.id === 'since')) view.reason = 'New commits since then';
    return view;
  }

  // Why a review did not start, by the helper's reason. Actions says the same words.
  const REFUSED: Record<string, string> = {
    'busy-pr': 'A review of this pull request is already running.',
    'busy-total': 'Three reviews are already running. Wait for one to finish.',
    'no-claude': 'The AI reviewer could not be started on this machine.',
    'no-command': 'No AI reviewer is set up. See Preferences.',
    'no-clone': 'Set the folder of this repository in Preferences, under Repository folders.'
  };

  // input: { info: { state, own } }, both optional; view: the row's view, when there is one.
  function confirmLines(input: { info?: PrrInfo | null } = {}, view: Partial<PrrView> = {}) {
    const info = infoOf(input);
    const state = info ? str(info.state).toUpperCase() : '';
    const own = info ? info.own : false;
    const lines = ['This starts your AI reviewer.'];
    if (view.since) lines.push('It reviews only the commits since the last review.');
    const shut = state === 'MERGED' || state === 'CLOSED';
    if (shut) lines.push('This pull request is ' + state.toLowerCase() + '. The AI review adds no comments. The Checks tab shows what it checked.');
    if (own) lines.push('This is your pull request. GitHub lets you submit only as Comment.');
    if (view.key === 'reviewed') lines.push('Nothing has changed since the last review.');
    if (!shut) lines.push('The comments are added to your pending review. Nothing is submitted.');
    return lines;
  }

  // The one way the Reviewers row, the Actions menu and the Checks tab start an AI review. null when the answer is no.
  async function start({ call, info, view, opener, ask = true, words, going }: PrrStartOptions): Promise<PrrStarted | null> {
    if (ask) {
      const lines = confirmLines({ info }, view);
      if (!(await UI.confirm.ask({ title: 'Run an AI review of this pull request?', lines, confirmLabel: 'Run AI review', opener }))) return null;
    }
    if (going) going();
    const reply = await call();
    if (!reply.ok) return { started: false, reason: (reply as { state?: string }).state, words: (words ?? UI.errors.words)(reply) };
    if (reply.started) return { started: true };
    return { started: false, reason: reply.reason, words: (reply.message ? clean(reply.message, 300) : REFUSED[reply.reason!]) || 'The AI review did not start.' };
  }

  UI.startReview = start;
  UI.reviewerState = { compute, confirmLines, mount() { return { update() {}, destroy() {} }; } };
})(self);
