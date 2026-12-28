// The side panel tour. Each step is a small live demo: the real components, holding invented data in memory. Nothing is stored or sent.
// `uses` names the builders a step draws with; tests/browser/tour.spec.ts fails when a step stops calling one.
interface PrrTourStep { title: string; body: string; note?: string; try: string; where: string; uses: string[]; draw(scene: PrrTourScene): void }
interface PrrTourScene { panel(): ShadowRoot; github(): HTMLElement; say(words: string): void; after(ms: number, run: () => void): void; stop(run: () => void): void }
interface PrrTourMounted { go(step: number): void; destroy(): void }
interface PrrUi { tour: { STEPS: PrrTourStep[]; mount(parent: HTMLElement, on: { end(): void; start?: number }): PrrTourMounted } }

(function () {
  'use strict';
  const UI = self.PRRUI;
  const { el } = UI.kit;
  const none = () => {};

  const card = (pr: number, title: string, more?: object) => ({ owner: 'acme', repo: 'widgets', pr: String(pr), title, pending: 0, improve: 0, ready: 0, notes: 0, drafts: 0, ...more }) as unknown as PrrSeenCard;
  const row = (pr: number, title: string, author: string, reason = '') => ({ owner: 'acme', repo: 'widgets', pr, title, author, reason });
  const TITLE = 'Keep the cart total right';
  const BODY = '`find` returns nothing when the item has left the cart, and the next line reads its price.';
  const CONVENTION = { title: 'Check a result before using it', text: 'A lookup that can find nothing is checked before its result is read.' };
  const SUMMARY = 'The total can be wrong when an item leaves the cart. Three comments, all on the cart.';
  const NAMES = ['Comment on src/cart/total.ts, line 12', 'Comment on src/cart/total.ts, line 18', 'Comment on src/cart/total.ts, line 22'];
  const WORDS = [BODY, 'A negative quantity lowers the total.', 'Delivery is added here and again in the summary.'];
  const LINES: [number, string][] = [[12, 'return item.price + delivery;'], [18, 'total += item.price * item.quantity;'], [22, 'return total + delivery;']];

  // the side panel's own two lists, over made-up cards that can be opened, removed and put back
  function lists(scene: PrrTourScene, start: PrrSeenCard[], rows: unknown[][]) {
    const root = scene.panel();
    const top = el('div', { id: 'reviews' });
    const under = el('div', { id: 'inbox' });
    root.append(el('div', { class: 'prr-main tour-panel' }, top, under));
    let cards = start.slice(), url = '', reviews: { redraw(): void } | null = null;
    const open = (to: string) => {
      // the inbox is a real page, so it opens; the made-up pull requests do not exist, so they are only described
      if (to === self.PRR_INBOX.PAGE) {
        window.open(to, '_blank', 'noopener');
        scene.say('GitHub\'s inbox opened in a new tab.');
        return;
      }
      url = to;
      const pr = /pull\/(\d+)/.exec(to);
      scene.say('On GitHub this opens pull request #' + pr![1] + '.');
      reviews!.redraw();
    };
    const inbox = UI.inbox.mount(under, {
      open,
      read: () => Promise.resolve({ state: 'ok', at: Date.now(), waitUntil: 0, sections: rows.map((list) => ({ rows: list })) } as unknown as PrrInboxResult),
      changed: () => { if (reviews) reviews.redraw(); }
    });
    reviews = UI.reviews.mount(top, {
      open, inbox, currentUrl: async () => url, load: async () => cards,
      remove: async (gone: PrrSeenCard) => { cards = cards.filter((one) => one.pr !== gone.pr); },
      restore: async (back: PrrSeenCard) => { cards = cards.concat(back); }
    } as unknown as Parameters<typeof UI.reviews.mount>[1]);
    inbox.load(false);
  }

  // A stand-in for the parts of GitHub's page around our controls; the styles are all the tour's own
  const page = (scene: PrrTourScene, tab: 'Conversation' | 'Files changed', ...children: Node[]) => pageBy(scene, 'sam-k wants', tab, ...children);
  function pageBy(scene: PrrTourScene, who: string, tab: 'Conversation' | 'Files changed', ...children: Node[]) {
    const tabs = ['Conversation 1', 'Files changed 2'].map((name) => el('span', { class: 'tour-tab' + (name.startsWith(tab) ? ' tour-tab-on' : '') }, name));
    scene.github().append(el('p', { class: 'tour-pr' }, TITLE + ' #42'), el('p', { class: 'tour-muted' }, who + ' to merge 2 commits into main'),
      el('div', { class: 'tour-tabs' }, ...tabs), ...children);
  }

  // the comment's words as GitHub shows them, with `code` as code
  const words = (text: string) => el('p', { class: 'tour-body' }, ...text.split('`').map((part, i) => (i % 2 ? el('code', {}, part) : part)));

  const shadowed = (className: string, ...children: Node[]) => {
    const host = el('div', { class: className });
    const root = host.attachShadow({ mode: 'open' });
    root.append(el('style', {}, UI.styles + ':host > :not(style) ~ :not(style) { margin-top: var(--base-size-8, 8px); }'), ...children);
    return host;
  };

  const KEYWORDS = 'const let var function return if else for while of in new class def import from export await async try catch except raise throw end do type interface extends yield'.split(' ');
  // One group for each kind of token, in the order of KINDS
  const TOKEN = new RegExp([
    /(\/\/.*$|#\s.*$|\/\*.*?\*\/)/.source,
    /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)/.source,
    '\\b(' + KEYWORDS.join('|') + ')\\b',
    /\b(true|false|null|undefined|None|True|False|nil|\d+(?:\.\d+)?)\b/.source,
    /\b([A-Za-z_]\w*)(?=\()/.source
  ].join('|'), 'g');
  const KINDS = ['com', 'str', 'kw', 'con', 'fn'];
  function colours(text: string) {
    const out: (Node | string)[] = [];
    let at = 0;
    for (const hit of text.matchAll(TOKEN)) {
      const kind = KINDS[hit.slice(1).findIndex((g) => g !== undefined)];
      out.push(text.slice(at, hit.index), el('span', { class: kind }, hit[0]));
      at = hit.index! + hit[0].length;
    }
    out.push(text.slice(at));
    return out;
  }

  // a line of Files changed, coloured as GitHub colours it; an added one has its background and its plus sign
  const diffLine = (num: number, text: string, added = false) => el('div', { class: 'tour-line' + (added ? ' tour-added' : '') },
    el('span', { class: 'tour-num' }, String(num)), el('span', { class: 'tour-mark' }, added ? '+' : ' '), el('code', {}, ...colours(text)));

  // what the step on screen has to stop before the next one is drawn
  const drawn: (() => void)[] = [];

  // one comment with its own buttons, pending or (submitted) on your own pull request; choosing a status or a note redraws it from what is held here
  function comment(scene: PrrTourScene, state: { status: string | null; open: boolean; note: string; writing: boolean }, body = BODY, place = '', changed: () => void = none, submitted = false) {
    const slot = el('div', {});
    const copy = (kind: string) => navigator.clipboard.writeText('Example prompt (' + kind + '): ' + body).then(() => { scene.say('An example prompt is on your clipboard.'); return true; });
    function draw(focus = '') {
      const data = (submitted ? { kind: 'waiting', submitted, canResolve: true, resolved: state.status === 'resolved', status: state.status, ownPullRequest: true, place }
        : { kind: 'pending', aiReview: true, convention: CONVENTION, conventionClosed: !state.open, status: state.status, ownPullRequest: false, place }) as unknown as PrrCommentData;
      const set = (value: string | null) => { state.status = value; draw('[data-act="status"]'); changed(); };
      const on = { copy, set, unresolve: set, resolve: () => { set('resolved'); scene.say('On GitHub this resolves the conversation for everyone.'); } } as unknown as PrrCommentOn;
      const convention = submitted ? null : UI.commentBlock.convention(data, { conventionToggled: (closed) => { state.open = !closed; } });
      const foot = UI.commentBlock.footer(data, on)!;
      const parts: (Node | null)[] = [convention as Node | null, foot.root];
      if (state.writing) {
        const box = UI.privateNote.build({ text: state.note } as PrrNoteData, {
          save: (text: string) => { state.note = text; state.writing = false; draw('[data-act="note"]'); return true; },
          close: () => { state.writing = false; draw('.tour-more'); },
          cancel: () => { state.writing = false; draw('.tour-more'); }
        } as unknown as PrrNoteOn) as unknown as { root?: Node } & Node;
        parts.push(box.root ?? box);
      } else if (state.note) {
        const line = UI.privateNote.line({ text: state.note } as PrrNoteData, { edit: () => write() }) as unknown as { root?: Node } & Node;
        parts.push(line.root ?? line);
      }
      const more = UI.menu.build({ kind: 'icon', icon: 'kebab', name: 'Comment options', groups: [{ items: [{ label: state.note ? 'Edit private note' : 'Add private note', onSelect: () => write() }] }] });
      more.button.classList.add('tour-more');
      const host = shadowed('prr-block', el('div', { style: 'display:flex;justify-content:space-between;align-items:center' }, el('strong', {}, 'jo-lee'), more.root), words(body), ...parts.filter(Boolean) as Node[]);
      slot.replaceChildren(host);
      const to = focus && (focus === '[data-act="status"]' ? foot.status!.menu!.button : host.shadowRoot!.querySelector<HTMLElement>(focus));
      if (to) UI.kit.returnFocus(to);
    }
    const write = () => { state.writing = true; draw('textarea'); };
    draw();
    return el('div', { class: 'tour-comment' }, slot);
  }
  const fresh = () => ({ status: null as string | null, open: false, note: '', writing: false });

  function oneComment(scene: PrrTourScene) {
    page(scene, 'Files changed', el('p', { class: 'tour-file' }, 'src/cart/total.ts'),
      diffLine(11, 'const item = find(cart, id);'), diffLine(12, 'return item.price + delivery;', true), comment(scene, fresh()));
  }

  const REVIEW = { id: 'r1', head_sha: 'a1b2c3d4e5', created_at: '2026-01-05T10:00:00Z', decision: 'Request changes', rules: 12, findings: 3, matches_head: true };
  // a helper that lives in this page: a run started here finishes on its own after a few checks, and can be stopped
  function reviewer(scene: PrrTourScene) {
    const slot = el('div', { class: 'tour-reviewers' });
    page(scene, 'Conversation', el('p', {}, 'The total no longer includes items that have left the cart, and delivery is added once.'), el('p', { class: 'tour-heading' }, 'Reviewers'), slot);
    let done = -1, review: typeof REVIEW | null = null, started = '';
    const call = async (op: string) => {
      if (op === 'start_review') { done = 0; review = null; started = new Date().toISOString().slice(0, 19) + 'Z'; return { ok: true, started: true }; }
      if (op === 'cancel_review') { done = -1; return { ok: true, cancelled: true }; }
      if (op === 'github_info') return { ok: true, state: 'OPEN', login: 'jo-lee' };
      if (op === 'pending_comments') return { ok: true, total: 3 };
      if (op !== 'review_status') return { ok: true };
      if (done >= 0 && (done += 2) > 12) { done = -1; review = REVIEW; }
      return { ok: true, ai: 'ready', commands: 'ok', review, last: started && done < 0 ? { started_at: started } : undefined,
        running: done < 0 ? undefined : { stage: 'Checking the conventions', done, of: 12, quiet_seconds: 1, can_stop: true } };
    };
    // the row's links lead to pages of the made-up pull request
    const open = (to: string) => scene.say('On GitHub this opens ' + (to.includes('/checks') ? 'the Checks tab' : 'Files changed') + ' of pull request #42.');
    const mounted = UI.reviewerRow.mount(slot, { open, pr: { owner: 'acme', repo: 'widgets', pr: 42 }, pageUser: 'jo-lee', head: REVIEW.head_sha, pollMs: 700, call: call as unknown as (op: string) => Promise<PrrRowReply> });
    scene.stop(() => mounted.destroy());
  }

  // the tracker over its comments: your pending ones, or (respond) the ones to address on your own pull request
  function strip(scene: PrrTourScene, respond = false) {
    const states = [fresh(), fresh(), fresh()];
    states[0].status = respond ? 'addressed' : 'ready';
    let at = 1;
    const data = (): PrrTrackerData => ({ mode: 'comments', files: null, size: 'small', comments: { set: respond ? 'address' : 'pending', at,
      items: states.map((one, i) => ({ author: respond ? 'jo-lee' : 'you', text: WORDS[i], path: 'src/cart/total.ts', line: LINES[i][0], status: (one.status || (respond ? 'open' : null)) as PrrTrackStatus | null })) } });
    const holder = el('div', {});
    const built = UI.tracker.build(data(), {
      go: (index, { from }) => {
        at = index;
        draw();
        if (from === 'arrow') return;
        const found = holder.querySelector<HTMLElement>('.tour-comment')!;
        found.tabIndex = -1;
        found.focus({ preventScroll: true });
        found.scrollIntoView({ block: 'nearest' });
        scene.say('On GitHub this scrolls to the comment.');
      }, mode: none
    });
    function draw() {
      built.update(data());
      const shown = comment(scene, states[at], WORDS[at], NAMES[at], () => built.update(data()), respond);
      holder.replaceChildren(el('p', { class: 'tour-file' }, 'src/cart/total.ts'), diffLine(...LINES[at], true), shown);
    }
    pageBy(scene, respond ? 'You want' : 'sam-k wants', 'Files changed', shadowed('tour-tracker', built.root), holder);
    draw();
  }

  function submit(scene: PrrTourScene) {
    const help = UI.submitCheck.help({ own: false });
    const box = el('textarea', { class: 'tour-text', rows: '4', 'aria-label': 'Review summary' });
    help.press.addEventListener('click', () => { box.value = SUMMARY; help.status.textContent = 'Inserted. Nothing was submitted.'; });
    help.copy.addEventListener('click', () => { navigator.clipboard.writeText(SUMMARY).then(() => { help.status.textContent = 'Copied.'; }); });
    const radio = (name: string, on: boolean) => el('label', { class: 'tour-radio' }, el('input', { type: 'radio', name: 'tour-verdict', checked: on ? '' : null }), name);
    const send = el('button', { type: 'button', class: 'tour-control tour-main' }, 'Submit review');
    const dialog = el('div', { class: 'tour-dialog' }, el('p', { class: 'tour-heading' }, 'Finish your review'), shadowed('tour-block tour-help-row', help.root), box,
      radio('Comment', false), radio('Approve', false), radio('Request changes', true),
      el('div', { class: 'tour-actions' }, el('span', { class: 'tour-muted' }, '3 pending comments'), send));
    send.addEventListener('click', () => {
      scene.say('Submitted in this example only. Pull request #42 has left your list.');
      const host = (dialog.getRootNode() as ShadowRoot).host;
      host.remove();
      lists(scene, [], [OTHERS, CONFLICT, []]);
    });
    page(scene, 'Files changed', dialog);
  }

  const UNFINISHED = [card(44, 'Show a note with each order', { notes: 2 })];
  const OTHERS = [row(48, 'Show prices with two decimals', 'alex-r')];
  const CONFLICT = [row(39, 'Round the delivery cost', 'jo-lee', 'Merge conflicts')];
  const FILES = 'On GitHub, Files changed';

  const STEPS: PrrTourStep[] = [
    {
      title: 'Find your next review', body: 'The side panel lists your unfinished reviews, then the pull requests that need you, so you can pick up where you left off.', note: 'A short tour of the tools added to GitHub pull requests. They need no helper unless a step says so.',
      try: 'Open a pull request, or remove one from your unfinished reviews and undo it.', where: 'This side panel', uses: ['reviews.mount', 'inbox.mount'],
      draw: (s) => lists(s, UNFINISHED, [[row(42, TITLE, 'sam-k'), ...OTHERS], CONFLICT, []])
    },
    {
      title: 'Run an AI review', body: 'When you review, an AI review can read the pull request and add comments to your pending review. They stay pending until you submit.', note: 'Optional. Needs an AI program you connect in Preferences.',
      try: 'Press Run AI review and confirm. It can be stopped while it runs.', where: 'On GitHub, Conversation, under Reviewers', uses: ['reviewerRow.mount'],
      draw: reviewer
    },
    {
      title: 'Check each comment', body: 'Copy a prompt to address a comment, and mark it Needs work or Ready. A comment from an AI review also shows the convention behind it.',
      try: 'Open the convention, copy a prompt, then set a status.', where: FILES, uses: ['commentBlock.convention', 'commentBlock.footer'],
      draw: oneComment
    },
    {
      title: 'Keep a private note', body: 'A private note is a reminder on a comment. It stays in this browser and is never sent to GitHub.',
      try: 'Open Comment options, add a note and save it.', where: FILES, uses: ['commentBlock.footer', 'privateNote.build', 'privateNote.line'],
      draw: oneComment
    },
    {
      title: 'Work through the rest', body: 'The progress bar fills as you mark comments Ready, and its arrows take you from one to the next.',
      try: 'Move between the comments and set their statuses.', where: FILES, uses: ['tracker.build', 'commentBlock.footer'],
      draw: (s) => strip(s)
    },
    {
      title: 'Submit when you are ready', body: 'After an AI review, you can insert its summary when you submit. After you submit, the pull request leaves your list.',
      try: 'Insert the summary, then submit this example review.', where: 'On GitHub, Submit review', uses: ['submitCheck.help'],
      draw: submit
    },
    {
      title: 'Respond to a review', body: 'On your own pull request, mark each comment Addressed, which is private to you, or Resolved, which everyone sees on GitHub.',
      note: 'Here the progress bar needs the helper. To start, open a pull request on GitHub. Replay this from Preferences at any time.',
      try: 'Copy a prompt, then set a status.', where: FILES, uses: ['tracker.build', 'commentBlock.footer'],
      draw: (s) => strip(s, true)
    }
  ];

  function mount(parent: HTMLElement, on: { end(): void; start?: number }): PrrTourMounted {
    // the reviewer row's menu has a shadow root of its own, which the pointer and the test look into
    if (self.PRR) self.PRR.config.shadowMode = 'open';
    let at = 0;

    const count = el('span', { class: 'tour-muted' });
    const skip = el('button', { type: 'button', class: 'tour-control tour-link' }, 'Skip tour');
    const heading = el('h2', { class: 'tour-title', tabindex: '-1' });
    const body = el('p', { class: 'tour-lead' });
    const small = el('p', { class: 'tour-muted' });
    const hint = el('p', { class: 'tour-try' });
    const where = el('p', { class: 'tour-muted tour-where' });
    const stage = el('div', { class: 'tour-stage', role: 'group', 'aria-label': 'Example' });
    const said = el('p', { class: 'tour-said', role: 'status' });
    const reset = el('button', { type: 'button', class: 'tour-control' }, 'Reset');
    const bar = el('div', { class: 'tour-bar' }, el('span', { class: 'tour-muted' }, 'Example data. Nothing is saved or sent.'), reset);
    const back = el('button', { type: 'button', class: 'tour-control' }, 'Back');
    const next = el('button', { type: 'button', class: 'tour-control tour-main' });
    const root = el('section', { class: 'tour', 'aria-label': 'Tour' }, el('div', { class: 'tour-top' }, count, skip), heading, body, small, hint, where, bar,
      el('hr', { class: 'tour-divider' }), el('div', { class: 'tour-box' }, stage), said, el('div', { class: 'tour-foot' }, back, next));
    parent.replaceChildren(root);

    const clear = () => { drawn.splice(0).forEach((stop) => stop()); };
    function surface(className: string, styles: Node[]) {
      const host = el('div', { class: 'tour-scene' });
      const shadow = host.attachShadow({ mode: 'open' });
      const inside = el('div', { class: className });
      shadow.append(...styles, inside);
      stage.append(host);
      return { shadow, inside };
    }
    // the panel's own style sheets; the tour's alone for the GitHub stand-in, whose classes the panel's would restyle
    const sheets = (only: string) => Array.from(document.querySelectorAll(only)).map((node) => node.cloneNode(true));
    const scene: PrrTourScene = {
      panel: () => surface('tour-surface', sheets('link[rel="stylesheet"], style')).shadow,
      github: () => surface('tour-surface tour-github', sheets('link[href$="tour.css"], style[data-prr-tour-css]')).inside,
      say: (words) => { said.textContent = words; said.scrollIntoView({ block: 'nearest' }); },
      after: (ms, run) => { const timer = window.setTimeout(run, ms); drawn.push(() => clearTimeout(timer)); },
      stop: (run) => { drawn.push(run); }
    };

    function show() {
      const step = STEPS[at];
      clear();
      stage.replaceChildren();
      said.textContent = '';
      try {
        step.draw(scene);
        // the reviewer row adds its style sheet to the document as it is mounted
        const row = document.getElementById('prr-rr-style');
        if (row) stage.firstElementChild?.shadowRoot?.append(row.cloneNode(true));
      } catch (error) {
        console.error(error);
        stage.replaceChildren(el('p', { class: 'tour-muted', 'data-failed': '' }, 'This example could not be drawn.'));
      }
    }

    function go(to: number) {
      at = Math.max(0, Math.min(STEPS.length - 1, to));
      const step = STEPS[at];
      count.textContent = 'Step ' + (at + 1) + ' of ' + STEPS.length;
      heading.textContent = step.title;
      heading.setAttribute('aria-label', 'Step ' + (at + 1) + ' of ' + STEPS.length + ': ' + step.title);
      body.textContent = step.body;
      small.textContent = step.note ?? '';
      small.hidden = !step.note;
      hint.textContent = 'Try it: ' + step.try;
      where.textContent = step.where;
      back.hidden = at === 0;
      skip.hidden = at === STEPS.length - 1;
      next.textContent = at === STEPS.length - 1 ? 'Done' : 'Next';
      show();
      heading.focus();
    }

    // no link to a made-up page goes anywhere: the components' own handlers have already had the click. The inbox is real.
    const stay = (event: Event) => { if (event.composedPath().some((node) => node instanceof HTMLAnchorElement && node.href !== self.PRR_INBOX.PAGE)) event.preventDefault(); };
    stage.addEventListener('click', stay);
    stage.addEventListener('auxclick', stay);
    reset.addEventListener('click', show);
    back.addEventListener('click', () => go(at - 1));
    next.addEventListener('click', () => (at === STEPS.length - 1 ? on.end() : go(at + 1)));
    skip.addEventListener('click', () => on.end());
    // Escape inside an example closes what is open there, not the tour
    root.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !event.defaultPrevented && !event.composedPath().includes(stage)) on.end(); });
    go(on.start ?? 0);
    return { go, destroy() { clear(); root.remove(); } };
  }

  UI.tour = { STEPS, mount };
})();
