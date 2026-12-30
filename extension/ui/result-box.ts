// What the agent is doing on a comment, or what it did, in one box under the comment. Pure builders: each draws the state it is
// given and reports what was pressed. An answer is put on the page as text nodes, never as HTML.
// box(state, on) -> an element. commits(list) -> the commit blocks. timer(from) -> the time so far.
interface PrrResultCommit { hash: string; title: string; url: string; description?: string | null }
interface PrrResultState {
  running?: boolean; started?: number; noStop?: boolean; action?: string;    // the action's name, for the Stop button
  words?: string;                                                          // what the agent is doing
  tone?: 'done' | 'bad' | 'info'; title?: string; sub?: string; loc?: string;
  text?: string | null; error?: string | null; details?: string | null; verdict?: string; small?: string; old?: boolean;
  commits?: PrrResultCommit[] | null; undo?: boolean; retry?: string;
}
interface PrrResultOn { stop?(): void; dismiss?(): void; undo?(): void; retry?(): void }
interface PrrResultBox {
  box(state: PrrResultState, on: PrrResultOn): HTMLDivElement;
  commits(list: PrrResultCommit[]): HTMLUListElement;
  timer(from: number): HTMLElement;
}
interface PrrUi { resultBox: PrrResultBox }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.resultBox) return;
  const { el, icon } = UI.kit;
  const TONES = { done: 'check', bad: 'alert', info: 'info' } as const;

  const clock = (from: number) => { const s = Math.max(0, Math.floor((Date.now() - from) / 1000)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };
  function timer(from: number) {
    const time = el('span', { class: 'prr-result-time', role: 'timer', 'aria-label': 'Time so far', 'aria-live': 'off' }, clock(from));
    const tick = setInterval(() => { if (!time.isConnected) clearInterval(tick); else time.textContent = clock(from); }, 1000);
    return time;
  }

  // one commit block everywhere: title, short hash, description, and Open
  function commits(list: PrrResultCommit[]) {
    const link = (url: string, attrs: PrrAttrs, ...children: (Node | string)[]) => el('a', Object.assign({ href: url, target: '_blank', rel: 'noopener' }, attrs), ...children);
    return el('ul', { class: 'prr-commits' }, ...list.map((c) => {
      const hash = String(c.hash).slice(0, 7);
      return el('li', { class: 'prr-commit' },
        el('div', { class: 'prr-commit-text' },
          link(c.url, { class: 'prr-commit-title' }, c.title), ' ',
          link(c.url, { class: 'prr-commit-hash', 'aria-label': 'Commit ' + hash + ', opens in a new tab' }, el('code', {}, hash)),
          // a hash in the description is a link too: a word of hex with both letters and digits
          c.description ? el('p', { class: 'prr-commit-description' }, ...c.description.split(/\b((?=[a-f]*\d)(?=\d*[a-f])[0-9a-f]{7,40})\b/)
            .map((piece, i) => (i % 2 ? link(c.url.replace(/[^/]+$/, piece), {}, piece) : piece))) : null),
        link(c.url, { class: 'prr-button prr-button-small prr-commit-open', 'aria-label': 'Open commit ' + hash + ' in a new tab' }, 'Open', icon('link-external')));
    }));
  }

  function box(state: PrrResultState, on: PrrResultOn) {
    const made = el('div', { class: 'prr-result-box' + (state.error && !state.running ? ' prr-result-bad' : ''), role: 'group', 'aria-label': (state.running ? state.action : state.title) + (state.loc ? ', ' + state.loc : '') });
    if (state.running) {
      const row = el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }), el('span', { role: 'status' }, state.words || ''));
      if (!state.noStop) {
        const stop = UI.kit.button('Stop', { 'data-act': 'stop-agent', 'aria-label': 'Stop: ' + state.action }, 'small');
        stop.addEventListener('click', () => { if (stop.getAttribute('aria-disabled') === 'true') return; stop.setAttribute('aria-disabled', 'true'); on.stop!(); });
        row.append(timer(state.started || Date.now()), stop);
      }
      made.append(row);
      return made;
    }
    const tone = state.tone || (state.error ? 'bad' : 'info');
    const head = el('p', { class: 'prr-result-head prr-result-' + tone }, icon(TONES[tone]), el('strong', {}, state.title || ''),
      state.sub ? el('span', { class: 'prr-result-private' }, '· ' + state.sub) : null);
    if (state.undo) {
      const undo = UI.kit.button('Undo', { 'data-act': 'undo-result', 'aria-label': 'Undo' + (state.loc ? ': ' + state.loc : '') }, 'small');
      undo.addEventListener('click', () => on.undo!());
      head.append(undo);
    } else if (on.dismiss) {
      const close = UI.kit.button(icon('x'), { 'data-act': 'dismiss-result', 'aria-label': 'Dismiss: ' + state.title + (state.loc ? ', ' + state.loc : '') }, 'small', 'icon', 'quiet');
      close.addEventListener('click', () => on.dismiss!());
      head.append(close);
    }
    made.append(head);
    // answers are Markdown: UI.markdown builds them from text nodes, never from HTML
    if (state.verdict) {
      const said = el('p', { class: state.old ? 'prr-muted' : null }, el('strong', {}, state.verdict), ' ');
      if (state.text) UI.markdown.inline(said, state.text);
      made.append(said);
    } else if (state.text) made.append(el('div', { class: 'prr-result-text', role: 'status' }, UI.markdown(state.text)));
    if (state.small) made.append(el('p', { class: 'prr-muted prr-help' }, state.small));
    if (state.error) made.append(el('p', { role: 'alert' }, state.error));
    if (state.details) made.append(el('details', {}, el('summary', {}, 'Read details'), el('pre', {}, state.details)));
    if (state.commits && state.commits.length) made.append(commits(state.commits));
    if (state.retry) {
      const retry = UI.kit.button(state.retry, { 'data-act': 'retry-result' }, 'small');
      retry.addEventListener('click', () => on.retry!());
      made.append(el('div', { class: 'prr-actions' }, retry));
    }
    return made;
  }

  UI.resultBox = { box, commits, timer };
})(self);
