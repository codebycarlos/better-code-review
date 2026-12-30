// How GitHub's own review comments are found and read, on both pages.
//
// Classic page (table diff):
//   id r<id> or discussion_r<id>          one review comment
//   .js-comment-body, else .comment-body  the drawn text, which an open panel follows
//   a textarea in the comment's edit form the raw text with the marker, since GitHub draws no HTML comments. GitHub loads the
//                                         form when the three-dot menu is first opened (tests/fixtures/classic-menu-open.html)
//   a "Pending" label in the comment      only a pending comment is the reviewer's own
//   .file[data-tagsearch-path] above, td[data-line-number] in the row above: the path and the line
// New React page (read on the live page, signed in, read-only; tests/fixtures/react-pending-real.html is that markup):
//   div#r<databaseId> with data-marker-navigation-comment-id=<node id> and class ReviewThreadContainer__<hash>
//   inside div[data-testid=review-thread] inside td[data-diff-cell=text][data-line-anchor=diff-<sha256 of the path><R or L><line>]
//     [data-diff-side][data-diff-line-key=b:<n>-l:<left or null>-r:<right>]
//   div[data-testid=comment-header]       holds the Pending label: a span with a dot icon (svg) and the word
//   its two children: ReviewThreadInnerContainer__ (the header) and ReviewThreadWrapper__ (a flex row)
//   ReviewThreadWrapper__ > BodyHTMLContainer__ > div > .markdown-body, then the reactions; the drawn text has NO hidden marker
//   while the comment is edited BodyHTMLContainer__ is gone and ReviewThreadWrapper__ holds the textarea, marker included
//   an open panel follows ReviewThreadWrapper__, as the last child of the comment: a sibling of BodyHTMLContainer__ would sit beside the text
//   div#react-issue-comment-composer[data-marker-navigation-thread-reply] is the "Write a reply" box, not a comment
//   the header's right side: [data-testid=pending-badge] (the Pending label, a Primer Label) and
//   button[data-testid=comment-header-hamburger][aria-haspopup=true], the three-dot menu. Its menu is drawn in #__primerPortalRoot__
//   only while open: ul[role=menu][aria-labelledby=<the button's id>] (tests/fixtures/react-menu-files.html is that markup)
// GitHub's Comments side panel on the same page (#docked-side-panel-content) draws each thread again as a card:
//   article > h2 (a link with the file path, "Line 37") and div#paneldiscussion_r<databaseId> with the same node id, header and menu
// Conversation tab (classic markup, tests/fixtures/classic-menu-conversation.html):
//   review-thread-collapsible.js-comment-container > a.text-mono (the file path), table.diff-table (the last four lines), then
//   div#discussion_r<id>.js-pending-review-comment with span.Label "Pending" and details > summary + details-menu[role=menu][src]
//   the menu holds an include-fragment until it is first opened; the edit form (and the raw text) arrives with it
// Class names carry a hashed suffix: only the prefix, the id, data-testid and role are matched, never the hash.
// The marker is parsed as scripts/shared/pending.py parses it.
interface PrrComment { id: string; nodeId: string; flavour: 'react' | 'classic'; container: HTMLElement; bodyEl: HTMLElement | null; insertAfter: HTMLElement | null }
interface PrrKebab { button: HTMLElement; details: HTMLElement | null }
interface PrrAnchorsComments {
  learnPaths(list: Iterable<string | null | undefined>): Promise<void>;
  all(): PrrComment[];
  boxOf(el: Node | null): HTMLElement | null;
  surface(c: PrrComment): 'diff' | 'panel' | 'conversation';
  describe(n: HTMLElement): PrrComment;
  kinds(list: PrrComment[]): 'react+classic' | 'react' | 'classic' | 'none';
  rawField(c: PrrComment): HTMLTextAreaElement | null;
  raw(c: PrrComment): string;
  isPending(c: PrrComment): boolean;
  pendingLabels(): HTMLElement[];
  /** diff-<sha256 of the path>, or '' until that hash has been worked out, which this starts */
  anchorOf(path: string): string;
  pathOf(c: PrrComment): string;
  lineOf(c: PrrComment): number;
  after(c: PrrComment): HTMLElement | null;
  pendingLabel(c: PrrComment): HTMLElement | null;
  header(c: PrrComment): HTMLElement | null;
  placeLabel(c: PrrComment, label: HTMLElement): boolean;
  kebab(c: PrrComment): PrrKebab | null;
  classicMenu(details: Element): HTMLElement | null;
  menuButton(menu: Element): HTMLElement | null;
  lineText(c: PrrComment): string;
  drawnText(c: PrrComment): string;
  marker(raw: string): { version: number; review: string; finding: string } | null;
  withoutMarker(raw: string): string;
}
(function (PRR: Prr) {
  'use strict';
  const C = (PRR.anchors.comments = {} as PrrAnchorsComments);
  const ID = /^(?:panel)?(?:discussion_)?r(\d+)$/;
  const CARD = 'review-thread-collapsible, .js-resolvable-timeline-thread-container';
  const OURS = '.prr-label, .prr-under';
  const SAFE = /^[A-Za-z0-9._:/#@+-]{1,120}$/;
  const REACT_BOX = '[class*="ReviewThreadContainer__"], [data-marker-navigation-comment-id], [data-testid="review-thread"]';
  const text = (n: Node) => (n.textContent || '').replace(/\s+/g, ' ').trim();
  const hasClass = (n: Element, prefix: string) => (' ' + (n.getAttribute('class') || '')).includes(' ' + prefix);
  // The text an element holds itself, without the text of its children.
  const ownText = (n: Node) => Array.from(n.childNodes).filter((k) => k.nodeType === 3).map((k) => k.textContent).join(' ').replace(/\s+/g, ' ').trim();
  const isReact = (n: Element) => !!(n.hasAttribute('data-marker-navigation-comment-id') || /(^| )ReviewThreadContainer__/.test(n.getAttribute('class') || '') || n.closest(REACT_BOX));

  // The sha-256 of each known path, hex: the React page names a file only by this. Filled by C.learnPaths.
  const paths = new Map<string, string>();
  C.learnPaths = async function (list) {
    const enc = new TextEncoder();
    for (const p of list) {
      if (!p || Array.from(paths.values()).includes(p)) continue;
      const hex = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', enc.encode(p)))).map((b) => b.toString(16).padStart(2, '0')).join('');
      paths.set('diff-' + hex, p);
    }
  };

  C.anchorOf = function (path) {
    for (const [anchor, known] of paths) if (known === path) return anchor;
    void C.learnPaths([path]);
    return '';
  };
  // Hashes the names a comment's file header shows. Only a name that gives the anchor's hash is used, so a shortened
  // name or a renamed file's two never stand in for the path. The page is drawn again once the path is known.
  function learnShown(anchor: string, cell: Element) {
    const header = PRR.anchors.header.fileHeader(cell);
    if (header) void C.learnPaths(PRR.anchors.header.names(header)).then(() => { if (paths.has(anchor)) PRR.loop.schedule(); });
  }

  // One entry for each review comment on the page, outermost element first: {id, nodeId, flavour, container, bodyEl, insertAfter}.
  const isBox = (n: Element) => (ID.test(n.id) || n.hasAttribute('data-marker-navigation-comment-id')) && !n.hasAttribute('data-marker-navigation-thread-reply');
  const everyComment = PRR.anchors.kept(() => {
    const found: HTMLElement[] = [];
    document.querySelectorAll<HTMLElement>('[id^="r"], [id^="discussion_r"], [id^="paneldiscussion_r"], [data-marker-navigation-comment-id]').forEach((n) => {
      // in page order, so only the last box found can hold this one
      if (!isBox(n) || (found.length && found[found.length - 1]!.contains(n))) return;
      found.push(n);
    });
    return found.map((n) => C.describe(n));
  });
  C.all = () => everyComment().slice();
  // The comment an element sits in (its outermost container), or null: a three-dot button or a menu names its comment this way.
  C.boxOf = function (el) {
    let box: HTMLElement | null = null;
    for (let n = el as HTMLElement | null; n && n.nodeType === 1; n = n.parentElement) if (isBox(n)) box = n;
    return box;
  };
  // Where a comment is drawn: 'diff' (in the file's diff), 'panel' (GitHub's Comments side panel) or 'conversation' (a thread card on the Conversation tab).
  C.surface = function (c) {
    if (/^panel/.test(c.container.id) || c.container.closest('#docked-side-panel-content')) return 'panel';
    return c.flavour === 'classic' && !c.container.closest('tr') && c.container.closest(CARD) ? 'conversation' : 'diff';
  };
  C.describe = function (n) {
    const flavour = isReact(n) ? 'react' : 'classic';
    const bodyEl = flavour === 'react' ? n.querySelector<HTMLElement>('[class*="BodyHTMLContainer__"] .markdown-body, .markdown-body') : (n.querySelector<HTMLElement>('.js-comment-body') || n.querySelector<HTMLElement>('.comment-body'));
    return { id: (n.id.match(ID) || [])[1] || '', nodeId: n.getAttribute('data-marker-navigation-comment-id') || '', flavour, container: n, bodyEl, insertAfter: flavour === 'react' ? reactSlot(n) : bodyEl };
  };
  // The element an open panel follows on the React page: the comment's own child that holds the text and the reactions (ReviewThreadWrapper__).
  // It is a block child of the comment and stays while the comment is edited. Without it, the child that holds the text box.
  function reactSlot(n: Element): HTMLElement | null {
    const kids = Array.from(n.children as HTMLCollectionOf<HTMLElement>);
    const box = n.querySelector<HTMLElement>('[class*="BodyHTMLContainer__"]');
    return kids.find((k) => hasClass(k, 'ReviewThreadWrapper__')) || kids.find((k) => box && k.contains(box)) || box;
  }
  C.kinds = function (list) {
    const n = (k: string) => list.filter((c) => c.flavour === k).length;
    return n('react') ? (n('classic') ? 'react+classic' : 'react') : (list.length ? 'classic' : 'none');
  };

  C.rawField = (c) => c.container.querySelector('textarea');
  C.raw = (c) => { const t = C.rawField(c); return t ? t.value || '' : ''; };
  // Pending: the classic page's is-pending class, or a label whose whole text is the word "Pending". The React label holds a dot icon
  // beside the word, so child elements are allowed when they add no text. A box with other words in it, the comment's own text and our own labels never count.
  const NOT_A_LABEL = '.markdown-body, .comment-body, ' + OURS;
  const isPendingLabel = (n: Element, box: Element) => {
    if (ownText(n) !== 'Pending' || text(n) !== 'Pending') return false;
    const around = n.closest(NOT_A_LABEL);
    return !(around && box.contains(around));
  };
  C.isPending = (c) => c.container.classList.contains('is-pending') ||
    Array.from(c.container.querySelectorAll('span, summary, small, div, strong, b')).some((n) => isPendingLabel(n, c.container));
  // Every Pending label GitHub draws in a diff, whether or not a comment was found around it. The self-check in content/selfcheck.js
  // compares this with the pending comments: labels on the page and no pending comment means these selectors no longer fit.
  const LABELS = '[data-testid="pending-badge"], [class*="Label"], [data-testid="comment-header"] :is(span, strong, b, small), .timeline-comment-header :is(span, strong, b, small)';
  const LABEL_AREA = 'table, .file, [data-testid="review-thread"]';
  const labels = PRR.anchors.kept(() => Array.from(document.querySelectorAll<HTMLElement>(LABELS)).filter((n) => text(n) === 'Pending' &&
    !Array.from(n.children).some((k) => text(k) === 'Pending') && n.closest(LABEL_AREA) && !n.closest(NOT_A_LABEL)));
  C.pendingLabels = () => labels().slice();
  // The heading of a card in the Comments side panel: a link with the file path (wrapped in left-to-right marks) and "Line 37".
  const panelHeading = (c: PrrComment) => { const card = c.container.closest('article'); return card ? card.querySelector('h2') : null; };
  C.pathOf = function (c) {
    if (c.flavour === 'react') {
      const cell = c.container.closest('[data-line-anchor]');
      // diff-<sha256 of the path>, and on a line's cell the side and the line after it (R37)
      const anchor = cell ? cell.getAttribute('data-line-anchor')!.replace(/^(diff-[0-9a-f]{64})[LR]\d+$/, '$1') : '';
      if (anchor) {
        const known = paths.get(anchor);
        if (!known) learnShown(anchor, cell!);
        return known || '';
      }
      const heading = panelHeading(c);
      const link = heading ? heading.querySelector('a') : null;
      return link ? text(link).replace(/[\u200e\u200f]/g, '').trim() : '';
    }
    const f = c.container.closest('[data-tagsearch-path]');
    if (f) return f.getAttribute('data-tagsearch-path')!;
    // a thread card on the Conversation tab names its file in a link above the lines
    const card = c.container.closest(CARD);
    const link = card ? card.querySelector('a.text-mono') : null;
    return link ? text(link) : '';
  };
  // The column a table cell starts in.
  const columnOf = (cell: HTMLTableCellElement) => {
    let at = 0;
    for (let n = cell.previousElementSibling as HTMLTableCellElement | null; n; n = n.previousElementSibling as HTMLTableCellElement | null) at += n.colSpan;
    return at;
  };
  // The line of the thread: the number of the nearest diff line above it, from the comment's own side in split view, or on the React page the number in the cell's line key.
  // A card of the Comments side panel names its line in an element of its own after the path ("Line 37", or "Lines 30 to 37"), and the
  // heading's text runs the two together with no space ("src/file.tsLine 37"). The element is read alone, and its last number is the commented line.
  const LINE_LABEL = /^\s*Lines? (\d+)(?:\D+(\d+))?\s*$/;
  function panelLine(heading: Element) {
    const labels = Array.from(heading.children).map((node) => LINE_LABEL.exec(text(node))).filter(Boolean) as RegExpExecArray[];
    const m = labels.length ? labels[labels.length - 1] : /Lines? (\d+)(?:\D+(\d+))?\s*$/.exec(text(heading));
    return m ? parseInt(m[2] || m[1]!, 10) || 0 : 0;
  }
  C.lineOf = function (c) {
    if (c.flavour === 'react') {
      const cell = c.container.closest('[data-diff-line-key]');
      const heading = cell ? null : panelHeading(c);
      if (heading) return panelLine(heading);
      if (!cell) return 0;
      const m = (cell.getAttribute('data-diff-line-key') || '').match(cell.getAttribute('data-diff-side') === 'left' ? /-l:(\d+)/ : /-r:(\d+)/);
      return m ? parseInt(m[1]!, 10) : 0;
    }
    const card = c.container.closest('tr') ? null : c.container.closest(CARD);
    if (card) {
      // a thread card on the Conversation tab ends its lines on the commented one
      const cells = card.querySelectorAll('table.diff-table td[data-line-number]');
      return cells.length ? parseInt(cells[cells.length - 1]!.getAttribute('data-line-number')!, 10) || 0 : 0;
    }
    // in split view the comment's cell covers one side's columns; in unified it covers both, and the new number is last
    const own = c.container.closest('td');
    const from = own ? columnOf(own) : 0, to = own ? from + own.colSpan : Infinity;
    for (let row = c.container.closest('tr'); row; row = row.previousElementSibling as HTMLTableRowElement | null) {
      const numbered = Array.from(row.querySelectorAll<HTMLTableCellElement>('td[data-line-number]'));
      const under = numbered.filter((cell) => columnOf(cell) >= from && columnOf(cell) < to);
      const cells = under.length ? under : numbered;
      if (cells.length) return parseInt(cells[cells.length - 1]!.getAttribute('data-line-number')!, 10) || 0;
    }
    return 0;
  };
  // Where an open panel goes: after this element, as a sibling of GitHub's own elements and never inside the drawn text.
  C.after = (c) => c.insertAfter;
  // GitHub's own Pending label of a comment, or null. The labels this extension adds sit beside it.
  C.pendingLabel = (c) => c.container.querySelector<HTMLElement>('[data-testid="pending-badge"]') ||
    Array.from(c.container.querySelectorAll<HTMLElement>('span, summary, small, strong, b')).find((n) => isPendingLabel(n, c.container)) || null;
  C.header = function (c) {
    const label = C.pendingLabel(c);
    return c.container.querySelector<HTMLElement>('[data-testid="comment-header"], .timeline-comment-header') || (label ? label.parentElement : null);
  };
  // Our label goes right after the author's name, where GitHub labels its own AI reviewer; without a name, among GitHub's own
  // labels, left of the three dots. False when there is no such place.
  C.placeLabel = function (c, label) {
    label.classList.toggle('prr-label-primer', c.flavour === 'react');
    const author = c.container.querySelector(c.flavour === 'react' ? 'a[data-testid="avatar-link"]' : '.timeline-comment-header a.author, h3 a.author');
    // the Overview page draws GitHub's Pending pill in a group at the far right, so ours sits left of it there
    const badges = c.container.querySelector('[class*="activityHeader__"] [class*="BadgesGroupContainer__"]');
    if (badges) {
      badges.prepend(label);
      label.style.margin = '0';
      return true;
    }
    if (author) {
      (author.parentElement!.tagName === 'STRONG' ? author.parentElement! : author).after(label);
      label.style.margin = '0 0 0 var(--base-size-4, 4px)';
      return true;
    }
    const pending = c.flavour === 'react' ? c.container.querySelector('[data-testid="pending-badge"]') : C.pendingLabel(c);
    let margin = '0 4px';
    if (pending) {
      // before the React badge the row's own gap sets it apart, and on a line of its own it starts where the row does
      margin = c.flavour === 'react' ? '0' : '0 0 0 4px';
      if (c.flavour === 'react') pending.before(label); else pending.after(label);
    } else if (c.flavour === 'react') {
      const group = c.container.querySelector('[class*="BadgesGroupContainer__"]');
      const dots = c.container.querySelector('[class*="ActionsButtonsContainer__"]');
      if (group) group.append(label);
      else if (dots) dots.before(label);
      else return false;
    } else {
      // the classic row is reversed: after the dots in the markup is left of them on screen
      const actions = c.container.querySelector('.timeline-comment-actions');
      if (!actions) return false;
      actions.after(label);
    }
    label.style.margin = margin;
    return true;
  };
  // The three-dot menu of a comment: {button, details}. On the React page the button opens a menu drawn elsewhere (C.menuButton
  // names it from the menu); on the classic markup the button is the summary of a details element that holds the menu.
  const CLASSIC_MENU = ':scope > details-menu, :scope > [role="menu"]';
  C.kebab = function (c) {
    if (c.flavour === 'react') {
      const button = c.container.querySelector<HTMLElement>('[data-testid="comment-header-hamburger"]') ||
        Array.from(c.container.querySelectorAll<HTMLElement>('[data-testid="comment-header"] button[aria-haspopup="true"]')).find((b) => /^Actions\b/.test(b.getAttribute('aria-label') || ''));
      return button ? { button, details: null } : null;
    }
    const all = Array.from(c.container.querySelectorAll<HTMLElement>('details')).filter((d) => d.querySelector(':scope > summary') && d.querySelector(CLASSIC_MENU));
    const details = all.find((d) => d.closest('.timeline-comment-actions')) || all.find((d) => d.querySelector(':scope > summary .octicon-kebab-horizontal')) ||
      all.find((d) => d.querySelector(':scope > summary[aria-haspopup="menu"]'));
    return details ? { button: details.querySelector<HTMLElement>(':scope > summary')!, details } : null;
  };
  C.classicMenu = (details) => details.querySelector<HTMLElement>(CLASSIC_MENU);
  // The button a React menu belongs to: the menu names it in aria-labelledby.
  C.menuButton = (menu) => { const id = menu.getAttribute('aria-labelledby'); return id ? document.getElementById(id) : null; };
  // The code on the commented line as the page draws it, or '' when the page does not show it.
  C.lineText = function (c) {
    const of = (n: Node | null | undefined) => (n ? (n.textContent || '').replace(/\s+/g, ' ').trim() : '');
    if (c.flavour === 'react') {
      const cell = c.container.closest('td[data-diff-cell="text"], [data-line-anchor]');
      const own = (sel: string) => (cell ? Array.from(cell.querySelectorAll(sel)).find((n) => !n.closest('[data-testid="review-thread"]')) : null);
      if (cell) return of(own('[data-diff-text-inner]') || own('code'));
      const card = c.container.closest('article');
      const rows = card ? card.querySelectorAll('table tbody tr') : [];
      return rows.length ? of(rows[rows.length - 1]!.querySelector('td:last-child [class*="diffTextInner"], td:last-child code')) : '';
    }
    const card = c.container.closest('tr') ? null : c.container.closest(CARD);
    if (card) { const cells = card.querySelectorAll('table.diff-table td.blob-code'); return of(cells[cells.length - 1]); }
    for (let row = c.container.closest('tr'); row; row = row.previousElementSibling as HTMLTableRowElement | null) {
      if (row.querySelector('td[data-line-number]')) return of(row.querySelector('td.blob-code'));
    }
    return '';
  };
  C.drawnText = (c) => (c.bodyEl ? c.bodyEl.textContent! : '');

  // The marker of a comment as {version, review, finding}, or null: the last one of a version this code knows.
  C.marker = function (raw) {
    const known = PRR.marks.parse(raw).filter((m) => m.version === 1 && [m.review, m.finding].every((v) => v !== null && SAFE.test(v) && !v.includes('--'))).pop();
    return known ? { version: 1, review: known.review!, finding: known.finding! } : null;
  };
  C.withoutMarker = (raw) => PRR.marks.strip(raw).trim();
})(self.PRR);
