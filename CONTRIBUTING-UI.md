# Changing the UI

Read [docs/ways-of-working.md](docs/ways-of-working.md) for the design standards. Then, for every change:

- [ ] Gaps, margins, padding and corners use Primer's tokens: `var(--base-size-8, 8px)`, `var(--borderRadius-medium, 6px)`.
- [ ] A button is made with `PRRUI.kit.button`, and an action by the one part that draws it.
- [ ] A new UI state worth looking at has a story.
- [ ] `npm run compare` has been looked at: every changed story changed on purpose.
- [ ] The change has been run for real once in Chrome. See [docs/testing.md](docs/testing.md).
