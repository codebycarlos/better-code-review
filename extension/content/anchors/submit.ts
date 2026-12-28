// The Submit review button and its counter, and GitHub's review dialog (U2, U8). find() returns the toolbar button.
// React Files changed page, as seen signed in (tests/fixtures/react-files.html): button.ReviewMenuButton__<hash> whose text is
// "Submit review" + "Review" (two spans, one shown per width) + the count, so its textContent runs "Submit reviewReview13 (13)".
// The dialog it opens (tests/fixtures/react-submit-dialog.html): div[role=dialog][aria-labelledby=anchored-review-title], headed
// "Finish your review", and in it the comment box (div.commentBoxContainer__<hash>), fieldset[data-component=RadioGroup] with
// input[name=reviewEvent], and the footer's own Submit review button.
interface PrrAnchorsSubmit extends PrrScanner {
  counter(button: Element | null | undefined): HTMLElement | null;
  helpAfter(dialog: Element, box: Element): Element;
  togglesInPlace(n: Element | null | undefined): boolean;
  dialogCandidates: PrrCandidates;
  dialog(): PrrScan;
  box(dialog: Element | null | undefined): HTMLTextAreaElement | null;
}
(function (PRR: Prr) {
  'use strict';
  const S = (PRR.anchors.submit = { version: '1' } as PrrAnchorsSubmit);
  // Tries each candidate in order. elements: the first that finds anything. by: its selector.
  const scan = (list: PrrCandidates): PrrScan => {
    const tried = list.map(([by, fn]) => { let nodes: HTMLElement[] = []; try { nodes = Array.from(fn()); } catch (e) { /* a bad selector finds nothing */ } return { by, nodes }; });
    const hit = tried.find((t) => t.nodes.length);
    return { elements: hit ? hit.nodes : [], by: hit ? hit.by : '', tried: tried.map((t) => ({ by: t.by, count: t.nodes.length })) };
  };
  const all = (sel: string) => () => document.querySelectorAll<HTMLElement>(sel);
  // never the button inside the dialog: that one posts the review
  const outsideDialog = (n: Element) => !n.closest('[role="dialog"], dialog');
  const withText = (sel: string, re: RegExp) => () => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((n) => outsideDialog(n) && re.test((n.textContent || '').replace(/\s+/g, ' ').trim()));
  // "Submit review", then the end, a space, a digit or the next label's capital: "Submit reviewReview13" matches, "Submit reviews" does not
  const NAMED = /^Submit review(?![a-z])/;

  S.candidates = [
    ['button[data-testid=submit-review-button]', all('button[data-testid="submit-review-button"]')],
    ['button[class*="ReviewMenuButton"]', all('button[class*="ReviewMenuButton"]')],
    ['button:text(Submit review)', withText('button', NAMED)],
    ['summary:text(Submit review)', withText('summary', NAMED)],
    ['[aria-label^="Submit review"]', all('[aria-label^="Submit review"]')],
    // the classic Files changed page (tests/fixtures/classic-submit-dialog.html): the button reads "Review changes", and #review-changes-modal is the dialog it opens
    ['button.js-reviews-toggle', all('button.js-reviews-toggle')],
    ['#review-changes-modal', all('#review-changes-modal')]
  ];
  S.find = () => scan(S.candidates);

  // The counter pill inside the button, as an element, or null.
  S.counter = (button) => (button ? (button.querySelector<HTMLElement>('[data-component="ButtonCounter"]') || button.querySelector<HTMLElement>('[class*="Counter"], .Counter') || button.querySelector<HTMLElement>('[data-component="trailingVisual"]')) : null);

  // Where the extension's Improve line sits in the dialog: after the outermost box that holds the text box and none of the review
  // choices. In the real dialog that is div.commentBoxContainer__<hash>, so the line sits between the comment box and the choices.
  // Straight after the textarea is wrong there: the textarea sits in an inline-flex wrapper and the line would squeeze it.
  S.helpAfter = (dialog, box) => {
    let node = box;
    while (node.parentElement && node.parentElement !== dialog && !node.parentElement.querySelector('input[type="radio"]')) node = node.parentElement;
    return node;
  };

  // GitHub's Submit review dialog, and nothing else (U2). A dialog with a text box is not enough: on the new Files changed page an
  // inline comment the reviewer is in is a dialog too (td[role=dialog][aria-labelledby^=inline-dialog-heading], heading "Comment view",
  // tests/fixtures/react-inline-reply.html), and its reply box is a textarea. Only the Submit review dialog holds the review
  // choices, so every candidate asks for them: input[name=reviewEvent] on the new page (tests/fixtures/react-submit-dialog.html, where the
  // heading reads "Finish your review"), input[name="pull_request_review[event]"] on the classic page.
  const CHOICES = 'input[type="radio"][name="reviewEvent"]';
  const CLASSIC_CHOICES = 'input[type="radio"][name="pull_request_review[event]"]';
  const TITLED = /^(Submit|Finish your) review\b/i;
  // The classic dialog is a popover (anchored-position#review-changes-modal[popover], tests/fixtures/classic-submit-dialog.html): it sits in
  // the page while it is shut. A browser without :popover-open throws on the selector, and the dialog then counts as open.
  const shutPopover = (n: Element) => { try { return n.matches('[popover]:not(:popover-open)'); } catch (e) { return false; } };
  // not inside a closed <details>, and not a shut popover
  const open = (n: Element) => ![!!n.closest('details:not([open])'), shutPopover(n)].some(Boolean);
  // True for the classic dialog: it opens and shuts with no change to the page's elements, so only its toggle event tells.
  S.togglesInPlace = (n) => [!!n, n ? n.nodeType === 1 : false].every(Boolean) ? n!.matches('#review-changes-modal[popover]') : false;
  const words = (n: Node | null) => (n ? n.textContent || '' : '').replace(/\s+/g, ' ').trim();
  function titleOf(node: Element) {
    const ids = (node.getAttribute('aria-labelledby') || '').split(/\s+/).filter(Boolean);
    const named = ids.map((id) => words(document.getElementById(id))).join(' ').trim();
    if (named) return named;
    const label = node.getAttribute('aria-label');
    return label ? label.trim() : words(node.querySelector('h1, h2, h3, [role="heading"]'));
  }
  const holding = (sel: string, choices: string, extra?: (n: HTMLElement) => boolean) => () => Array.from(document.querySelectorAll<HTMLElement>(sel)).filter((n) => [open(n), !!n.querySelector(choices), extra ? extra(n) : true].every(Boolean));
  S.dialogCandidates = [
    ['[role=dialog][aria-labelledby=anchored-review-title]:has(input[name=reviewEvent])', holding('[role="dialog"][aria-labelledby="anchored-review-title"]', CHOICES)],
    ['[role=dialog]:title(Submit review):has(input[name=reviewEvent])', holding('[role="dialog"], dialog[open]', CHOICES, (n) => TITLED.test(titleOf(n)))],
    ['#review-changes-modal:has(input[name="pull_request_review[event]"])', holding('#review-changes-modal, details-menu[role="dialog"]', CLASSIC_CHOICES)],
    ['#review-changes-modal:has(input[type=radio]):has(textarea)', holding('#review-changes-modal, details-menu[role="dialog"]', 'input[type="radio"]', (n) => !!n.querySelector('textarea'))]
  ];
  S.dialog = () => scan(S.dialogCandidates);

  // The dialog's own summary box, or null: a textarea inside the dialog that GitHub drew, outside any comment thread, and above
  // the review choices when there is one there. Never a box outside the dialog.
  const NOT_THE_BOX = '[class^="prr-"], [class*=" prr-"], [id^="prr-"], [data-testid="review-thread"]';
  S.box = (dialog) => {
    if (!dialog) return null;
    const boxes = Array.from(dialog.querySelectorAll('textarea')).filter((t) => !t.closest(NOT_THE_BOX));
    const choice = dialog.querySelector('input[type="radio"]');
    const above = choice ? boxes.filter((t) => t.compareDocumentPosition(choice!) & Node.DOCUMENT_POSITION_FOLLOWING) : [];
    const pool = above.length ? above : boxes;
    const named = pool.find((t) => /comment|body|summary/i.test([t.name, t.getAttribute('aria-label'), t.id].join(' ')));
    return named || pool[0] || null;
  };
})(self.PRR);
