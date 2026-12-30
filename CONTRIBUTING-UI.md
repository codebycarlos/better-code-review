# Changing the UI

Every UI change follows [Primer](https://primer.style), GitHub's design system, and [WCAG 2.2](https://www.w3.org/TR/WCAG22/) at level AA.

- Use the Primer component that fits the job, and GitHub's colour, spacing and type tokens rather than fixed values.
- Put controls where GitHub puts controls of the same kind.
- Text contrast is at least 4.5:1, and 3:1 for large text, icons and control borders, in every theme.
- Everything works with a keyboard, with a visible focus ring and an accessible name.
- Targets are at least 24 by 24 CSS pixels.
- Nothing relies on colour alone, and buttons never touch.
- Dialogs use the browser's own modal dialog.

Check each UI change in light, dark, dark high contrast and a narrow window.

Then check:

- [ ] Gaps, margins, padding and corners use Primer's tokens: `var(--base-size-8, 8px)`, `var(--borderRadius-medium, 6px)`.
- [ ] Buttons are made with `PRRUI.kit.button`, and each action by the one part that draws it.
- [ ] A new UI state worth looking at has a story.
- [ ] In `npm run compare`, every changed story changed on purpose.
- [ ] `npm run pictures` has retaken the PNGs in the README, docs and store, and you have looked at them. An unchanged UI leaves no diff. To add one, add a line to `scripts/docs-pictures.ts` and show it on a page. Diagrams (`.svg`) are edited by hand.
- [ ] A change to comment UI passes the [GitHub views checklist](docs/github-views.md#checklist).
- [ ] You have [run it for real](docs/testing.md#run-every-feature-change-for-real) in Chrome.

## Tooltips

Only the first tooltip waits. With one already up, or just gone, the next shows at once. A tooltip timed in code takes its wait from `UI.kit.tipIn` and calls `UI.kit.tipOut` when it goes.

## Two GitHub pages

GitHub styles some things differently on the Overview (Conversation) page and on Files changed. Follow the Overview page, and restyle Files changed to match. This covers what we add and GitHub's own controls that sit beside it, such as the add-reaction button and the Pending label's tooltip.
