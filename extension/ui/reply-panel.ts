// The parts of replying and of coming back to a review. No state is kept here.
// draft(state, on), check(state, on), points(list, on). `on.send(event)` gets the press itself, so that only a real one sends.
interface PrrReplyProblem { tone?: string; text: string; retry?: string | null; prefs?: boolean }
interface PrrReplyAi { view: string; proof: { sha: string; path: string; start?: number | null; url?: string | null }[]; why?: string | null; note?: string | null }
interface PrrDraftState {
  running?: boolean;
  improving?: boolean;
  undo?: unknown;
  text?: string | null;
  ai?: PrrReplyAi | null;
  problem?: PrrReplyProblem | null;
  sending?: boolean;
  sent?: { message?: string | null; url?: string | null } | null;
  canDraft?: boolean;
  canImprove?: boolean;
  ran?: boolean;
}
interface PrrDraftOn {
  dismiss(): void;
  cancel(): void;
  send(event: MouseEvent, button: HTMLButtonElement): void;
  text(value: string): void;
  remove(): void;
  improve(): void;
  again(): void;
  undo(): void;
  prefs?(): void;
}
interface PrrCheckState { running?: boolean; agent?: string; started?: number; problem?: PrrReplyProblem | null; answer?: { answer: string; why?: string | null; sha: string; old?: boolean; title?: string; url?: string } | null; folded?: boolean }
interface PrrPoint { where: string; title: string }
type PrrKeptField = (HTMLInputElement | HTMLTextAreaElement) & { prrOwner?: unknown; prrBuilt?: string };
interface PrrReplyPanel {
  keep(old: Element, fresh: Element, owner: unknown, changed: (was: PrrKeptField, field: PrrKeptField) => unknown): void;
  draft(state: PrrDraftState, on: PrrDraftOn): HTMLDivElement;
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
  const working = (words: string, on: { cancel(): void }) => el('div', { class: 'prr-working' }, el('span', { class: 'prr-spinner', 'aria-hidden': 'true' }), el('span', {}, words), button('Stop', 'cancel', () => on.cancel()));
  function problem(held: PrrReplyProblem, prefs?: () => void) {
    const root = UI.notice.build({ tone: held.tone, text: held.text }).root;
    if (UI.errors) UI.errors.link(root, held.text);
    if (held.prefs && prefs) root.append(button('Open Preferences', 'prefs', () => prefs()));
    return root;
  }
  const link = (href: string, text: string) => el('a', { href, target: '_blank', rel: 'noopener noreferrer' }, text);

  const VIEWS: Record<string, string> = { agrees: 'The agent agrees with this comment.', disagrees: 'The agent disagrees with this comment.', unsure: 'The agent is not sure about this comment.' };
  function proofLine(ai: PrrReplyAi) {
    const line = el('p', { class: 'prr-answer' }, ai.view === '' ? '' : VIEWS[ai.view] || VIEWS.unsure);
    if (ai.proof.length) {
      line.append(' See: ');
      ai.proof.forEach((p, i) => {
        if (i) line.append(', ');
        const words = p.sha.slice(0, 7) + ', ' + p.path + (p.start ? ' line ' + p.start : '');
        line.append(p.url ? link(p.url, words) : words);
      });
    }
    return line;
  }

