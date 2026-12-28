# Changing the UI

Follow the [design standards](docs/ways-of-working.md). Then check:

- [ ] Gaps, margins, padding and corners use Primer's tokens: `var(--base-size-8, 8px)`, `var(--borderRadius-medium, 6px)`.
- [ ] Buttons are made with `PRRUI.kit.button`, and each action by the one part that draws it.
- [ ] A new UI state worth looking at has a story.
- [ ] In `npm run compare`, every changed story changed on purpose.
- [ ] You have [run it for real](docs/testing.md#run-every-feature-change-for-real) in Chrome.
