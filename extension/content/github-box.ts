// Reads a comment's raw text from GitHub's own edit box. The person presses GitHub's buttons: nothing here saves or cancels.
// raw(comment) opens the edit box and resolves to {ok: true, text} or {ok: false, reason}: GitHub draws no markdown source, so
// the box is the only place to read it. comment is one from content/anchors/comments.js.
type PrrBoxResult = { ok: false; reason: string; text?: undefined } | { ok: true; text?: string; reason?: undefined };
interface Prr {
  githubBox: { raw(comment: PrrBoxTarget): Promise<PrrBoxResult> };
}
interface PrrBoxTarget { id?: string | number | null; nodeId?: string | null; container: Element }
interface PrrBoxJob {
  issue: boolean; id: string; nodeId: string; pressed: WeakSet<HTMLElement>; menu: HTMLElement | null; flavour?: PrrComment['flavour']; value?: string;
}
type PrrBoxFound = Pick<PrrComment, 'flavour' | 'container'> & Partial<PrrComment>;
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).githubBox) return;
  const C = PRR.anchors.comments;
  const LIMIT_MS = 8000, GRACE_MS = 1500, STEP_MS = 50;
  const WHY: Record<string, string> = {
    gone: 'The comment is no longer on the page.',
    cannot: 'GitHub does not let you edit this comment.',
    menu: 'Another menu is open. Close it and try again.',
    slow: 'GitHub’s box did not open in time.',
    broke: 'The comment could not be read from GitHub\u2019s box.'
  };
  let queue: Promise<unknown> = Promise.resolve();

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const text = (n: Node) => (n.textContent || '').trim();
  const shown = (n: Element) => n.checkVisibility({ visibilityProperty: true });
  const first = <E extends Element = HTMLElement>(root: ParentNode, selector: string, ok: (n: E) => unknown) => Array.from(root.querySelectorAll<E>(selector)).find(ok) || null;
  const reactMenu = (button: Element) => first(document, '[role="menu"][aria-labelledby]', (m) => m.getAttribute('aria-labelledby') === button.id);
  const menuOpen = () => !!first(document, 'details[open] > [role="menu"], details[open] > details-menu, [role="menu"][aria-labelledby]', shown);

  function find(job: PrrBoxJob): PrrBoxFound | null {
    if (job.issue) {
      const node = document.getElementById('issuecomment-' + job.id);
      return node ? { flavour: 'classic', container: node } : null;
    }
    return C.all().find((c) => C.surface(c) !== 'panel' && (job.id ? c.id === job.id : c.nodeId === job.nodeId)) || null;
  }

  function boxOf(c: PrrBoxFound): HTMLTextAreaElement | null {
    return first<HTMLTextAreaElement>(c.container, c.flavour === 'react' ? 'textarea[aria-label="Markdown value"]' : 'form.js-comment-update textarea', shown);
  }

  // Each control is pressed once. A redrawn comment has new controls, which are pressed again.
  function press(job: PrrBoxJob, node: HTMLElement) {
    if (job.pressed.has(node)) return false;
    job.pressed.add(node);
    node.click();
    return true;
  }
  function openMenu(job: PrrBoxJob, button: HTMLElement) {
    if (job.pressed.has(button)) return '';
    if (menuOpen()) return 'menu';
    press(job, button);
    job.menu = button;
    return '';
  }
  // Takes one step towards an open box. Returns why it cannot be opened, '' to keep waiting, or 'missing' when the control is not there.
  function open(job: PrrBoxJob, c: PrrBoxFound) {
    if (c.flavour !== 'react') {
      const edit = c.container.querySelector<HTMLElement>('.js-comment-edit-button');
      if (edit) { press(job, edit); return ''; }
    }
    const kebab = C.kebab(c as PrrComment);
    if (!kebab) return 'missing';
    if (c.flavour === 'react') {
      const menu = reactMenu(kebab.button);
      if (!menu) return openMenu(job, kebab.button);
      const item = first(menu, '[role="menuitem"]', (i) => text(i) === 'Edit');
      if (!item) return 'cannot';
      press(job, item);
      return '';
    }
    if (!(kebab.details as HTMLDetailsElement).open) return openMenu(job, kebab.button);
    const menu = C.classicMenu(kebab.details!);
    return menu!.querySelector('[role="menuitem"]') && !menu!.querySelector('include-fragment') ? 'cannot' : '';
  }

  async function run(job: PrrBoxJob) {
    const end = Date.now() + LIMIT_MS;
    let goneSince = 0, missingSince = 0;
    while (Date.now() < end) {
      const c = find(job);
      if (!c) {
        goneSince = goneSince || Date.now();
        if (Date.now() - goneSince > GRACE_MS) return 'gone';
        await wait(STEP_MS);
        continue;
      }
      goneSince = 0;
      job.flavour = c.flavour;
      const box = boxOf(c);
      if (!box) {
        const why = open(job, c);
        if (why === 'missing') {
          missingSince = missingSince || Date.now();
          if (Date.now() - missingSince > GRACE_MS) return 'cannot';
        } else if (why) return why;
        else missingSince = 0;
        await wait(STEP_MS);
        continue;
      }
      if (box.disabled || box.readOnly) return 'cannot';
      // the classic form is filled a moment after it is drawn
      if (!box.value) { await wait(STEP_MS); continue; }
      job.value = box.value;
      return '';
    }
    return 'slow';
  }

  // Only a menu opened here is closed.
  function closeMenu(job: PrrBoxJob) {
    const button = job.menu;
    if (!button || !button.isConnected) return;
    const details = button.closest('details');
    if (details ? details.open : reactMenu(button)) button.click();
  }

  function raw(comment: PrrBoxTarget): Promise<PrrBoxResult> {
    const issue = /^issuecomment-/.test(comment.container.id);
    const job: PrrBoxJob = { issue, id: String(comment.id || ''), nodeId: comment.nodeId || '', pressed: new WeakSet<HTMLElement>(), menu: null };
    const done = queue.then(async (): Promise<PrrBoxResult> => {
      let why;
      try { why = await run(job); } catch (e) { why = 'broke'; } finally { closeMenu(job); }
      return why ? { ok: false, reason: WHY[why]! } : { ok: true, text: job.value };
    });
    queue = done.catch(() => {});
    return done;
  }

  PRR.githubBox = { raw };
})(self.PRR);
