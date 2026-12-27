// The Reviewers block of the Conversation sidebar (U10). Found by its heading, which says "Reviewers" on both page kinds;
// find() returns the block, and S.heading() the heading itself.
interface PrrAnchorsReviewers extends PrrScanner {
  heading(): HTMLElement | null;
  mountPoint(block: Element): { parent: Element; after: Element | null };
  userLogin(): string;
}
(function (PRR: Prr) {
  'use strict';
  const R = (PRR.anchors.reviewers = { version: '1' } as PrrAnchorsReviewers);
  // Tries each candidate in order. elements: the first that finds anything. by: its selector.
  const scan = (list: PrrCandidates): PrrScan => {
    const tried = list.map(([by, fn]) => { let nodes: HTMLElement[] = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel: string) => () => document.querySelectorAll<HTMLElement>(sel);

  const HEADING = 'h1, h2, h3, h4, summary, [class*="Heading"], .discussion-sidebar-heading, button';
  const headings = PRR.anchors.kept(() => Array.from(document.querySelectorAll<HTMLElement>(HEADING)).filter((n) => /^Reviewers$/.test((n.textContent || '').replace(/\s+/g, ' ').trim())));
  const block = (h: Element) => h.closest<HTMLElement>('.discussion-sidebar-item, [data-testid="sidebar-section"], form, section') || h.parentElement;

  R.heading = () => headings()[0] || null;
  R.candidates = [
    ['#partial-discussion-sidebar .discussion-sidebar-item:has(heading=Reviewers)', () => headings().map((h) => h.closest<HTMLElement>('#partial-discussion-sidebar .discussion-sidebar-item')).filter(Boolean) as HTMLElement[]],
    ['[data-testid=sidebar-section]:has(heading=Reviewers)', () => headings().map((h) => h.closest<HTMLElement>('[data-testid="sidebar-section"]')).filter(Boolean) as HTMLElement[]],
    ['heading=Reviewers, nearest form, section or parent', () => headings().map(block).filter(Boolean) as HTMLElement[]],
    ['[aria-label=Reviewers]', all('[aria-label="Reviewers"]')]
  ];
  R.find = () => scan(R.candidates);
  // The row goes after the rows GitHub drew. On the Conversation tab, as seen signed in (tests/fixtures/real-conversation.html), the
  // block is div.discussion-sidebar-item > [form#pull-request-reviewers-form-<n>: the menu and the reviewer rows] [a notice] [div "Still in
  // progress? Convert to draft"], so the row goes straight after the form and not after the notice. With no form it goes last.
  R.mountPoint = (block) => {
    const form = Array.from(block.children).find((c) => c.localName === 'form' && c.contains(R.heading()));
    return { parent: block, after: form || null };
  };
  const meta = () => document.querySelector('meta[name="user-login"]');
  R.userLogin = () => (meta() ? String(meta()!.getAttribute('content') ?? '').trim() : '');
})(self.PRR);
