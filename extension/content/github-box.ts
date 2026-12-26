// Puts text in GitHub's own edit or reply box. The person presses GitHub's button: nothing here saves, sends or cancels.
// edit(comment, text, saved) and reply(comment, text) resolve to {ok: true} or {ok: false, reason}. comment is one from
// content/anchors/comments.js; saved is its raw text, when the caller knows it. raw(comment) opens the edit box and resolves to
// {ok: true, text} or {ok: false, reason}: GitHub draws no markdown source, so the box is the only place to read it.
type PrrBoxResult = { ok: false; reason: string; text?: undefined } | { ok: true; text?: string; reason?: undefined };
interface Prr {
  githubBox: {
    edit(comment: PrrBoxTarget, value: string, saved?: string): Promise<PrrBoxResult>;
    reply(comment: PrrBoxTarget, value: string): Promise<PrrBoxResult>;
    raw(comment: PrrBoxTarget): Promise<PrrBoxResult>;
  };
}
interface PrrBoxTarget { id?: string | number | null; nodeId?: string | null; container: Element }
interface PrrBoxJob {
  issue: boolean; reply: boolean; saved: string | undefined; read: boolean | undefined; text: string; id: string; nodeId: string;
  pressed: WeakSet<HTMLElement>; opened: boolean; menu: HTMLElement | null; flavour?: PrrComment['flavour']; value?: string;
}
type PrrBoxFound = Pick<PrrComment, 'flavour' | 'container'> & Partial<PrrComment>;
(function (PRR: Prr) {
  'use strict';
  if ((PRR as Partial<Prr>).githubBox) return;
  const C = PRR.anchors.comments;
  const LIMIT_MS = 8000, GRACE_MS = 1500, STEP_MS = 50, SETTLE_MS = 300;
  const COPY = ' Copy the text instead.';
  const WHY: Record<string, string> = {
    gone: 'The comment is no longer on the page.',
    cannot: 'GitHub does not let you edit this comment.',
    noReply: 'There is no reply box for this comment.',
    typed: 'The box holds text of your own, so nothing was changed.',
    open: 'The box was already open and may hold your changes, so nothing was changed.',
    menu: 'Another menu is open, so nothing was changed. Close it and try again.',
    slow: 'GitHub’s box did not open in time.',
    lost: 'GitHub did not keep the text in its box.',
    broke: 'The text could not be put in GitHub’s box.'
  };
  const put = new WeakMap<HTMLTextAreaElement, string>();   // box -> what was last put in it here
  let queue: Promise<unknown> = Promise.resolve();

  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const norm = (s: unknown) => String(s).replace(/\r\n/g, '\n').trim();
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

  function threadOf(c: PrrBoxFound) {
    return c.container.closest<HTMLElement>(c.flavour === 'react' ? '[data-testid="review-thread"]' : '.js-inline-comments-container, .js-line-comments');
  }
  function boxOf(job: PrrBoxJob, c: PrrBoxFound): HTMLTextAreaElement | null {
    if (!job.reply) return first<HTMLTextAreaElement>(c.container, c.flavour === 'react' ? 'textarea[aria-label="Markdown value"]' : 'form.js-comment-update textarea', shown);
    const thread = threadOf(c);
    if (!thread) return null;
    if (c.flavour === 'react') return first<HTMLTextAreaElement>(thread, 'textarea[aria-label="Markdown value"]', (t) => shown(t) && !C.boxOf(t));
    return first<HTMLTextAreaElement>(thread, 'textarea[name="comment[body]"]', (t) => shown(t) && !t.closest('.js-comment-update'));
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
    if (job.reply) {
      const thread = threadOf(c);
      const opener = thread && (c.flavour === 'react' ? first(thread, 'button', (b) => text(b) === 'Write a reply' && !C.boxOf(b)) : thread.querySelector<HTMLElement>('.js-toggle-inline-comment-form'));
      if (!opener) return 'missing';
      press(job, opener);
      return '';
    }
    if (c.flavour !== 'react') {
      const edit = c.container.querySelector<HTMLElement>('.js-comment-edit-button');
      if (edit) { if (press(job, edit)) job.opened = true; return ''; }
    }
    const kebab = C.kebab(c as PrrComment);
    if (!kebab) return 'missing';
    if (c.flavour === 'react') {
      const menu = reactMenu(kebab.button);
      if (!menu) return openMenu(job, kebab.button);
      const item = first(menu, '[role="menuitem"]', (i) => text(i) === 'Edit');
      if (!item) return 'cannot';
      if (press(job, item)) job.opened = true;
      return '';
    }
    if (!(kebab.details as HTMLDetailsElement).open) return openMenu(job, kebab.button);
    const menu = C.classicMenu(kebab.details!);
    return menu!.querySelector('[role="menuitem"]') && !menu!.querySelector('include-fragment') ? 'cannot' : '';
  }

  // The text the box may hold and still be overwritten.
  function safe(job: PrrBoxJob, box: HTMLTextAreaElement) {
    const now = norm(box.value);
    if (now === norm(job.text) || (put.has(box) && now === norm(put.get(box)))) return true;
    if (job.reply) return now === '';
    let saved = job.saved;
    // GitHub's classic box keeps the saved text as its default. React's does not, so only a box opened here can be trusted.
    if (saved === undefined && job.flavour !== 'react') saved = box.defaultValue;
    if (saved === undefined && job.opened) saved = job.saved = box.value;
    return saved !== undefined && now === norm(saved);
  }

  function write(box: HTMLTextAreaElement, value: string) {
    Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value')!.set!.call(box, value);
    box.dispatchEvent(new Event('input', { bubbles: true }));
    box.dispatchEvent(new Event('change', { bubbles: true }));
    put.set(box, value);
  }

  async function run(job: PrrBoxJob) {
    const end = Date.now() + LIMIT_MS;
    let goneSince = 0, missingSince = 0, filled = false;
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
      const box = boxOf(job, c);
      if (!box) {
        const why = open(job, c);
        if (why === 'missing') {
          missingSince = missingSince || Date.now();
          if (Date.now() - missingSince > GRACE_MS) return job.reply ? 'noReply' : 'cannot';
        } else if (why) return why;
        else missingSince = 0;
        await wait(STEP_MS);
        continue;
      }
      if (box.disabled || box.readOnly) return 'cannot';
      if (job.read) {
        // the classic form is filled a moment after it is drawn
        if (!box.value) { await wait(STEP_MS); continue; }
        job.value = box.value;
        return '';
      }
      if (!safe(job, box)) return !job.reply && job.saved === undefined && job.flavour === 'react' ? 'open' : 'typed';
      write(box, job.text);
      filled = true;
      box.scrollIntoView({ block: 'center' });
      box.focus({ preventScroll: true });
      await wait(SETTLE_MS);
      // a redraw may have swapped the box or put the old text back: go round again, which checks before writing
      const after = find(job);
      if (after && boxOf(job, after) === box && box.value === job.text) return '';
    }
    return filled ? 'lost' : 'slow';
  }

  // Only a menu opened here is closed.
  function closeMenu(job: PrrBoxJob) {
    const button = job.menu;
    if (!button || !button.isConnected) return;
    const details = button.closest('details');
    if (details ? details.open : reactMenu(button)) button.click();
  }

  function fill(comment: PrrBoxTarget, value: unknown, reply: boolean, saved?: string, read?: boolean): Promise<PrrBoxResult> {
    const issue = /^issuecomment-/.test(comment.container.id);
    const job: PrrBoxJob = { issue, reply, saved, read, text: String(value), id: String(comment.id || ''), nodeId: comment.nodeId || '', pressed: new WeakSet<HTMLElement>(), opened: false, menu: null };
    const done = queue.then(async (): Promise<PrrBoxResult> => {
      let why;
      try { why = issue && reply ? 'noReply' : await run(job); } catch (e) { why = 'broke'; } finally { closeMenu(job); }
      if (why) return { ok: false, reason: WHY[why] + (read ? '' : COPY) };
      return read ? { ok: true, text: job.value } : { ok: true };
    });
    queue = done.catch(() => {});
    return done;
  }

  PRR.githubBox = {
    edit: (comment: PrrBoxTarget, value: string, saved?: string) => fill(comment, value, false, saved),
    reply: (comment: PrrBoxTarget, value: string) => fill(comment, value, true),
    raw: (comment: PrrBoxTarget) => fill(comment, '', false, undefined, true)
  };
})(self.PRR);