  // `code` between backticks is drawn as code
  const coded = (text: string) => text.split(/`([^`\n]+)`/).map((piece, i) => (i % 2 ? el('code', {}, piece) : piece));

  // {running, improving, undo, text, ai: {view, proof, why, note} | null, problem, sending, sent: {message, url} | null, canDraft}
  function draft(state: PrrDraftState, on: PrrDraftOn) {
    const titleId = id('prr-reply'), noteId = id('prr-reply');
    const box = el('div', { class: 'prr-note prr-ai prr-reply' + (state.sent ? ' prr-reply-sent' : ''), role: 'group', 'aria-labelledby': titleId });
    const close = UI.kit.button(icon('x'), { 'aria-label': state.sent ? 'Close' : 'Close draft', 'data-at': 'close' }, 'icon', 'small', 'quiet');
    UI.kit.off(close, !!state.sending);
    close.addEventListener('click', () => on.dismiss());
    if (state.sent) {
      box.append(el('div', { class: 'prr-note-head' }, el('strong', { id: titleId }, 'Reply'), el('span', { class: 'prr-head-end' }, UI.kit.tip(close, state.sent ? 'Close' : 'Close draft. Your draft is kept.'))));
      box.append(el('p', { class: 'prr-answer' }, state.sent.message || 'Reply sent.', ' ', state.sent.url ? link(state.sent.url, 'See your reply') : null));
      return box;
    }
    box.append(el('div', { class: 'prr-note-head' }, el('span', { class: 'prr-head-words' }, el('strong', { id: titleId }, 'Draft reply'), el('span', { class: 'prr-muted', id: noteId }, 'Not sent until you press Reply')), el('span', { class: 'prr-head-end' }, UI.kit.tip(close, state.sent ? 'Close' : 'Close draft. Your draft is kept.'))));
    if (state.running) {
      box.append(working(state.improving ? 'The agent is improving your reply' : 'The agent is drafting a reply', on));
      if (!state.text) return box;
    }
    if (state.ai) {
      if (state.ai.view !== '' || state.ai.proof.length) box.append(proofLine(state.ai));
      if (state.ai.why) box.append(el('p', { class: 'prr-muted' }, ...coded(state.ai.why)));
      if (state.ai.note && state.ai.note !== state.ai.why) box.append(el('p', { class: 'prr-muted' }, ...coded('Note from the agent: ' + state.ai.note)));
    }
    if (state.problem) box.append(problem(state.problem, on.prefs));
    const area = UI.textbox.build({ labelledby: titleId, describedby: noteId, placeholder: state.canDraft ? 'Write your reply, or notes for the agent.' : 'Write your reply', value: state.text || '' });
    area.field.dataset.at = 'text';
    const off = () => !!state.sending || !area.field.value.trim();
    const send = button(state.sending ? 'Sending' : 'Reply', 'send', (event) => on.send(event, send), 'primary');
    UI.kit.off(send, off());
    area.field.addEventListener('input', () => on.text(area.field.value));
    // on the box, so that it still works for a field kept from the last drawing
    box.addEventListener('input', (event) => { UI.kit.off(send, !!state.sending || !(event.target as HTMLTextAreaElement).value.trim()); });
    if (state.sending || state.improving) area.field.readOnly = true;
    box.append(area.root);
    const idle = state.canDraft && !state.running;
    const busy = { 'aria-disabled': state.sending ? 'true' : null };
    const remove = !state.running && (state.text || state.ai) ? button('Delete draft', 'remove', () => on.remove(), null, Object.assign({}, busy)) : null;
    if (remove) remove.classList.add('prr-remove');
    const retry = state.problem ? state.problem.retry : null;
    const improve = idle && state.canImprove ? button(retry === 'improve' ? 'Try again' : 'Reword', 'improve', () => on.improve(), null, { 'aria-disabled': off() ? 'true' : null }) : null;
    if (improve) box.addEventListener('input', (event) => { UI.kit.off(improve, !!state.sending || !(event.target as HTMLTextAreaElement).value.trim()); });
    const drafting = state.ran ? 'Draft again' : 'Draft reply';
    const draftWords = (value: string) => (retry === 'draft' ? 'Try again' : drafting + (value.trim() ? '' : ''));
    const again = idle ? button(draftWords(state.text || ''), 'again', () => on.again(), null, busy) : null;
    if (again) box.addEventListener('input', (event) => { again.textContent = draftWords((event.target as HTMLTextAreaElement).value); });
    box.append(el('div', { class: 'prr-actions' }, remove, state.undo != null && !state.running ? button('Undo', 'undo', () => on.undo(), null, busy) : null, improve, again, send));
    return box;
  }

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
        el('p', { class: 'prr-muted prr-help' }, 'Checked commit ' + a.sha.slice(0, 7) + '.', a.old ? ' Commits were pushed since this check.' : '')];
      if (a.url) body.push(UI.resultBox.commits([{ hash: a.sha, title: a.title || 'Commit ' + a.sha.slice(0, 7), url: a.url }]) as unknown as HTMLParagraphElement);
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

  // The field being typed in stays the same element from one drawing to the next, so the cursor does not move.
  // `fresh` is the drawing about to be shown; `changed` says that its text is new and replaces what is in the field.
  function keep(old: Element, fresh: Element, owner: unknown, changed: (was: PrrKeptField, field: PrrKeptField) => unknown) {
    const by = (field: HTMLElement) => field.dataset.at;
    const had = new Map<string | undefined, PrrKeptField>();
    old.querySelectorAll<PrrKeptField>('input, textarea').forEach((field) => had.set(by(field), field));
    fresh.querySelectorAll<PrrKeptField>('input, textarea').forEach((field) => {
      const was = had.get(by(field));
      field.prrOwner = owner;
      field.prrBuilt = field.value;
      if (!was || was.prrOwner !== owner) return;
      if (changed(was, field)) was.value = field.value;
      was.prrBuilt = field.prrBuilt;
      was.readOnly = field.readOnly;
      was.placeholder = field.placeholder;
      // a text box moves whole: its Write and Preview tabs belong to the old field
      const editor = was.closest('.prr-editor');
      const label = field.getAttribute('aria-labelledby');
      if (label) was.setAttribute('aria-labelledby', label);
      const note = field.getAttribute('aria-describedby');
      if (note) was.setAttribute('aria-describedby', note);
      if (editor) field.closest('.prr-editor')!.replaceWith(editor);
      else field.replaceWith(was);
    });
  }

  UI.replyPanel = { draft, check, points, keep };
})(self);
