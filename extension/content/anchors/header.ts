// Where the extension's page-level buttons and the progress strip go. Each answers null when GitHub's own control is not found,
// and then nothing is drawn there.
interface PrrPlace { parent: Node; before: Node | null }
interface PrrAnchorsHeader {
  actions(): PrrPlace | null;
  stickyBar(): HTMLElement | null;
  stripPlace(): PrrPlace | null;
  firstFile(): HTMLElement | null;
  files(): HTMLElement[];
  fileName(file: Element): string;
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

  // { parent, before }: before may be null, for the end of parent.
  H.actions = PRR.anchors.kept(function () {
    // Overview keeps a second Submit review in a bar that shows only on scroll: ours go in the header that is always there
    const overview = !!one('[class*="constrainedHeader"]') && !H.firstFile();
    const react = overview ? null : one('button[class*="ReviewMenuButton"]');
    if (react) return { parent: react.parentNode!, before: react };
    const classic = one('button.js-reviews-toggle');
    if (classic) {
      const item = classic.closest('.diffbar-item') || classic.parentNode!;
      return { parent: item.parentNode!, before: item };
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

  // the bar GitHub keeps at the top of Files changed, or null
  H.stickyBar = () => {
    const slot = H.actions();
    return slot ? (slot.parent as Element).closest<HTMLElement>('section[class*="stickyHeader__"], .pr-toolbar') : null;
  };
  // Where the progress strip goes. On classic GitHub it is the second row of the toolbar, so the two are one box that sticks.
  // Elsewhere it goes before the list of files, so that the list's own spacing is not part of it.
  H.stripPlace = () => {
    const toolbar = H.stickyBar();
    if (toolbar && toolbar.matches('.pr-toolbar') && H.firstFile()) return { parent: toolbar, before: null };
    let before = one('[data-testid="progressive-diffs-list"]') || H.firstFile();
    // the strip stays stuck only as far as its parent reaches, so never inside classic GitHub's box for a file or a batch
    while (before && before.parentElement!.matches('copilot-diff-entry, .js-diff-progressive-container')) before = before.parentElement;
    return before ? { parent: before.parentNode!, before } : null;
  };

  // the first file of Files changed, on both kinds of page
  const FILES = '.file[data-tagsearch-path], [id^="diff-"][role="region"]';
  H.firstFile = () => one(FILES);
  H.files = () => Array.from(document.querySelectorAll<HTMLElement>(FILES));
  const bare = (node: { textContent?: string | null }) => (node.textContent || '').replace(/[\u200e\u200f]/g, '').trim();
  H.fileName = (file) => file.getAttribute('data-tagsearch-path') || bare(file.querySelector('h3') || {});
  // Path -> the first file that states it. Reads every file once: build it once to look up many paths.
  H.fileIndex = () => {
    const index = new Map<string, HTMLElement>();
    H.files().forEach((n) => [n.getAttribute('data-tagsearch-path'), ...Array.from(n.querySelectorAll('h3, a'), bare)]
      .forEach((name) => { if (name && !index.has(name)) index.set(name, n); }));
    return index;
  };
  H.file = (path) => H.fileIndex().get(path);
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
    return name && /^(un)?resolve( conversation)?$/i.test(name) ? button : null;
  };

  // where GitHub's own Files changed tab goes
  H.filesLink = (ctx) => {
    const base = '/' + ctx.owner + '/' + ctx.repo + '/pull/' + ctx.pr;
    const tab = Array.from(document.querySelectorAll('a[href]')).find((a) => [base + '/files', base + '/changes'].includes(a.getAttribute('href')!));
    return tab ? tab.getAttribute('href')! : base + '/files';
  };
})(self.PRR);
