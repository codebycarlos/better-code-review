# Better Code Review

Read [docs/ways-of-working.md](docs/ways-of-working.md) before changing anything.

All UI follows Primer, GitHub's design system, and WCAG 2.2 AA.

For a UI change, follow [CONTRIBUTING-UI.md](CONTRIBUTING-UI.md).

For tests, follow [docs/testing.md](docs/testing.md).

Before changing how we draw on GitHub or how we test it, read the index in [docs/learnings/](docs/learnings/README.md). When a first fix fails, or the tests pass and GitHub still breaks, add a learning in the same commit.

## Product screenshots

Regenerating the screenshots means all of them: `docs/images/`, `docs/images/readme/` and `store/images/`. Look at the results before saying they are updated.

## The helper only passes messages

The helper carries the person's request and its data to their agent. Their agent changes the code with its own permissions: the helper needs no write access to the repository.
