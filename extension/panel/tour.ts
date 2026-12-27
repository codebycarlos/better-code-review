// The side panel tour. Each example is drawn by the real components with invented data, so it looks as the product looks. Nothing is sent.
// `uses` names the builders a step draws with; tests/browser/tour.spec.ts fails when a step stops calling one.
interface PrrTourFrame { draw(scene: PrrTourScene): void; target?: string; where: string }
interface PrrTourStep { title: string; body: string; note?: string; description: string; uses: string[]; frames: PrrTourFrame[] }
interface PrrTourScene { panel(): ShadowRoot; github(): HTMLElement }
interface PrrTourMounted { go(step: number): void; destroy(): void }
interface PrrUi { tour: { STEPS: PrrTourStep[]; mount(parent: HTMLElement, on: { end(): void; start?: number }): PrrTourMounted } }

(function () {
  'use strict';
  const UI = self.PRRUI;
  const { el } = UI.kit;
  const FRAME_MS = 1400;
  const none = () => {};
  const yes = () => Promise.resolve(true);

  const card = (pr: number, title: string, more?: object) => ({ owner: 'acme', repo: 'widgets', pr: String(pr), title, pending: 0, improve: 0, ready: 0, notes: 0, drafts: 0, ...more }) as unknown as PrrSeenCard;
  const row = (pr: number, title: string, author: string, reason = '') => ({ owner: 'acme', repo: 'widgets', pr, title, author, reason });
  const TITLE = 'Keep the cart total right';
  const BODY = '`find` returns nothing when the item has left the cart, and the next line reads its price.';
  const CONVENTION = { title: 'Check a result before using it', text: 'A lookup that can find nothing is checked before its result is read.' };

  // the side panel's own two lists
  function lists(scene: PrrTourScene, cards: PrrSeenCard[], rows: unknown[][], url = '') {
    const root = scene.panel();
    const top = el('div', { id: 'reviews' });
    const under = el('div', { id: 'inbox' });
    root.append(el('div', { class: 'prr-main tour-panel' }, top, under));
    let reviews: { redraw(): void } | null = null;
    const inbox = UI.inbox.mount(under, {
      open: none,
      read: () => Promise.resolve({ state: 'ok', sections: rows.map((list) => ({ rows: list })) } as unknown as PrrInboxResult),
      changed: () => { if (reviews) reviews.redraw(); }
    });
    reviews = UI.reviews.mount(top, {
      open: none, inbox, currentUrl: async () => url, load: async () => cards, remove: async () => {}, restore: async () => {}
    });
    inbox.load(false);
  }

  // A stand-in for the parts of GitHub's page around our controls; the styles are all the tour's own
  function page(scene: PrrTourScene, tab: 'Conversation' | 'Files changed', ...children: Node[]) {
    const tabs = ['Conversation 1', 'Files changed 2'].map((name) => el('span', { class: 'tour-tab' + (name.startsWith(tab) ? ' tour-tab-on' : '') }, name));
    scene.github().append(el('p', { class: 'tour-pr' }, TITLE + ' #42'), el('p', { class: 'tour-muted' }, 'sam-k wants to merge 2 commits into main'),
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

  const diffLine = (num: number, text: string) => el('div', { class: 'tour-line' }, el('span', { class: 'tour-num' }, String(num)), el('code', {}, text));

  interface Comment { open?: boolean; status?: 'ready' | null; copied?: boolean; menu?: boolean }
  function comment(scene: PrrTourScene, state: Comment, extra: Node[] = []) {
    const data = { kind: 'pending', aiReview: true, convention: CONVENTION, conventionClosed: !state.open, status: state.status ?? null, ownPullRequest: false } as unknown as PrrCommentData;
    const on = { copy: yes, set: none, note: none, openInEditor: none, close: none, save: () => true, deleteAll: none, runReview: none } as unknown as PrrCommentOn;
    const convention = UI.commentBlock.convention(data, { conventionToggled: none } as unknown as PrrCommentOn);
    const foot = UI.commentBlock.footer(data, on)!;
    if (state.copied) foot.copy!.run('address');
    if (state.menu) {
      // shown in place: opening it would take focus from the tour
      const menu = foot.status!.menu!.root.querySelector<HTMLElement>('.prr-menu')!;
      menu.removeAttribute('popover');
      menu.classList.add('tour-menu');
    }
    const parts = [convention, foot.root].filter(Boolean) as Node[];
    page(scene, 'Files changed',
      el('p', { class: 'tour-file' }, 'src/cart/total.ts'),
      diffLine(11, 'const item = find(cart, id);'), diffLine(12, 'return item.price + delivery;'),
      el('div', { class: 'tour-comment' }, words(BODY), shadowed('tour-block', ...parts, ...extra)));
  }

  const REVIEW = { id: 'r1', head_sha: 'a1b2c3d4e5', created_at: '2026-01-05T10:00:00Z', decision: 'Request changes', rules: 12, findings: 3, matches_head: true };
  function reviewer(scene: PrrTourScene, status: object) {
    const slot = el('div', { class: 'tour-reviewers' });
    page(scene, 'Conversation', el('p', {}, 'The total no longer includes items that have left the cart, and delivery is added once.'), el('p', { class: 'tour-heading' }, 'Reviewers'), slot);
    const replies: Record<string, object> = {
      review_status: { ok: true, ai: 'ready', commands: 'ok', ...status },
      github_info: { ok: true, state: 'OPEN', login: 'jo-lee' },
      pending_comments: { ok: true, total: 3 }
    };
    const mounted = UI.reviewerRow.mount(slot, { pr: { owner: 'acme', repo: 'widgets', pr: 42 }, pageUser: 'jo-lee', head: REVIEW.head_sha, pollMs: 600000, call: async (op: string) => (replies[op] ?? { ok: true }) as PrrRowReply });
    drawn.push(() => mounted.destroy());
  }

  function strip(scene: PrrTourScene, statuses: (string | null)[], at: number) {
    const built = UI.progressStrip.build({ statuses, at, set: 'pending', counts: { pending: 3, unresolved: 0 }, compact: false } as unknown as Parameters<typeof UI.progressStrip.build>[0],
      { move: none, go: none, swap: none, copy: yes } as unknown as Parameters<typeof UI.progressStrip.build>[1])!;
    page(scene, 'Files changed', shadowed('prr-strip-host', built.root),
      el('p', { class: 'tour-file' }, 'src/cart/total.ts'),
      ...(at === 2 ? [diffLine(22, 'return total + delivery;')] : [diffLine(12, 'return item.price + delivery;')]),
      el('div', { class: 'tour-comment' }, words(at === 2 ? 'Delivery is added here and again in the summary.' : BODY)));
  }

  const VIEW = {
    head: 'a1b2c3d4e5'.padEnd(40, '0'),
    summary: 'The cart total leaves out items that are no longer in the cart, and adds delivery once.',
    ticket: null, outOfScope: [], notRead: [],
    boxes: [
      { title: 'A removed item no longer breaks the total', before: 'The total failed with an error.', after: 'The item is left out.', files: [], commits: [] },
      { title: 'Delivery is added once', before: 'Delivery was counted twice.', after: 'Delivery is counted once.', files: [], commits: [] }
    ],
    picture: { nodes: [{ id: 'cart', label: 'Cart page', changed: false }, { id: 'total', label: 'Add up the total', changed: true }], edges: [{ from: 'cart', to: 'total', label: 'asks for' }] }
  };
  function walk(scene: PrrTourScene, phase: 'waiting' | 'done') {
    const holder = el('div', {});
    const root = holder.attachShadow({ mode: 'open' });
    UI.walkthrough.mount(root).update({ phase, message: '', view: phase === 'done' ? VIEW : null, stale: false, since: Date.now(), repoUrl: '/acme/widgets', pr: 42, showPicture: false, create: phase === 'done' ? undefined : none, cancel: none } as unknown as Parameters<PrrWtMounted['update']>[0]);
    page(scene, 'Conversation', holder);
  }

  function note(scene: PrrTourScene, state: 'closed' | 'open' | 'saved') {
    const text = 'Ask Sam whether an empty cart should cost delivery.';
    const extra = state === 'open' ? [UI.privateNote.build({ text } as PrrNoteData, { save: () => true, close: none, cancel: none } as unknown as PrrNoteOn).root]
      : state === 'saved' ? [UI.privateNote.line({ text } as PrrNoteData, { edit: none })] : [];
    comment(scene, { status: null }, extra.map((e) => ((e as { root?: Node }).root ?? e) as Node));
  }

  function submit(scene: PrrTourScene, inserted: boolean) {
    const help = UI.submitCheck.help({ own: false });
    if (inserted) help.status.textContent = 'Inserted. Nothing was submitted.';
    const radio = (name: string, on: boolean) => el('label', { class: 'tour-radio' }, el('input', { type: 'radio', name: 'tour-verdict', checked: on ? '' : null }), name);
    const box = el('textarea', { class: 'tour-text', rows: '4', 'aria-label': 'Review summary' });
    box.value = inserted ? 'The total can be wrong when an item leaves the cart. Three comments, all on the cart.' : '';
    page(scene, 'Files changed', el('div', { class: 'tour-dialog' }, el('p', { class: 'tour-heading' }, 'Finish your review'), shadowed('tour-block tour-help-row', help.root), box,
      radio('Comment', false), radio('Approve', false), radio('Request changes', true),
      el('div', { class: 'tour-actions' }, el('span', { class: 'tour-muted' }, '3 pending comments'), el('span', { class: 'tour-button' }, 'Cancel'), el('span', { class: 'tour-button tour-button-main' }, 'Submit review'))));
  }

  // what the step on screen has to stop before the next one is drawn
  const drawn: (() => void)[] = [];

  const UNFINISHED = [card(44, 'Show a note with each order', { notes: 2 })];
  const OTHERS = [row(48, 'Show prices with two decimals', 'alex-r')];
  const CONFLICT = [row(39, 'Round the delivery cost', 'jo-lee', 'Merge conflicts')];
  const PANEL = 'This side panel';
  const FILES = 'On GitHub, Files changed';

  const STEPS: PrrTourStep[] = [
    {
      title: 'Find your next review', body: 'The side panel lists your unfinished reviews, then the pull requests that need you.', note: 'A short tour of the tools added to GitHub pull requests.',
      description: 'Example: selecting pull request 42 under Needs your review opens it on GitHub, beside the panel.', uses: ['reviews.mount', 'inbox.mount'],
      frames: [
        { where: PANEL, target: 'a[href$="/pull/42"]', draw: (s) => lists(s, UNFINISHED, [[row(42, TITLE, 'sam-k'), ...OTHERS], CONFLICT, []]) },
        { where: 'On GitHub, Conversation', draw: (s) => page(s, 'Conversation', el('p', {}, 'The total no longer includes items that have left the cart, and delivery is added once.')) }
      ]
    },
    {
      title: 'Run an AI review', body: 'AI can add comments to your pending review, and only you can see them until you submit.', note: 'Optional. Needs an AI and the helper, and asks you to confirm first.',
      description: 'Example: Run AI review checks 12 conventions, then adds 3 pending comments.', uses: ['reviewerRow.mount'],
      frames: [
        { where: 'On GitHub, Conversation, under Reviewers', target: '.tour-reviewers', draw: (s) => reviewer(s, {}) },
        { where: 'On GitHub, Conversation, under Reviewers', draw: (s) => reviewer(s, { running: { stage: 'Checking the conventions', done: 3, of: 12, quiet_seconds: 1, can_stop: true } }) },
        { where: 'On GitHub, Conversation, under Reviewers', draw: (s) => reviewer(s, { review: REVIEW }) }
      ]
    },
    {
      title: 'Check each comment', body: 'Copy a prompt to address a comment, then mark it Ready when you are happy with it.',
      description: 'Example: the convention opens, a prompt is copied, and the comment is marked Ready. Statuses are not shown on GitHub.', uses: ['commentBlock.convention', 'commentBlock.footer'],
      frames: [
        { where: FILES, target: '.prr-convention', draw: (s) => comment(s, {}) },
        { where: FILES, target: '.prr-copy button', draw: (s) => comment(s, { open: true }) },
        { where: FILES, target: '[data-act="status"]', draw: (s) => comment(s, { open: true, copied: true }) },
        { where: FILES, draw: (s) => comment(s, { open: true, menu: true }) },
        { where: FILES, draw: (s) => comment(s, { open: true, status: 'ready' }) }
      ]
    },
    {
      title: 'Keep a private note', body: 'Write a note on a comment to remind yourself. It stays in this browser and is never sent to GitHub.',
      description: 'Example: a note is written under a comment and saved.', uses: ['commentBlock.footer', 'privateNote.build', 'privateNote.line'],
      frames: [
        { where: FILES, draw: (s) => note(s, 'closed') },
        { where: FILES, draw: (s) => note(s, 'open') },
        { where: FILES, draw: (s) => note(s, 'saved') }
      ]
    },
    {
      title: 'Work through the rest', body: 'Next takes you to each comment, and the bar fills as you mark them.',
      description: 'Example: Next moves through the comments until all 3 are marked Ready.', uses: ['progressStrip.build'],
      frames: [
        { where: 'On GitHub, at the top of Files changed', draw: (s) => strip(s, ['ready', null, null], 1) },
        { where: 'On GitHub, at the top of Files changed', draw: (s) => strip(s, ['ready', 'ready', null], 2) },
        { where: 'On GitHub, at the top of Files changed', draw: (s) => strip(s, ['ready', 'ready', 'ready'], 2) }
      ]
    },
    {
      title: 'Get a walkthrough', body: 'AI can explain what a pull request changes, before and after.', note: 'Optional. Needs an AI and the helper.',
      description: 'Example: a walkthrough of pull request 42 is created, showing two changes.', uses: ['walkthrough.mount'],
      frames: [
        { where: 'On GitHub, Walkthrough', draw: (s) => walk(s, 'waiting') },
        { where: 'On GitHub, Walkthrough', draw: (s) => walk(s, 'done') }
      ]
    },
    {
      title: 'Submit when you are ready', body: 'Submit your review on GitHub, and the pull request leaves your list.', note: 'To start, open a pull request on GitHub. Replay this from Preferences at any time.',
      description: 'Example: a summary is inserted, you submit, and pull request 42 leaves the side panel.', uses: ['submitCheck.help', 'reviews.mount', 'inbox.mount'],
      frames: [
        { where: 'On GitHub, Submit review', target: '.prr-submit-press', draw: (s) => submit(s, false) },
        { where: 'On GitHub, Submit review', target: '.tour-button-main', draw: (s) => submit(s, true) },
        { where: PANEL, draw: (s) => lists(s, [], [OTHERS, CONFLICT, []]) }
      ]
    }
  ];

  // querySelector that goes into the open shadow roots of a scene
  function deep(root: ParentNode, selector: string): Element | null {
    const found = root.querySelector(selector);
    if (found) return found;
    for (const node of Array.from(root.querySelectorAll('*'))) {
      const inside = node.shadowRoot && deep(node.shadowRoot, selector);
      if (inside) return inside;
    }
    return null;
  }

  function mount(parent: HTMLElement, on: { end(): void; start?: number }): PrrTourMounted {
    // the reviewer row's menu has a shadow root of its own, which the pointer and the test look into
    if (self.PRR) self.PRR.config.shadowMode = 'open';
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let at = 0, frame = 0, playing = false, timer = 0, aim = 0;

    const count = el('span', { class: 'tour-muted' });
    const skip = el('button', { type: 'button', class: 'tour-control tour-link' }, 'Skip tour');
    const heading = el('h2', { class: 'tour-title', tabindex: '-1' });
    const body = el('p', { class: 'tour-lead' });
    const small = el('p', { class: 'tour-muted' });
    const where = el('p', { class: 'tour-muted tour-where' });
    const stage = el('div', { class: 'tour-stage', 'aria-hidden': 'true', inert: '' });
    const pointer = el('span', { class: 'tour-pointer', 'aria-hidden': 'true' });
    pointer.hidden = true;
    const described = el('p', { class: 'tour-hidden' });
    const play = el('button', { type: 'button', class: 'tour-control' });
    const before = el('button', { type: 'button', class: 'tour-control' }, 'Before');
    const after = el('button', { type: 'button', class: 'tour-control' }, 'After');
    const bar = el('div', { class: 'tour-bar' }, before, after, play, el('span', { class: 'tour-muted' }, 'Example. Nothing is sent.'));
    const back = el('button', { type: 'button', class: 'tour-control' }, 'Back');
    const next = el('button', { type: 'button', class: 'tour-control tour-main' });
    const root = el('section', { class: 'tour', 'aria-label': 'Tour' }, el('div', { class: 'tour-top' }, count, skip), heading, body, small, where,
      el('div', { class: 'tour-box' }, stage, pointer), described, bar, el('div', { class: 'tour-foot' }, back, next));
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
      github: () => surface('tour-surface tour-github', sheets('link[href$="tour.css"], style[data-prr-tour-css]')).inside
    };

    function point(selector: string | undefined, tries = 0) {
      clearTimeout(aim);
      pointer.hidden = true;
      if (!selector) return;
      aim = window.setTimeout(() => {
        const host = stage.firstElementChild;
        const target = host && host.shadowRoot && deep(host.shadowRoot, selector);
        const box = target && target.getBoundingClientRect();
        if (!box || !box.width) {
          if (tries < 30) point(selector, tries + 1);
          else root.setAttribute('data-missing-target', selector);
          return;
        }
        const outer = stage.parentElement!.getBoundingClientRect();
        pointer.style.left = Math.min(box.left - outer.left + Math.min(box.width - 4, 60), outer.width - 20) + 'px';
        pointer.style.top = box.top - outer.top + box.height - 6 + 'px';
        pointer.hidden = false;
      }, 100);
    }

    function show() {
      const step = STEPS[at], shown = step.frames[frame];
      // keeps the box from jumping between frames
      stage.style.minHeight = stage.offsetHeight + 'px';
      clear();
      stage.replaceChildren();
      root.removeAttribute('data-missing-target');
      where.textContent = shown.where;
      try {
        shown.draw(scene);
        // the reviewer row adds its style sheet to the document as it is mounted
        const row = document.getElementById('prr-rr-style');
        if (row) stage.firstElementChild?.shadowRoot?.append(row.cloneNode(true));
        point(shown.target);
      } catch (error) {
        console.error(error);
        stage.replaceChildren(el('p', { class: 'tour-muted', 'data-failed': '' }, 'This example could not be drawn.'));
        pointer.hidden = true;
      }
      const last = frame === step.frames.length - 1;
      play.textContent = playing ? 'Pause' : last ? 'Play again' : 'Play';
      before.hidden = after.hidden = !still.matches;
      before.setAttribute('aria-pressed', String(frame === 0));
      after.setAttribute('aria-pressed', String(last));
    }

    function run() {
      clearTimeout(timer);
      if (!playing) return;
      timer = window.setTimeout(() => {
        if (frame < STEPS[at].frames.length - 1) frame++;
        playing = frame < STEPS[at].frames.length - 1;
        show();
        run();
      }, FRAME_MS);
    }

    function go(to: number, { backwards = false, focus = true } = {}) {
      at = Math.max(0, Math.min(STEPS.length - 1, to));
      const step = STEPS[at];
      frame = backwards ? step.frames.length - 1 : 0;
      playing = !backwards && !still.matches;
      count.textContent = 'Step ' + (at + 1) + ' of ' + STEPS.length;
      heading.textContent = step.title;
      heading.setAttribute('aria-label', 'Step ' + (at + 1) + ' of ' + STEPS.length + ': ' + step.title);
      body.textContent = step.body;
      small.textContent = step.note ?? '';
      small.hidden = !step.note;
      described.textContent = step.description;
      back.hidden = at === 0;
      skip.hidden = at === STEPS.length - 1;
      next.textContent = at === STEPS.length - 1 ? 'Done' : 'Next';
      stage.style.minHeight = '';
      stage.replaceChildren();
      show();
      run();
      if (focus) heading.focus();
    }

    const jump = (to: number) => { clearTimeout(timer); playing = false; frame = to; show(); };
    before.addEventListener('click', () => jump(0));
    after.addEventListener('click', () => jump(STEPS[at].frames.length - 1));
    play.addEventListener('click', () => {
      if (!playing && frame === STEPS[at].frames.length - 1) frame = 0;
      playing = !playing;
      show();
      run();
    });
    back.addEventListener('click', () => go(at - 1, { backwards: true }));
    next.addEventListener('click', () => (at === STEPS.length - 1 ? on.end() : go(at + 1)));
    skip.addEventListener('click', () => on.end());
    root.addEventListener('keydown', (event) => { if (event.key === 'Escape') on.end(); });
    go(on.start ?? 0);
    return { go, destroy() { clearTimeout(timer); clearTimeout(aim); clear(); root.remove(); } };
  }

  UI.tour = { STEPS, mount };
})();
