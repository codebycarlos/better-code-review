// The Checks tab (U11): the left list of check suites and the right pane. find() returns the left list.
// As seen signed in (tests/fixtures/checks-page.html holds the same structure):
//   div.actions-grid-container > aside.js-check-suites-sidebar[aria-label="Check suites"] + section[aria-label="Check run summary"]
//   aside > div#check_suite_<n>.js-updatable-content (one per suite, some empty; GitHub redraws each on its own)
//         > details#sidebar_check_suite_<n>.checks-list-item.Details-element.details-reset
//           > summary.checks-list-item > div > [span: the two chevrons] [span.h5: the suite's name]
//           > div.border-bottom.color-bg-subtle > div.checks-list-item (a row; .selected and #js-selected-check-run when picked)
//             > div.checks-list-item-name > div > [span.checks-list-item-icon > div > svg.octicon] [span > a.SideNav-subItem > span: the name]
// The list holds no ul, ol or li.
// only list is set when it is null
interface PrrRowTemplate {
  list: Element | null; suite: HTMLElement; summary: Element; head: Element; chevrons: Element; title: Element; name: Element | null;
  body: HTMLElement; row: HTMLElement; toLink: HTMLElement[]; link: HTMLAnchorElement; toIcon: HTMLElement[]; icon: SVGSVGElement;
}
interface PrrAnchorsChecks extends PrrScanner {
  pane(): PrrScan;
  rows(list: Element | null | undefined): HTMLElement[];
  SELECTED: string;
  ICON: { base: string[]; success: string; neutral: string };
  NAME_LINK: string;
  jobs(list: Element | null | undefined): HTMLAnchorElement[];
  jobKey(href: unknown): string;
  suiteOf(link: Element | null | undefined): { box: HTMLDetailsElement | null; head: HTMLElement | null; title: HTMLAnchorElement | null };
  rowTemplate(section: Element | null | undefined): PrrRowTemplate;
  head(): string;
}
(function (PRR: Prr) {
  'use strict';
  const K = (PRR.anchors.checks = { version: '2' } as PrrAnchorsChecks);
  // Tries each candidate in order. elements: the first that finds anything. by: its selector.
  const scan = (list: PrrCandidates): PrrScan => {
    const tried = list.map(([by, fn]) => { let nodes: HTMLElement[] = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel: string) => () => document.querySelectorAll<HTMLElement>(sel);

  K.candidates = [
    ['aside[aria-label="Check suites"]', all('aside[aria-label="Check suites"]')],
    ['[aria-label="Check suites"]', all('[aria-label="Check suites"]')],
    ['.js-check-suites-sidebar', all('.js-check-suites-sidebar')]
  ];
  K.find = () => scan(K.candidates);

  // The pane GitHub swaps on every pick, and its neighbours.
  K.pane = () => scan([
    ['section[aria-label="Check run summary"]', all('section[aria-label="Check run summary"]')],
    ['[aria-label="Check run summary"]', all('[aria-label="Check run summary"]')],
    ['[aria-label*="Check run"]', all('[aria-label*="Check run"]')]
  ]);
  // The rows of the left list: one per check run. GitHub marks the picked one with the class "selected".
  const ROW = 'div.checks-list-item';
  K.rows = (list) => (list ? Array.from(list.querySelectorAll<HTMLElement>(ROW)) : []);
  K.SELECTED = 'selected';
  // GitHub's classes for a row's status icon: the two every icon carries, and the colour per outcome
  K.ICON = { base: ['octicon', 'selected-color-white'], success: 'color-fg-success', neutral: 'color-fg-muted' };
  // on a suite's name when GitHub makes it a link to the workflow run
  K.NAME_LINK = 'Link--primary';

  // A job's own row in the left list: the link to its run and job, as GitHub Actions addresses them. Seen signed in on a real pull request:
  // aside[aria-label="Check suites"] > div#check_suite_N > details#sidebar_check_suite_N > summary (the workflow) and one such link per job.
  K.jobs = (list) => (list ? Array.from(list.querySelectorAll<HTMLAnchorElement>('a[href*="/actions/runs/"][href*="/job/"]')) : []);
  // "<run>/<job>" from a job's address, the same in GitHub's row and in the link `gh pr checks` gives. '' when the address names no job.
  K.jobKey = (href) => { const m = /\/actions\/runs\/(\d+)\/job\/(\d+)/.exec(String(href || '')); return m ? m[1] + '/' + m[2] : ''; };
  // The workflow a job's row sits under: its folding box, and the link in the box's heading that names the workflow.
  K.suiteOf = (link) => {
    const box = link ? link.closest('details') : null;
    const head = box ? box.querySelector<HTMLElement>(':scope > summary') : null;
    return { box, head, title: head ? head.querySelector('a') : null };
  };

  // GitHub's own pieces of one suite and one of its rows. The extension's entry copies their class names, so GitHub's
  // stylesheet draws it. They come from the first suite that has a row. list is null when the page shows no such suite:
  // with nothing to copy, the extension adds no entry.
  K.rowTemplate = (section) => {
    const none = { list: null } as PrrRowTemplate;
    if (!section) return none;
    const suites = Array.from(section.querySelectorAll<HTMLElement>('details.checks-list-item')).filter((d) => !d.closest('[data-prr-checks]'));
    const suite = suites.find((d) => d.querySelector(ROW))!;
    const summary = (suite ? suite.querySelector(':scope > summary') : null)!;
    const head = (summary ? summary.firstElementChild : null)!;
    const row = (suite ? suite.querySelector<HTMLElement>(ROW) : null)!;
    const link = (row ? row.querySelector('a') : null)!;
    const icon = (row ? row.querySelector('svg') : null)!;
    if (![head, link, icon].every(Boolean)) return none;
    if (head.children.length < 2) return none;
    const title = head.children[1]!;
    // the path from the row down to the link and down to the icon, as GitHub nests them
    const chain = (from: Element, to: Element) => { const out: HTMLElement[] = []; for (let n = to.parentElement; n && n !== from; n = n.parentElement) out.unshift(n); return out; };
    return {
      list: section, suite, summary, head, chevrons: head.children[0]!, title, name: title.firstElementChild,
      body: row.parentElement!, row, toLink: chain(row, link), link, toIcon: chain(row, icon), icon
    };
  };

  // The pull request's current head commit, as far as the Checks page shows it. '' when the page names none, which means no
  // stale warning. Tries the Files changed marker, the picked run's address (data-url="/<owner>/<repo>/commit/<sha>/checks/<n>",
  // seen signed in), a commit link under this pull request, then any commit link in the page.
  const SHA = '([0-9a-f]{40})';
  K.head = () => {
    const marked = document.querySelector('[data-url*="end_commit_oid="]');
    const fromMark = ((marked && marked.getAttribute('data-url')) || '').match(/end_commit_oid=([0-9a-f]{40})/);
    if (fromMark) return fromMark[1]!;
    const run = document.querySelector('[data-url*="/commit/"][data-url*="/checks"]');
    const fromRun = ((run && run.getAttribute('data-url')) || '').match(new RegExp('/commit/' + SHA + '/checks'));
    if (fromRun) return fromRun[1]!;
    const pull = location.pathname.replace(/\/checks.*$/, '');
    const patterns = [new RegExp('^' + pull.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '/commits/' + SHA + '(?:[/?#]|$)'), new RegExp('^/[^/]+/[^/]+/commit/' + SHA + '(?:[/?#]|$)')];
    const links = Array.from(document.querySelectorAll('a[href*="/commit"]'));
    for (const re of patterns) {
      for (const a of links) {
        const m = (a.getAttribute('href') || '').match(re);
        if (m) return m[1]!;
      }
    }
    return '';
  };
})(self.PRR);
