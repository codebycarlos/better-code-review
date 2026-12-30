// The parts of replying and of coming back to a review. No state is kept here.
// check(state, on), points(list, on).
interface PrrReplyProblem { tone?: string; text: string; prefs?: boolean }
interface PrrCheckState { running?: boolean; agent?: string; started?: number; problem?: PrrReplyProblem | null; answer?: { answer: string; why?: string | null; sha: string; old?: boolean; title?: string; description?: string; url?: string } | null; folded?: boolean }
interface PrrPoint { where: string; title: string }
interface PrrReplyPanel {
  check(state: PrrCheckState, on: { dismiss(): void; cancel(): void; again(): void; prefs?(): void }): HTMLDivElement;
  points<P extends PrrPoint>(list: P[], on: { agent?: string; setup?: () => void; copy(point: P, kind: PrrCopyKind): boolean | Promise<boolean>; status(point: P): string | null; set(point: P, status: PrrStatusName | null): Promise<boolean>; run?: ((point: P, kind: PrrCopyKind) => void) | null; busy?(point: P): boolean; addressing?: boolean; result?(point: P): HTMLElement | null }): HTMLDetailsElement;
}
interface PrrUi { replyPanel: PrrReplyPanel }

(function (root: typeof globalThis) {
  'use strict';
  const UI = (root.PRRUI = root.PRRUI || {});
  if (UI.replyPanel) return;
  const { el, icon, id, plural } = UI.kit;

  function button(label: string, at: string, run?: ((event: MouseEvent) => unknown) | null, kind?: string | null, more?: PrrAttrs) {
    const node = UI.kit.button(label, { 'data-at': at, ...more }, 'small', ...(kind ? [kind as 'primary'] : []));
    if (run) node.addEventListener('click', run);
    return node;
  }
  function problem(held: PrrReplyProblem, prefs?: () => void) {
    const root = UI.notice.build({ tone: held.tone, text: held.text }).root;
    if (UI.errors) UI.errors.link(root, held.text);
    if (held.prefs && prefs) root.append(button('Open Preferences', 'prefs', () => prefs()));
    return root;
  }
  // `code` between backticks is drawn as code
  const coded = (text: string) => text.split(/`([^`\n]+)`/).map((piece, i) => (i % 2 ? el('code', {}, piece) : piece));

  // {running, problem, answer: {answer, why, sha, old} | null, folded}
  const ANSWERS: Record<string, string> = { addressed: 'Looks addressed.', partly: 'Partly addressed.', not_addressed: 'Not addressed yet.' };
  function check(state: PrrCheckState, on: { dismiss(): void; cancel(): void; again(): void; prefs?(): void }) {
    const agent = state.agent || 'The agent';
    if (state.running) return UI.resultBox.box({ running: true, started: state.started, action: 'Check changes', words: agent + ' is checking what changed' }, { stop: on.cancel });
    const box = el('div', { class: 'prr-note prr-check', role: 'group', 'aria-label': agent + ' check of this comment' });
    const a = state.answer;
    const close = !state.running && (a || state.problem)
      ? UI.kit.button(icon('x'), { 'aria-label': 'Close', 'data-at': 'close' }, 'icon', 'small', 'quiet') : null;
    if (close) close.addEventListener('click', () => on.dismiss());
    const title = a && a.old ? 'Earlier ' + (state.agent || 'agent') + ' check' : (state.agent || 'Agent') + ' check';
    let verdict = '', body: HTMLParagraphElement[] = [];
    if (a) {
      verdict = ANSWERS[a.answer] || agent + ' could not tell.';
      body = [el('p', { class: a.old ? 'prr-muted' : null }, verdict, ...coded(a.why ? ' ' + a.why : '')),
        el('p', { class: 'prr-muted prr-help' }, 'Checked commit', a.old ? ' Commits were pushed since this check.' : '')];
      if (a.url) body.push(UI.resultBox.commits([{ hash: a.sha, title: a.title || 'Commit ' + a.sha.slice(0, 7), description: a.description, url: a.url }]) as unknown as HTMLParagraphElement);
    }
    const end = () => el('span', { class: 'prr-head-end' }, UI.kit.tip(close!, 'Close'));
    if (state.folded && verdict && !state.problem) box.append(el('div', { class: 'prr-note-head' }, el('details', {}, el('summary', {}, title + ': ' + verdict), ...body), end()));
    else if (close) box.append(el('div', { class: 'prr-note-head' }, el('div', {}, el('strong', {}, title), ...body), end()));
    if (state.problem) {
      box.append(problem(state.problem, on.prefs));
      if (!state.running) box.append(el('div', { class: 'prr-actions' }, button('Try again', 'retry', () => on.again())));
    }
    return box;
  }

  // [{ where, title }]; on.copy(point) answers true or false. on.status(point) is the point's own status, on.set saves it
  function points<P extends PrrPoint>(list: P[], on: { agent?: string; setup?: () => void; copy(point: P, kind: PrrCopyKind): boolean | Promise<boolean>; status(point: P): string | null; set(point: P, status: PrrStatusName | null): Promise<boolean>;
    run?: ((point: P, kind: PrrCopyKind) => void) | null; busy?(point: P): boolean; addressing?: boolean; result?(point: P): HTMLElement | null }) {
    const failed = el('div', {});
    const items = list.map((point) => {
      const menu = UI.agentMenu.build({ agent: on.agent || '', setup: on.setup, failed: () => failed.replaceChildren(UI.notice.build({ text: UI.notice.WORDS.copy }).root),
        rows: ([['explain', 'Explain', 'book'], ['address', 'Address', 'check'], ['check', 'Check changes', 'code-review']] as const)
          .map(([kind, label, icon]) => {
          const off = !!on.run && (!!on.busy?.(point) || (kind === 'address' && !!on.addressing));
          return { id: kind, label, icon, run: on.run ? () => on.run!(point, kind) : null, disabled: off, why: off ? (on.agent || 'The agent') + ' is already running' : null, copy: () => on.copy(point, kind) };
        }) });
      menu.button.classList.add('prr-square');
      menu.button.setAttribute('aria-label', menu.name + ', ' + point.where);
      menu.button.addEventListener('click', () => failed.replaceChildren());
      const state = (value: string | null): HTMLElement => {
        const made = UI.setStatus.build({ submitted: true, point: true, status: value }, { set: async (to) => {
          if (!(await on.set(point, to))) return;
          const next = state(to);
          made.root.replaceWith(next);
          next.querySelector<HTMLElement>('[data-act="status"]')?.focus();
        } });
        made.menu?.button.setAttribute('aria-label', made.menu.button.textContent!.trim() + ', ' + point.where);
        return made.root;
      };
      return el('li', { class: 'prr-point' }, el('div', { class: 'prr-point-words' }, el('code', {}, point.where), el('span', {}, point.title), el('span', { class: 'prr-muted prr-help' }, 'In a bot\u2019s summary')), state(on.status(point)), menu.root, on.result?.(point) || null);
    });
    return el('details', { class: 'prr-points' }, el('summary', {}, UI.kit.icon('closed'), plural(list.length, 'more point', 'more points') + ' folded inside this summary'), el('ul', {}, ...items), failed);
  }

  UI.replyPanel = { check, points };
})(self);
