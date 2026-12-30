// Where the extension's page-level buttons and the progress strip go. Each answers null when GitHub's own control is not found,
// and then nothing is drawn there.
// lead: before is GitHub's codespace control, which stays beside its review button
interface PrrPlace { parent: Node; before: Node | null; lead?: boolean }
interface PrrAnchorsHeader {
  actions(): PrrPlace | null;
  stickyBar(): HTMLElement | null;
  overviewBar(node: Element): HTMLElement | null;
  firstFile(): HTMLElement | null;
  files(): HTMLElement[];
  /** the whole path the classic page states on a file, or '': the newer page states only a name to read */
  statedPath(file: Element): string;
  fileName(file: Element): string;
  /** the names a file or its header shows, as headings and links */
  names(node: Element): string[];
  fileIndex(): Map<string, HTMLElement>;
  file(path: string): HTMLElement | undefined;
  expander(file: Element): HTMLElement | null;
  loader(file: Element): HTMLButtonElement | null;
  fileHeader(node: Element): HTMLElement | null;
  inFile(node: Element): boolean;
  fileOf(node: Element): HTMLElement | null;
  fileHeads: string;
  linesDrawn(file: Element): boolean;
  resolveButton(node: Element | null | undefined): HTMLButtonElement | null;
  filesLink(ctx: { owner: string; repo: string; pr: string }): string;
}
(function (PRR: Prr) {
  'use strict';
  const H = (PRR.anchors.header = {} as PrrAnchorsHeader);
  const one = (selector: string) => document.querySelector<HTMLElement>(selector);

  const CODESPACE = /review in codespace/i;
  const beside = (item: Node): PrrPlace => {
    let node = (item as Element).previousElementSibling;
    while (node && !CODESPACE.test(node.textContent || '')) node = node.previousElementSibling;
    return { parent: item.parentNode!, before: node || item, lead: !!node };
  };

  // { parent, before }: before may be null, for the end of parent.
  H.actions = PRR.anchors.kept(function () {
    const overview = !!one('[class*="constrainedHeader"]') && !H.firstFile();
    // Overview's bar is there from the start and GitHub fills it as you scroll: ours are on it in both states, before its Submit review
    const top = overview ? one('[class*="StickyHeaderSlotPersistent"] [class*="StickyHeaderSlotBar"]') : null;
    if (top) {
      const submit = top.querySelector<HTMLElement>('button[class*="ReviewMenuButton"]');
      return submit ? beside(submit) : { parent: top, before: null };
    }
    const react = overview ? null : one('button[class*="ReviewMenuButton"]');
    if (react) return beside(react);
    const classic = one('button.js-reviews-toggle');
    if (classic) {
      const item = classic.closest('.diffbar-item') || classic.parentNode!;
      return beside(item);
    }
    const group = Array.from(document.querySelectorAll<HTMLElement>('[data-component="PH_Actions"]')).find((n) => !n.closest('[class*="stickyHeader__"]'));
    if (!group) {
      const title = one('.gh-header-show .gh-header-actions');
      return title ? { parent: title, before: null } : null;
    }
    let code: Node | null = Array.from(group.querySelectorAll('button')).find((b) => (b.textContent || '').trim() === 'Code') || null;
    while (code && code.parentNode !== group) code = code.parentNode;
    return { parent: group, before: code };
  });

  // the bar at the top of Overview that holds this node, or null
  H.overviewBar = (node) => (H.firstFile() ? null : node.closest<HTMLElement>('[class*="StickyHeaderSlotBar"]'));
  // the bar GitHub keeps at the top of Files changed, or null
  H.stickyBar = () => {
    const slot = H.actions();
    // Overview's bar is not one that files or messages stick under
    return slot && !H.overviewBar(slot.parent as Element) ? (slot.parent as Element).closest<HTMLElement>('section[class*="stickyHeader__"], .pr-toolbar') : null;
  };
  // the first file of Files changed, on both kinds of page
  const FILES = '.file[data-tagsearch-path], [id^="diff-"][role="region"]';
  H.firstFile = () => one(FILES);
  H.files = () => Array.from(document.querySelectorAll<HTMLElement>(FILES));
  const bare = (node: { textContent?: string | null }) => (node.textContent || '').replace(/[\u200e\u200f]/g, '').trim();
  H.statedPath = (file) => file.getAttribute('data-tagsearch-path') || '';
  H.fileName = (file) => H.statedPath(file) || bare(file.querySelector('h3') || {});
  // Path -> the first file that states it. Reads every file once: build it once to look up many paths.
  H.names = (node) => Array.from(node.querySelectorAll('h3, a'), bare).filter(Boolean);
  H.fileIndex = () => {
    const index = new Map<string, HTMLElement>();
    H.files().forEach((n) => [n.getAttribute('data-tagsearch-path'), ...H.names(n)]
      .forEach((name) => { if (name && !index.has(name)) index.set(name, n); }));
    return index;
  };
  // A header that does not show the path as it is (a renamed or shortened name) is found by the hash in the file's id.
  H.file = (path) => {
    const named = H.fileIndex().get(path);
    if (named || !path) return named;
    const anchor = PRR.anchors.comments.anchorOf(path);
    return anchor ? H.files().find((n) => n.id === anchor) : undefined;
  };
  // the control that opens a closed file, never the one that expands every line of an open one
  const named = (button: Element) => button.getAttribute('aria-label') || (document.getElementById(button.getAttribute('aria-labelledby') || '') || {}).textContent || '';
  H.expander = (file) => file.querySelector<HTMLElement>('.js-details-target[aria-expanded="false"]') || Array.from(file.querySelectorAll('button')).find((b) => named(b).trim() === 'Expand file') || null;
  H.loader = (file) => Array.from(file.querySelectorAll('button')).find((b) => /^load diff$/i.test((b.textContent || '').trim())) || null;
  H.fileHeader = (node) => {
    const file = node.closest(FILES);
    return file ? file.querySelector<HTMLElement>('[class*="diffHeaderWrapper__"], .file-header') : null;
  };
  H.inFile = (node) => !!node.closest(FILES);
  H.fileOf = (node) => node.closest<HTMLElement>(FILES);
  // the sticky headers of the files, as one selector for a style rule
  H.fileHeads = ':is(.file-header, [class*="diffHeaderWrapper__"])';

  // true when an open file has its lines on the page, so a comment missing from it is hidden and not still to load
  H.linesDrawn = (file) => !!file.querySelector('td[data-diff-cell], td.blob-code, td.blob-num, [class*="diffLineRow"]');

  // the Resolve or Unresolve button that was clicked, by its icon's name or its own words, or null
  H.resolveButton = (node) => {
    const button = node && node.closest ? node.closest('button') : null;
    const name = button && (named(button).trim() || (button.textContent || '').trim());
    return name && /^(un)?resolve( conversation)?( in .+, lines? \d+.*)?$/i.test(name) ? button : null;
  };

  // where GitHub's own Files changed tab goes
  H.filesLink = (ctx) => {
    const base = '/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr;
    const tab = Array.from(document.querySelectorAll('a[href]')).find((a) => [base + '/files', base + '/changes'].includes(a.getAttribute('href')!));
    return tab ? tab.getAttribute('href')! : base + '/files';
  };
})(self.PRR);
