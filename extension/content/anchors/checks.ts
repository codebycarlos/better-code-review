// The Checks tab (U11): the left list of check suites. find() returns it.
// As seen signed in:
//   div.actions-grid-container > aside.js-check-suites-sidebar[aria-label="Check suites"] + section[aria-label="Check run summary"]
//   aside > div#check_suite_<n>.js-updatable-content (one per suite, some empty; GitHub redraws each on its own)
//         > details#sidebar_check_suite_<n>.checks-list-item.Details-element.details-reset
//           > summary (the workflow) and one link per job
interface PrrAnchorsChecks extends PrrScanner {
  jobs(list: Element | null | undefined): HTMLAnchorElement[];
  jobKey(href: unknown): string;
  suiteOf(link: Element | null | undefined): { box: HTMLDetailsElement | null; head: HTMLElement | null; title: HTMLAnchorElement | null };
}
(function (PRR: Prr) {
  'use strict';
  const K = (PRR.anchors.checks = { version: '3' } as PrrAnchorsChecks);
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
})(self.PRR);
