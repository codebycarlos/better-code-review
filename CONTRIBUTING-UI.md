# Changing the UI

Follow the [design standards](docs/ways-of-working.md). Then check:

- [ ] Gaps, margins, padding and corners use Primer's tokens: `var(--base-size-8, 8px)`, `var(--borderRadius-medium, 6px)`.
- [ ] Buttons are made with `PRRUI.kit.button`, and each action by the one part that draws it.
- [ ] A new UI state worth looking at has a story.
- [ ] In `npm run compare`, every changed story changed on purpose.
- [ ] `npm run pictures` has retaken every picture in the README, the docs and the store listing. An unchanged UI leaves no diff. A new picture is one line in `scripts/docs-pictures.ts`.
- [ ] A change to comment UI is checked in [every GitHub view](docs/github-views.md): Files changed with the reply box collapsed and expanded, a pending comment, and Overview.
- [ ] You have [run it for real](docs/testing.md#run-every-feature-change-for-real) in Chrome.
