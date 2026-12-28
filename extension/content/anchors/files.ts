// A file's header on the Files changed page (U12). find() returns one element per file the page has drawn.
// Classic: .file-header[data-path]. The React page names the path in the header's link and in the id diff-<sha256 of the path>.
// React page, as seen signed in (tests/fixtures/react-files.html): div#diff-<sha256> > div.diffHeaderWrapper__<hash> > div.diff-file-header__<hash>
// > [collapse button] [div.file-path-section__<hash>: h3 > a > code, copy and expand buttons] [div: diffstat, Viewed, comment, menu].
interface PrrAnchorsFiles extends PrrScanner {
  pathOf(header: Element | null | undefined): string;
  shaOf(header: Element | null | undefined): string;
  chipHost(header: Element): { parent: Element; before: Node | null };
  VIEWED: string;
  viewed(): { file: HTMLElement; on: boolean }[];
  viewedTotals(): { viewed: number; total: number } | null;
  treeLinks(): Map<string, HTMLAnchorElement>;
}
(function (PRR: Prr) {
  'use strict';
  const F = (PRR.anchors.files = { version: '1' } as PrrAnchorsFiles);
  // Tries each candidate in order. elements: the first that finds anything. by: its selector.
  const scan = (list: PrrCandidates): PrrScan => {
    const tried = list.map(([by, fn]) => { let nodes: HTMLElement[] = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel: string) => () => document.querySelectorAll<HTMLElement>(sel);

  F.candidates = [
    ['div[class*="diffHeaderWrapper"]', all('div[class*="diffHeaderWrapper"]')],
    ['.file-header[data-path]', all('.file-header[data-path]')],
    ['.file[data-tagsearch-path] .file-header', all('.file[data-tagsearch-path] .file-header')],
    ['[data-testid=file-header]', all('[data-testid="file-header"]')],
    ['[class*="DiffFileHeader"]', all('[class*="DiffFileHeader"]')],
    // the header is the child of the diff box that holds the name, never the box itself: a chip put in the box sits outside the header
    ['div[id^=diff-] > :has(h3)', () => Array.from(document.querySelectorAll<HTMLElement>('div[id^="diff-"]')).filter((n) => /^diff-[0-9a-f]{64}$/.test(n.id))
      .map((box) => Array.from(box.children as HTMLCollectionOf<HTMLElement>).find((c) => !c.querySelector('table') && c.querySelector('h3'))).filter(Boolean) as HTMLElement[]]
  ];
  F.find = () => scan(F.candidates);

  // The path a header states, or ''. Used by the page code.
  F.pathOf = (header) => {
    if (!header) return '';
    const own = header.getAttribute('data-path') || (header.closest('[data-tagsearch-path]') || header).getAttribute('data-tagsearch-path');
    if (own) return own;
    const link = header.querySelector('h3 a, a[href^="#diff-"], [data-testid="file-name"]');
    // the React page starts the name with a left-to-right mark, which is not part of the path
    return link ? (link.getAttribute('title') || link.textContent || '').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '').trim() : '';
  };

  // The sha256 in the diff's id (diff-<sha256 of the path>), or ''. The React page's header may state a renamed file's two paths.
  F.shaOf = (header) => {
    const box = header && header.closest ? header.closest('[id^="diff-"]') : null;
    const m = box ? /^diff-([0-9a-f]{64})$/.exec(box.id) : null;
    return m ? m[1]! : '';
  };

  // Where a chip goes: after the file name. Classic: the end of .file-info. React page: the end of the box that holds the
  // heading and its copy button (file-path-section), so the chip reads "name, copy, expand, Not reviewed" and stays left of the diffstat.
  F.chipHost = (header) => {
    const info = header.querySelector('.file-info');
    if (info) return { parent: info, before: null };
    const heading = header.querySelector('h3');
    if (!heading) return { parent: header, before: null };
    const section = heading.parentElement;
    if (section && section !== header && header.contains(section)) return { parent: section, before: null };
    return { parent: header, before: heading.nextSibling };
  };

  // GitHub's own Viewed control: a toggle button on the React page, a checkbox on the classic one
  F.VIEWED = 'button[aria-pressed][aria-label="Viewed" i], button[aria-pressed][aria-label="Not Viewed" i], input.js-reviewed-checkbox';
  // every file on the page that has one, in page order
  F.viewed = () => Array.from(document.querySelectorAll<HTMLElement>(F.VIEWED)).flatMap((node) => {
    const file = PRR.anchors.header.fileOf(node);
    return file ? [{ file, on: node.matches('input') ? (node as HTMLInputElement).checked : node.getAttribute('aria-pressed') === 'true' }] : [];
  });
  // GitHub's own "3 / 12 viewed" in its bar, or null
  F.viewedTotals = () => {
    const bar = PRR.anchors.header.stickyBar();
    for (const node of bar ? bar.querySelectorAll('*') : []) {
      const m = /^([\d,]+) ?\/ ?([\d,]+) (?:files )?viewed$/i.exec((node.textContent || '').replace(/\s+/g, ' ').trim());
      if (m) return { viewed: Number(m[1]!.replace(/,/g, '')), total: Number(m[2]!.replace(/,/g, '')) };
    }
    return null;
  };
  // the file tree's links by the hash of the path they lead to, in the tree's order
  F.treeLinks = () => {
    const links = new Map<string, HTMLAnchorElement>();
    document.querySelectorAll<HTMLAnchorElement>('a[href^="#diff-"]').forEach((a) => {
      const m = /^#diff-([0-9a-f]{64})$/.exec(a.getAttribute('href')!);
      if (m && !links.has(m[1]!) && !PRR.anchors.header.inFile(a)) links.set(m[1]!, a);
    });
    return links;
  };
})(self.PRR);
