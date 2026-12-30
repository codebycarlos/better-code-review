# Better Code Review

- For a UI change, follow [CONTRIBUTING-UI.md](CONTRIBUTING-UI.md).
- For tests, follow [docs/testing.md](docs/testing.md).
- For how the parts fit, read [docs/architecture.md](docs/architecture.md).
- Before adding a feature, read [docs/scope.md](docs/scope.md).
- Before changing how we draw on GitHub, read [docs/github-views.md](docs/github-views.md). When a first fix fails, or the tests pass and GitHub still breaks, add one line there or to [docs/testing.md](docs/testing.md).
- For the store listing, see [store/README.md](store/README.md).

## Wording

Say "agent review", "convention" and "agent", not "AI". Name an AI company only where the user chooses one. Keep text short and plain.

## GitHub actions

Leave GitHub's save, send and submit buttons to the user. The extension presses Resolve only when the user changes a conversation's status.

## Removing a feature

In the same commit, show, export or delete its saved data.

## Releases

Pushing a `v*` tag only drafts the release on GitHub. Publish it before sending that version to the store, or the install command in Preferences has nothing to download.
