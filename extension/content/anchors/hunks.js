// A hunk header in the diff (U15): the "@@ -a,b +c,d @@" row. find() returns the cells that hold it.
(function (PRR) {
  'use strict';
  const H = (PRR.anchors.hunks = { version: '1' });
  // Tries each candidate in order. elements: the first that finds anything. by: its selector. fallback: the other selectors that also find something.
  const scan = (list) => {
    const tried = list.map(([by, fn]) => { let nodes = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', fallback: tried.filter((t) => t !== hit && t.nodes.length).map((t) => t.by), tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel) => () => document.querySelectorAll(sel);

  const atAt = (n) => /^@@ -\d+(,\d+)? \+\d+(,\d+)? @@/.test((n.textContent || '').trim());
  H.candidates = [
    ['td.blob-code-hunk', all('td.blob-code-hunk')],
    ['tr:has(td.blob-code-hunk)', all('tr:has(td.blob-code-hunk)')],
    // the React page, as seen signed in: td.diffHunkCell__<hash>[data-diff-cell="hunk"] > code > div "@@ -a,b +c,d @@"
    ['td[data-diff-cell="hunk"]', all('td[data-diff-cell="hunk"]')],
    ['[data-testid=hunk-header]', all('[data-testid="hunk-header"]')],
    ['[data-hunk-start-line]', all('[data-hunk-start-line]')],
    ['td[data-diff-cell]:text(@@ -a,b +c,d @@)', () => Array.from(document.querySelectorAll('td[data-diff-cell], [class*="hunk" i]')).filter(atAt)]
  ];
  H.find = () => scan(H.candidates);
  // what marks a classic page that has a diff table, for the page diagnostics
  H.markers = ['table.diff-table'];
})(self.PRR);
