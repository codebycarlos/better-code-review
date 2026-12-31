// The tour. Each step is a small live demo: the real components, holding invented data in memory. Nothing is stored or sent.
// `uses` names the builders a step draws with; they are listed so the stories can be checked against them.
// `turn` is the one thing to try, with the buttons to press between **stars**; `done` is what is said when it is done
interface PrrTourStep { title: string; body: string; turn: string; done: string; uses: string[]; draw(scene: PrrTourScene): void }
interface PrrTourScene { panel(): ShadowRoot; github(): HTMLElement; say(words: string): void; after(ms: number, run: () => void): () => void; stop(run: () => void): void; done(): void; point(find: () => Element | null | undefined): void }
interface PrrTourMounted { go(step: number): void; destroy(): void }
interface PrrUi { tour: { STEPS: PrrTourStep[]; mount(parent: HTMLElement, on: { end(): void; start?: number }): PrrTourMounted } }

(function () {
  'use strict';
  const UI = self.PRRUI;
  const { el } = UI.kit;
  const none = () => {};

  const card = (pr: number, title: string, more?: object) => ({ owner: 'acme', repo: 'widgets', pr: String(pr), title, pending: 0, improve: 0, ready: 0, ...more }) as unknown as PrrSeenCard;
  const row = (pr: number, title: string, author: string, reason = '') => ({ owner: 'acme', repo: 'widgets', pr, title, author, reason });
  const TITLE = 'Keep the cart total right';
  const BODY = '`find` returns nothing when the item has left the cart, and the next line reads its price.';
  const NAMES = ['Comment on src/cart/total.ts, line 12', 'Comment on src/cart/total.ts, line 18', 'Comment on src/cart/total.ts, line 22'];
  const WORDS = [BODY, 'A negative quantity lowers the total.', 'Delivery is added here and again in the summary.'];
  const LINES: [number, string][] = [[12, 'return item.price + delivery;'], [18, 'total += item.price * item.quantity;'], [22, 'return total + delivery;']];
  const AGENT = 'Claude';
  const REWORDED = 'When the item has left the cart, `find` returns nothing and reading its price throws. Could we return early?';
  const CONVENTIONS = [
    { title: 'Check a lookup before reading from it', text: 'A lookup can return nothing. Return early when it does.' },
    { title: 'Reject quantities below zero', text: 'Validate numbers where they enter the cart.' },
    { title: 'Add each charge in one place', text: 'Work out delivery once, in the summary.' }
  ];

  // every element under a node, the insides of shadow roots too
  function deep(root: ParentNode, out: Element[] = []) {
    for (const node of root.querySelectorAll('*')) { out.push(node); if (node.shadowRoot) deep(node.shadowRoot, out); }
    return out;
  }
  // the last one on screen that matches: a dialog or an open menu comes after what opened it
  const shown = (selector: string, words?: string) => deep(document.body).filter((node) => node.matches(selector) && node.checkVisibility() && (!words || node.textContent!.trim().startsWith(words))).pop();
  const agentRow = (id: string) => shown('.prr-agent-run[data-item="' + id + '"]') ?? shown('.prr-agent-button');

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
      scene.done();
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
    root.append(el('style', {}, UI.styles + ':host > :not(style) ~ :not(style) { margin-top: var(--base-size-8, 8px); }'
      + '.tour-acts { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: var(--base-size-8, 8px); margin-top: var(--base-size-8, 8px); }'
      + '.tour-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--base-size-8, 8px); }'), ...children);
    UI.liftTips(root);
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

  interface State { status: string | null; body: string; under: HTMLElement; cancel?: () => void; draw?: () => void }
  interface Show { place?: string; submitted?: boolean; number?: number; convention?: { title: string; text: string }; changed?: () => void; edited?: () => void; addressed?: () => void }
  const fresh = (body = BODY, status: string | null = null): State => ({ status, body, under: el('div', { class: 'tour-under' }) });
  const put = (state: State, node: Node) => state.under.replaceChildren(shadowed('tour-block', node as HTMLElement));
  const commit = () => ({ hash: '9f3c2ab', title: 'Return early when the item has gone', url: 'https://github.com/acme/widgets/commit/9f3c2ab' });

  // the agent at work for a moment, then what it did; Stop leaves everything as it was
  function work(scene: PrrTourScene, state: State, action: string, doing: string, then: () => void, ms = 1600) {
    state.cancel?.();
    const box = UI.resultBox.box({ running: true, started: Date.now(), action, words: AGENT + ' is ' + doing }, { stop: () => { state.cancel!(); put(state, UI.resultBox.box({ tone: 'info', title: 'Stopped. Nothing changed' }, {})); } });
    put(state, box);
    state.cancel = scene.after(ms, then);
  }

  // what the agent saved in your pending review
  const draftReply = (state: State, text: string) => put(state, UI.resultBox.box({ tone: 'info', title: 'Saved as a pending reply', sub: 'only visible to you until you submit', text }, { dismiss: () => state.under.replaceChildren() }));

  // one comment with its own buttons, pending or (submitted) on your own pull request; choosing a status redraws it from what is held here
  function comment(scene: PrrTourScene, state: State, show: Show = {}) {
    const { place = '', submitted = false, changed = none } = show;
    const slot = el('div', {});
    const copy = (kind: string) => navigator.clipboard.writeText('Example prompt (' + kind + '): ' + state.body).then(() => { scene.say('An example prompt is on your clipboard.'); return true; });
    function draw(focus = '') {
      const data = { ...(submitted ? { kind: 'waiting', submitted, canResolve: true, resolved: state.status === 'resolved', status: state.status, ownPullRequest: true, canAgent: true, check: true, draft: true }
        : { kind: 'pending', status: state.status, ownPullRequest: false, improve: true }), agent: AGENT, place, number: show.number, aiReview: !!show.convention, convention: show.convention } as unknown as PrrCommentData;
      const set = (value: string | null) => { state.status = value; draw('[data-act="status"]'); changed(); };
      const words_ = words(state.body);
      const edit = () => work(scene, state, 'Edit', 'editing this', () => {
        const was = state.body;
        state.body = REWORDED;
        state.draw!();
        put(state, UI.resultBox.box({ tone: 'done', title: 'Edited', undo: true }, { undo: () => { state.body = was; state.draw!(); state.under.replaceChildren(); } }));
        show.edited?.();
      });
      const address = () => work(scene, state, 'Address', 'addressing this', () => {
        state.status = 'addressed';
        state.draw!();
        put(state, UI.resultBox.box({ tone: 'done', title: 'Addressed', commits: [commit()] }, { dismiss: () => state.under.replaceChildren() }));
        changed();
        show.addressed?.();
      }, 2000);
      const on = {
        copy, set, unresolve: set, resolve: () => { set('resolved'); scene.say('On GitHub this resolves the conversation for everyone.'); },
        improve: edit, address,
        explain: () => work(scene, state, 'Explain', 'explaining this', () => put(state, UI.resultBox.box({ tone: 'info', title: 'Explanation', sub: 'only visible to you', text: '`find` gives back `undefined` for an item that has gone, so `item.price` throws. An early `return` avoids it.' }, { dismiss: () => state.under.replaceChildren() }))),
        check: () => work(scene, state, 'Check changes', 'checking what changed', () => put(state, UI.resultBox.box({ tone: 'info', title: AGENT + ' check', verdict: 'Looks addressed.', text: 'The new line returns early.', small: 'Checked commit', commits: [commit()] }, { dismiss: () => state.under.replaceChildren() }))),
        draft: () => work(scene, state, 'Draft reply', 'drafting a reply', () => draftReply(state, 'Good catch. I now return early when the item has gone.'))
      } as unknown as PrrCommentOn;
      const foot = UI.commentBlock.footer(data, on)!;
      const parts: (Node | null)[] = [el('div', { class: 'tour-head' }, el('strong', {}, submitted ? 'jo-lee' : 'you'), UI.commentBlock.label(data)), words_,
        UI.commentBlock.convention(data), el('div', { class: 'tour-acts' }, foot.pops, foot.root)];
      const host = shadowed('tour-card', ...parts.filter(Boolean) as Node[], state.under);
      // the card spaces its parts itself, as GitHub's comment box does
      host.shadowRoot!.append(el('style', {}, ':host { display: flex; flex-direction: column; gap: var(--base-size-12, 12px); }'
        + ':host > :not(style) ~ :not(style), p, .prr-convention, .tour-acts { margin: 0; }'
        + '.tour-acts { padding-top: var(--base-size-12, 12px); border-top: 1px solid var(--borderColor-muted, #d1d9e0b3); }'
        + '.tour-under:empty { display: none; } .prr-result-box, .prr-ai-box { margin: 0; }'));
      // focus stays on the comment's buttons when a redraw replaces them
      const held = !focus && slot.firstElementChild === document.activeElement?.shadowRoot?.activeElement;
      slot.replaceChildren(host);
      const to = focus && (focus === '[data-act="status"]' ? foot.status!.menu!.button : host.shadowRoot!.querySelector<HTMLElement>(focus));
      if (to) UI.kit.returnFocus(to);
      else if (held) foot.menu?.button.focus();
    }
    // work that finishes later redraws through this: the card on screen, not the one its button was pressed on
    state.draw = draw;
    draw();
    return { node: el('div', { class: 'tour-comment' }, slot), draw };
  }

  const fileLines = (at: number) => [el('p', { class: 'tour-file' }, 'src/cart/total.ts'), diffLine(...LINES[at], true)];

  function edit(scene: PrrTourScene) {
    const made = comment(scene, fresh(), { number: 1, convention: CONVENTIONS[0], edited: scene.done });
    page(scene, 'Files changed', ...fileLines(0), made.node);
    scene.point(() => agentRow('improve-comment'));
  }

  const REVIEW = { id: 'r1', head_sha: 'a1b2c3d4e5', created_at: new Date(Date.now() - 60000).toISOString(), decision: 'Request changes', rules: 12, findings: 3, matches_head: true };
  // a helper that lives in this page: a run started here finishes on its own after a few checks, and can be stopped
  function reviewer(scene: PrrTourScene) {
    const slot = el('div', { class: 'tour-reviewers' });
    const found = el('div', {});
    page(scene, 'Conversation', el('p', { class: 'tour-heading' }, 'Reviewers'), slot, found);
    let done = -1, review: typeof REVIEW | null = null, started = '';
    const finish = () => {
      found.replaceChildren(el('p', { class: 'tour-heading' }, '3 pending comments added'),
        ...WORDS.map((body, i) => comment(scene, fresh(body), { number: i + 1, convention: CONVENTIONS[i], place: NAMES[i] }).node));
      scene.done();
    };
    const call = async (op: string) => {
      if (op === 'start_review') { done = 0; review = null; found.replaceChildren(); started = new Date().toISOString().slice(0, 19) + 'Z'; return { ok: true, started: true }; }
      if (op === 'cancel_review') { done = -1; return { ok: true, cancelled: true }; }
      if (op === 'github_info') return { ok: true, state: 'OPEN', login: 'jo-lee' };
      if (op === 'pending_comments') return { ok: true, total: 3 };
      if (op !== 'review_status') return { ok: true };
      if (done >= 0 && (done += 2) > 6) { done = -1; review = REVIEW; finish(); }
      return { ok: true, ai: 'ready', using: { name: AGENT }, commands: 'ok', review, last: started && done < 0 ? { started_at: started } : undefined,
        running: done < 0 ? undefined : { stage: '', quiet_seconds: 1, can_stop: true } };
    };
    // the row's links lead to pages of the made-up pull request
    const open = () => scene.say('On GitHub this opens Files changed of pull request #42.');
    const mounted = UI.reviewerRow.mount(slot, { open, pr: { owner: 'acme', repo: 'widgets', pr: 42 }, pageUser: 'jo-lee', head: REVIEW.head_sha, pollMs: 700, call: call as unknown as (op: string) => Promise<PrrRowReply> });
    scene.stop(() => mounted.destroy());
    scene.point(() => (review ? null : shown('button', 'Run agent review')));
  }

  // the tracker over its comments: your pending ones, or (respond) the ones to address on your own pull request
  function strip(scene: PrrTourScene, respond: boolean, states: State[], start: number, changed: () => void, extra: Partial<Show> = {}, above: Node[] = []) {
    let at = start;
    const data = (): PrrTrackerData => ({ mode: 'comments', files: null, size: 'small', comments: { set: respond ? 'address' : 'pending', at,
      items: states.map((one, i) => ({ author: respond ? 'jo-lee' : 'you', text: one.body, path: 'src/cart/total.ts', line: LINES[i][0], status: (one.status || (respond ? 'open' : null)) as PrrTrackStatus | null })) } });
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
      }, mode: none
    });
    const update = () => { built.update(data()); changed(); };
    function draw() {
      built.update(data());
      const made = comment(scene, states[at], { ...extra, place: NAMES[at], submitted: respond, changed: update });
      holder.replaceChildren(...fileLines(at), made.node);
    }
    pageBy(scene, respond ? 'You want' : 'sam-k wants', 'Files changed', ...above, shadowed('tour-tracker', built.root), holder);
    draw();
    return { redraw: draw, show: (i: number) => { at = i; draw(); } };
  }

  function ready(scene: PrrTourScene) {
    const states = WORDS.map((body, i) => fresh(body, i ? null : 'ready'));
    strip(scene, false, states, 1, () => { if (states.every((one) => one.status === 'ready')) scene.done(); });
    scene.point(() => {
      if (states.every((one) => one.status === 'ready')) return null;
      const status = shown('[data-act="status"]');
      return shown('[role^="menuitem"]', 'Ready') ?? (status?.getAttribute('data-status') === 'ready' ? shown('button[aria-label^="Next"]') : status);
    });
  }

  function respond(scene: PrrTourScene) {
    let finished = false;
    const states = WORDS.map((body) => fresh(body));
    strip(scene, true, states, 0, none, { addressed: () => { finished = true; scene.done(); } });
    scene.point(() => (finished ? null : agentRow('address')));
  }

  function bulk(scene: PrrTourScene) {
    const states = WORDS.map((body, i) => fresh(body, i === 2 ? 'reply' : null));
    const under = el('div', {});
    let finished = false, running = false, view: { show(i: number): void } | null = null;
    const run = () => {
      if (running) return;
      running = true;
      const box = (title: string) => under.replaceChildren(shadowed('tour-block', UI.resultBox.box({ running: true, started: Date.now(), noStop: true, action: 'Marked comments', words: title }, {})));
      box(AGENT + ' is working on the marked comments');
      [0, 1].forEach((i) => scene.after(1100 * (i + 1), () => {
        states[i].status = 'addressed';
        put(states[i], UI.resultBox.box({ tone: 'done', title: 'Addressed', commits: [commit()] }, {}));
        view!.show(i);
        box(AGENT + ' is working: ' + (i + 1) + ' of 3 done');
      }));
      scene.after(3300, () => {
        draftReply(states[2], 'The summary no longer adds delivery, so it is counted once.');
        view!.show(2);
        under.replaceChildren(shadowed('tour-block', UI.resultBox.box({ tone: 'done', title: '2 addressed, 1 reply drafted' }, {})));
        finished = true;
        scene.done();
      });
    };
    const copy = async () => { await navigator.clipboard.writeText('Example bulk prompt'); return true; };
    const menu = UI.agentMenu.build({ agent: AGENT, bulk: true, rows: [
      { id: 'marked', label: 'Marked comments', count: 3, sub: 'Address 2 \u00b7 Draft reply 1', run, copy },
      { id: 'check', label: 'Check changes', count: 3, sub: 'All posted comments', copy,
        run: () => { under.replaceChildren(shadowed('tour-block', UI.resultBox.box({ tone: 'info', title: AGENT + ' check', verdict: '1 of 3 looks addressed.' }, {}))); } }
    ] });
    view = strip(scene, true, states, 0, none, {}, [shadowed('tour-bulk', el('div', { class: 'tour-head' }, menu.root, el('strong', {}, 'All comments')), menu.failed), under]);
    // the comments have sparkle buttons of their own, so look for the bulk one inside its menu
    scene.point(() => (finished || running ? null : shown('.prr-agent-run[data-item="marked"]') ?? menu.root.querySelector<HTMLElement>('.prr-agent-button')));
  }

  function submit(scene: PrrTourScene) {
    const check = UI.submitCheck.build({ pending: 3, ready: 2 })!;
    const box = el('textarea', { class: 'tour-text', rows: '3', 'aria-label': 'Review summary' });
    const radio = (name: string, on: boolean) => el('label', { class: 'tour-radio' }, el('input', { type: 'radio', name: 'tour-verdict', checked: on ? '' : null }), name);
    const send = el('button', { type: 'button', class: 'tour-control tour-main' }, 'Submit review');
    const dialog = el('div', { class: 'tour-dialog' }, el('p', { class: 'tour-heading' }, 'Finish your review'), box, shadowed('tour-block', check.root),
      radio('Comment', false), radio('Approve', false), radio('Request changes', true),
      el('div', { class: 'tour-actions' }, el('span', { class: 'tour-muted' }, '3 pending comments'), send));
    let sent = false;
    send.addEventListener('click', () => {
      sent = true;
      const after = el('p', { class: 'tour-heading', tabindex: '-1' }, 'Review submitted (in this example only).');
      dialog.replaceWith(after);
      after.focus();
      scene.done();
    });
    page(scene, 'Files changed', dialog);
    scene.point(() => (sent ? null : send));
  }

  const UNFINISHED = [card(42, TITLE, { pending: 3, ready: 2, ai: { state: 'done', findings: 3 } }), card(44, 'Show a note with each order', { pending: 2 })];
  const OTHERS = [row(48, 'Show prices with two decimals', 'alex-r')];
  const CONFLICT = [row(39, 'Round the delivery cost', 'jo-lee', 'Merge conflicts')];

  const STEPS: PrrTourStep[] = [
    {
      title: AGENT + ' reviews first', body: 'Your agent reads the pull request and drafts the comments. You decide what stays.',
      turn: 'Press **Run agent review**, then confirm.', done: 'Three findings, each with the convention behind it.', uses: ['reviewerRow.mount', 'commentBlock.footer', 'commentBlock.convention'],
      draw: reviewer
    },
    {
      title: 'Make it sound right', body: 'Ask your agent to edit a pending comment. Undo if you liked yours better.',
      turn: 'Press the **sparkle button**, then **Edit**.', done: 'Edited, and still yours to edit.', uses: ['commentBlock.footer', 'resultBox.box'],
      draw: edit
    },
    {
      title: 'Fill the progress bar', body: 'Mark each comment Ready as you go. The arrows take you to the next.',
      turn: 'Set **Status** to **Ready** on both comments left.', done: 'A full bar. All three are ready.', uses: ['tracker.build', 'commentBlock.footer'],
      draw: ready
    },
    {
      title: 'Final check', body: 'Before you submit, you see what isn\u2019t marked Ready.',
      turn: 'Press **Submit review**.', done: 'Off it goes.', uses: ['submitCheck.build'],
      draw: submit
    },
    {
      title: 'Answer a review', body: 'On your own pull request, your agent can Explain, Address, Check changes or Draft reply.',
      turn: 'Press the **sparkle button**, then **Address**.', done: 'Committed and marked Addressed. Try the other actions too.', uses: ['tracker.build', 'commentBlock.footer', 'resultBox.box'],
      draw: respond
    },
    {
      title: 'Or do them all at once', body: 'One button handles every marked comment.',
      turn: 'Press the **sparkle button** at the top, then **Marked comments**.', done: 'Two addressed and a reply waiting for you.', uses: ['agentMenu.build', 'tracker.build', 'resultBox.box'],
      draw: bulk
    },
    {
      title: 'Find your next review', body: 'The side panel keeps your unfinished reviews and the ones waiting for you. It is not part of GitHub: open it with the Better Code Review icon in Chrome\u2019s toolbar (under the puzzle piece until you pin it), or press Alt+Shift+R.',
      turn: 'Open any **pull request** in the list.', done: 'That\u2019s the tour. Go and review something.', uses: ['reviews.mount', 'inbox.mount'],
      draw: (s) => { lists(s, UNFINISHED, [[row(42, TITLE, 'sam-k'), ...OTHERS], CONFLICT, []]); }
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
    const badge = el('p', { class: 'tour-badge' });
    const ask = el('p', { class: 'tour-ask' });
    const turn = el('div', { class: 'tour-turn', role: 'status' }, badge, ask);
    const stage = el('div', { class: 'tour-stage', role: 'group', 'aria-label': 'Example' });
    const said = el('p', { class: 'tour-said', role: 'status' });
    const reset = el('button', { type: 'button', class: 'tour-control' }, 'Reset');
    const bar = el('div', { class: 'tour-bar' }, el('span', { class: 'tour-muted' }, 'Practice data. Nothing is sent.'), reset);
    const back = el('button', { type: 'button', class: 'tour-control' }, 'Back');
    const next = el('button', { type: 'button', class: 'tour-control tour-main' });
    const root = el('section', { class: 'tour', 'aria-label': 'Tour' }, el('div', { class: 'tour-top' }, count, skip),
      el('div', { class: 'tour-cols' }, el('div', { class: 'tour-col' }, heading, body, turn),
        el('div', { class: 'tour-col' }, bar, el('div', { class: 'tour-box' }, stage), said)),
      el('div', { class: 'tour-foot' }, back, next));
    parent.replaceChildren(root);

    // a ring round the thing to press, following it from a button to the menu or dialog it opens
    let finder: (() => Element | null | undefined) | null = null;
    let ringed: HTMLElement | null = null, pulse: Animation | null = null;
    const ring = () => {
      const found = (finder?.() ?? null) as HTMLElement | null;
      if (found === ringed) return;
      pulse?.cancel();
      if (ringed) ringed.style.boxShadow = '';
      ringed = found;
      if (!found) return;
      const shadow = (size: number) => '0 0 0 ' + size + 'px var(--prr-accent, #0969da)';
      found.style.boxShadow = shadow(3);
      pulse = matchMedia('(prefers-reduced-motion: reduce)').matches ? null
        : found.animate([{ boxShadow: shadow(2) }, { boxShadow: shadow(5) }], { duration: 700, iterations: Infinity, direction: 'alternate' });
    };
    const ringing = window.setInterval(ring, 200);

    // the step's one thing to try, and the party once it is done
    function prompt(finished: boolean) {
      const step = STEPS[at];
      turn.toggleAttribute('data-done', finished);
      badge.replaceChildren(...(finished ? [UI.kit.icon('check'), 'Nice one!'] : ['Your turn']));
      ask.replaceChildren(...(finished ? [step.done] : step.turn.split('**').map((part, i) => (i % 2 ? el('strong', {}, part) : part))));
    }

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
      after: (ms, run) => { const timer = window.setTimeout(run, ms); const cancel = () => clearTimeout(timer); drawn.push(cancel); return cancel; },
      stop: (run) => { drawn.push(run); },
      done: () => { if (turn.hasAttribute('data-done')) return; prompt(true); finder = null; ring(); },
      point: (find) => { finder = find; }
    };

    function show() {
      const step = STEPS[at];
      clear();
      stage.replaceChildren();
      said.textContent = '';
      finder = null;
      ring();
      prompt(false);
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
    return { go, destroy() { clear(); clearInterval(ringing); finder = null; ring(); root.remove(); } };
  }

  UI.tour = { STEPS, mount };
})();
