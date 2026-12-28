// The walkthrough under the pull request's description on the Conversation page. Nothing is drawn until it is asked for from
// Actions: offer() is null or {state: none, waiting, failed, done or stale, since}, and press() is what the menu item does.
// <html data-prr-walkthrough-state> is shown, idle, no-anchor or off.
interface PrrWtOffer { state: string; since: number }
interface PrrWtPage { owner: string; repo: string; pr: string }
interface PrrWtHeld {
  key: string; page: PrrWtPage | null; got: PrrWtReply | null; settings: PrrSettingsValues | null; folded: boolean; offer: PrrWtOffer | null; problem: string; fix?: string;
  unloaded: boolean; busy: boolean; misses: number; host: HTMLDivElement | null; view: PrrWtMounted | null; timer: number | ReturnType<typeof setTimeout>; drawn: string;
  head?: string; lost?: boolean; cancelled?: boolean; away?: boolean; rechecking?: boolean;
}
interface Prr { walkthrough: { host(): HTMLElement | null; offer(): PrrWtOffer | null; press(): unknown } }
interface PrrWtRun { state: string; head?: string; detail?: string; code?: string }
interface PrrWtReply { ok?: boolean; state?: string; ai?: string; answer_command?: string; run?: PrrWtRun | null; walkthrough?: PrrWtEntry; stale?: boolean; since?: number; started?: boolean; message?: string; reason?: string }
(function (PRR: Prr) {
  'use strict';
  if (PRR.walkthrough) return;
  const A = PRR.anchors;
  const html = document.documentElement;
  const UI = (self.PRRUI = self.PRRUI || ({} as PrrUi));
  const CONVERSATION = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/?$/;
  // the pull request's other tabs, where a saved walkthrough is still offered
  const OTHER_TAB = /^\/([^/]+)\/([^/]+)\/pull\/(\d+)\/(?:files|changes|commits|checks)(?:\/|$)/;
  const GO = '#prr-walkthrough';
  const OPS = PRR.contract.op;
  const named = (key: string, fallback: string) => (OPS[key as keyof typeof OPS] ? OPS[key as keyof typeof OPS] : fallback);
  const OP = { start: named('WALKTHROUGH_START', 'walkthrough_start'), get: named('WALKTHROUGH_GET', 'walkthrough_get'), cancel: named('WALKTHROUGH_CANCEL', 'walkthrough_cancel') };
  const POLL_MS = 1000;
  const fresh = (key: string): PrrWtHeld => ({ key, page: null, got: null, settings: null, folded: false, offer: null, problem: '', unloaded: false, busy: false, misses: 0, host: null, view: null, timer: 0, drawn: '' });
  let now = fresh('');
  let told = 'null';
  PRR.walkthrough = { host: () => now.host, offer: () => now.offer, press };

  const stamp = (state: string) => { html.dataset.prrWalkthroughState = state; };

  function send(op: unknown, fields: object): Promise<PrrWtReply> {
    if (self.PRR_SWITCH.gone()) return self.PRR_SWITCH.never<PrrWtReply>();
    return new Promise((resolve) => {
      const answered = (reply: PrrWtReply | undefined) => {
        const failed = chrome.runtime.lastError;
        if (failed) return resolve({ ok: false });
        resolve(reply ? reply : { ok: false });
      };
      try {
        chrome.runtime.sendMessage({ v: PRR.contract.version, type: PRR.contract.message.ROW_OP, op, fields }, answered);
      } catch (e) { resolve({ ok: false }); }
    });
  }

  // the head commit this page shows: the files page's stamp, else the newest commit link
  function pageHead() {
    const own = A.head();
    if (own) return own;
    // a link someone wrote in a comment or a commit message says nothing about the head
    const links = Array.from(document.querySelectorAll('a[href*="/commits/"], a[href*="/commit/"]'))
      .filter((a) => !a.closest('.markdown-body, .comment-body, .commit-desc, .markdown-title'));
    const shas = links.map((a) => a.getAttribute('href')!.match(/\/commits?\/([0-9a-f]{40})/)).filter(Boolean).map((m) => m![1]!);
    return shas.length ? shas[shas.length - 1]! : '';
  }

  function remove() {
    if (now.host) now.host.remove();
    now.host = null;
    now.view = null;
    now.drawn = '';
  }

  function reset(key: string) {
    clearTimeout(now.timer);
    remove();
    now = fresh(key);
  }

  // Actions shows the offer, so the bar is drawn again when it changes
  function tell(offer: PrrWtOffer | null) {
    now.offer = offer;
    const said = JSON.stringify(offer);
    if (said === told) return;
    told = said;
    if (PRR.block && PRR.block.redrawBar) PRR.block.redrawBar();
  }

  function place(found: Element) {
    const outer = found.closest('.timeline-comment-group, .TimelineItem, [data-testid="issue-viewer-container"]') || found;
    const host = now.host;
    if (!host) {
      now.host = document.createElement('div');
      now.host.className = 'prr-wt-host';
      now.view = UI.walkthrough.mount(now.host.attachShadow({ mode: PRR.config.shadowMode }));
      now.drawn = '';
    }
    if (outer.nextElementSibling === now.host) return;
    const margin = parseFloat(getComputedStyle(outer).marginLeft);
    if (margin < 0) now.host!.style.marginLeft = margin + 'px';
    outer.after(now.host!);
  }

  const fields = (page: PrrWtPage) => ({ owner: page.owner, repo: page.repo, pr: Number(page.pr) });

  // a hidden tab asks nothing until it is looked at again
  function poll(page: PrrWtPage, state: PrrWtHeld) {
    state.timer = setTimeout(() => (document.hidden ? poll(page, state) : read(page, state)), POLL_MS);
  }

  async function read(page: PrrWtPage, state: PrrWtHeld): Promise<void> {
    state.head = pageHead();
    const got = await send(OP.get, Object.assign(fields(page), { head: state.head }));
    if (now !== state) return;
    clearTimeout(state.timer);
    if (got.ok === false) return missed(page, state, got);
    state.misses = 0;
    state.unloaded = false;
    if (state.lost) { state.lost = false; state.problem = ''; }
    const run = got.run ? got.run.state : '';
    // the helper sends no walkthrough while a run goes, so the one being read stays
    const keep = ['waiting', 'running'].includes(run) && !got.walkthrough && state.got && state.got.walkthrough;
    state.got = keep ? Object.assign({}, got, { walkthrough: state.got!.walkthrough, stale: state.got!.stale, since: state.got!.since }) : got;
    schedule();
    if (['waiting', 'running'].includes(run)) poll(page, state);
  }

  // one poll can fail while the job goes on, so the last good reply stays
  function missed(page: PrrWtPage, state: PrrWtHeld, reply: PrrWtReply) {
    state.misses += 1;
    if (state.misses < 3) {
      poll(page, state);
    } else if (state.got) {
      state.problem = 'Could not load the walkthrough.';
      state.lost = true;
      state.got = Object.assign({}, state.got, { run: null });
      schedule();
    } else if (reply.state && reply.state !== 'host-missing') {
      // with no helper installed nothing is offered, so nothing is said either
      state.unloaded = true;
      state.problem = 'Could not load the walkthrough.';
      state.lost = true;
      state.got = { run: null };
      schedule();
    }
  }

  async function create(page: PrrWtPage, state: PrrWtHeld) {
    if (state.busy) {
      // asked for again before the cancelled start answered
      if (state.cancelled) { state.cancelled = false; state.got = Object.assign({}, state.got, { run: { state: 'waiting' } }); schedule(); }
      return;
    }
    state.busy = true;
    state.cancelled = false;
    // after a failed run the finished parts are used again, not paid for twice
    const failed = Boolean(state.got!.run) && state.got!.run!.state === 'failed';
    const again = Boolean(state.got!.walkthrough) && !failed;
    state.problem = '';
    state.fix = '';
    state.lost = false;
    state.got = Object.assign({}, state.got, { run: { state: 'waiting' } });
    schedule();
    const reply = await send(OP.start, Object.assign(fields(page), { again }));
    state.busy = false;
    // the first cancel may have reached the helper before there was a run to stop
    if (state.cancelled && reply.started) await send(OP.cancel, fields(page));
    if (now !== state) return;
    if (!reply.started && !state.cancelled) {
      state.problem = reply.message ? reply.message : 'The walkthrough could not be started.';
      state.fix = String(reply.state || reply.reason || '');
      state.got = Object.assign({}, state.got, { run: null });
      schedule();
      return;
    }
    await read(page, state);
  }

  // Try again after a failed read reads again: the run may still be going
  function reread(page: PrrWtPage, state: PrrWtHeld) {
    state.lost = false;
    state.problem = '';
    state.misses = 0;
    schedule();
    return read(page, state);
  }

  // Dismiss: the helper forgets a failed run, which is what cancel does
  function dismiss(page: PrrWtPage, state: PrrWtHeld) {
    state.problem = '';
    return cancel(page, state);
  }

  async function cancel(page: PrrWtPage, state: PrrWtHeld) {
    const held = Boolean(state.host) && document.activeElement === state.host;
    state.cancelled = state.busy;
    await send(OP.cancel, fields(page));
    await read(page, state);
    if (now !== state) return;
    apply();
    // the box went with the button that had the focus
    if (held && !state.host && PRR.pageActions && PRR.pageActions.focus) PRR.pageActions.focus();
  }

  async function remove_(page: PrrWtPage, state: PrrWtHeld) {
    const yes = await UI.confirm.ask({ title: 'Remove this walkthrough?', lines: ['It is removed from this browser. Nothing on GitHub changes.'], confirmLabel: 'Remove walkthrough', danger: true });
    if (!yes || now !== state) return;
    await send(OP.cancel, Object.assign(fields(page), { remove: true }));
    await read(page, state);
    if (now !== state) return;
    apply();
    if (!state.host && PRR.pageActions && PRR.pageActions.focus) PRR.pageActions.focus();
  }

  function fold(state: PrrWtHeld, folded: boolean) {
    state.folded = folded;
    schedule();
    return self.PRR_SETTINGS.foldWalkthrough(state.key, folded);
  }

  function press() {
    const state = now;
    const offer = state.offer;
    if (!offer) return;
    if (state.away) return location.assign('/' + state.page!.owner + '/' + state.page!.repo + '/pull/' + state.page!.pr + GO);
    if (offer.state === 'none' || offer.state === 'stale') create(state.page!, state);
    else if (state.folded) fold(state, false);
    apply();
    if (!state.host) return;
    state.view!.show(offer.state === 'done' ? 'start' : 'center');
  }

  function phaseOf(got: PrrWtReply, checked: ReturnType<typeof PRR_WALKTHROUGH.check> | null, problem: string): [PrrWtState['phase'], string] {
    const run = got.run ? got.run.state : '';
    if (['waiting', 'running'].includes(run)) return ['waiting', ''];
    if (problem) return ['failed', problem];
    if (run === 'failed') return ['failed', got.run!.detail ? got.run!.detail : 'The AI stopped before it finished the walkthrough. Try again.'];
    if (!checked) return ['start', ''];
    return checked.ok ? ['done', ''] : ['failed', checked.reason];
  }

  // What to draw, from the helper's last reply.
  function model(page: PrrWtPage, state: PrrWtHeld) {
    const got = state.got!;
    const checked = got.walkthrough ? self.PRR_WALKTHROUGH.check(got.walkthrough) : null;
    const [phase, message] = phaseOf(got, checked, state.problem);
    const passed = checked ? checked.ok : false;
    const run = got.run ? got.run.state : '';
    const failedRun = phase === 'failed' && !state.lost && (run === 'failed' || Boolean(state.problem));
    return {
      queued: run === 'waiting' && Boolean(got.run!.head),
      retry: state.lost ? () => reread(page, state) : null, dismiss: failedRun ? () => dismiss(page, state) : null,
      phase, message, view: passed ? (checked as { view: PrrWtView }).view : null, stale: got.stale === true, since: Number(got.since), pr: page.pr,
      repoUrl: '/' + page.owner + '/' + page.repo, showPicture: state.settings!.picture !== false, folded: state.folded,
      needsPreferences: phase === 'failed' && Boolean(self.PRRUI.errors) && self.PRRUI.errors.inPreferences(state.problem ? state.fix : got.run && got.run.code),
      create: got.ai === 'none' || state.unloaded ? null : () => create(page, state),
      remove: state.unloaded ? null : () => remove_(page, state),
      preferences: state.unloaded ? null : () => self.PRR_SWITCH.send({ v: PRR.contract.version, type: PRR.contract.message.OPEN_OPTIONS }), cancel: () => cancel(page, state), fold: (folded: boolean) => fold(state, folded)
    };
  }

  async function begin(page: PrrWtPage, state: PrrWtHeld) {
    state.settings = await self.PRR_SETTINGS.read();
    if (now !== state) return;
    if (state.settings.walkthrough === false) return schedule();
    const folded = (await self.PRR_SETTINGS.foldedWalkthroughs()).includes(state.key);
    if (now !== state) return;
    state.folded = folded;
    await read(page, state);
  }

  function silent() {
    if (!now.got) return true;
    if (now.unloaded) return false;
    // a saved walkthrough stays with no AI connected
    if (now.got.ai === 'none' && now.got.walkthrough) return false;
    return now.got.answer_command !== 'ok';
  }

  async function look(page: PrrWtPage, state: PrrWtHeld) {
    const settings = await self.PRR_SETTINGS.read();
    if (now !== state || settings.walkthrough === false) return;
    const got = await send(OP.get, Object.assign(fields(page), { head: '' }));
    if (now === state && got.walkthrough) tell({ state: 'done', since: 0 });
  }

  function elsewhere(match: RegExpMatchArray) {
    const page = { owner: match[1]!, repo: match[2]!, pr: match[3]! };
    const key = 'tab:' + (page.owner + '/' + page.repo + '#' + page.pr).toLowerCase();
    stamp('idle');
    if (now.key === key) return;
    reset(key);
    tell(null);
    Object.assign(now, { page, away: true });
    look(page, now);
  }

  function apply() {
    const match = location.pathname.match(CONVERSATION);
    const tab = !match && !PRR.isOff() ? location.pathname.match(OTHER_TAB) : null;
    if (tab) return elsewhere(tab);
    if (!match || PRR.isOff()) { reset(''); tell(null); stamp('idle'); return; }
    const page = { owner: match[1]!, repo: match[2]!, pr: match[3]! };
    const key = (page.owner + '/' + page.repo + '#' + page.pr).toLowerCase();
    if (now.key !== key) {
      reset(key);
      now.page = page;
      begin(page, now);
    }
    // new commits drawn under the same page: ask again, once for each
    if (idle(now) && pageHead() !== now.head) read(page, now);
    if (silent()) { remove(); tell(null); stamp('off'); return; }
    const found = A.description.find();
    if (!found.elements.length) { remove(); tell(null); stamp('no-anchor'); return; }
    const next = model(page, now);
    stamp('shown');
    if (next.phase === 'start') remove();
    else draw(found.elements[0]!, next);
    const state = next.phase === 'start' ? 'none' : next.phase === 'done' && next.stale ? 'stale' : next.phase;
    tell(next.create || next.view ? { state: next.create ? state : 'done', since: next.since || 0 } : null);
    // arrived from Go to walkthrough on another tab
    if (location.hash === GO && now.view && next.phase !== 'start') {
      history.replaceState(history.state, '', location.pathname + location.search);
      now.view.show('start');
    }
  }

  function draw(description: Element, next: ReturnType<typeof model>) {
    place(description);
    const same = JSON.stringify([next, now.got!.walkthrough]);
    if (same === now.drawn) return;
    now.view!.update(next);
    now.drawn = same;
  }

  const schedule = () => PRR.loop.schedule();

  // a reply is held and no run is going, so nothing else will read again
  const idle = (state: PrrWtHeld) => Boolean(state.got) && !state.unloaded && !state.busy && !['waiting', 'running'].includes((state.got!.run && state.got!.run.state) as string);

  // Preferences are changed in another tab, so they are read again on the way back to this one
  async function recheck() {
    const state = now;
    if (document.visibilityState !== 'visible') return;
    if (!state.settings) return;
    const next = await self.PRR_SETTINGS.read();
    const changed = (['walkthrough', 'picture'] as const).some((name) => next[name] !== state.settings![name]);
    if (now !== state) return;
    if (changed) { reset(''); schedule(); return; }
    // an AI may have been connected, or commits pushed, while this tab was away
    if (next.walkthrough !== false && idle(state) && !state.rechecking) {
      state.rechecking = true;
      await read(state.page!, state);
      state.rechecking = false;
    }
  }
  document.addEventListener('visibilitychange', recheck);
  window.addEventListener('focus', recheck);
  PRR.loop.register('walkthrough', apply, { surfaces: ['walkthrough'], stamp: 'prrWalkthrough' });
})(self.PRR);
