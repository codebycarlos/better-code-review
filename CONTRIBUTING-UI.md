# Changing the UI

Read [docs/ways-of-working.md](docs/ways-of-working.md) for the design standards. Then, for every change:

- [ ] Gaps, margins, padding and corners use Primer's tokens: `var(--base-size-8, 8px)`, `var(--borderRadius-medium, 6px)`.
- [ ] A button is made with `PRRUI.kit.button`, and an action by the one part that draws it.
- [ ] Every new UI state has a story.
- [ ] Every fault someone reports gets a story that shows it, and a rule (`tests/browser/layout-faults.ts` or a test in `tests/unit/`) that fails on the old code.
- [ ] `npm run layout` passes. Run it while editing.
- [ ] `npm run compare` has been looked at: every changed story changed on purpose.

The exceptions in `tests/unit/vocabulary-baseline.json` only shrink. Adding one is a decision to explain in the commit.
