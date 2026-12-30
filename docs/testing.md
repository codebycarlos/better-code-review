# Testing

```sh
npm test
```

After `npm run setup`, a push that changes `extension/`, `tests/`, `helper/`, `format/`, `interface/`, `scripts/` or the package files runs it too. Changes only to `docs/`, `stories/` or `store/` do not. Run `npm run typecheck` yourself: `npm test` leaves it out, and CI runs it. CI runs the browser specs only when started by hand.

## The core flows

The tests cover the core flows, including:

- The extension loads and draws on a pull request.
- A comment's status is set and stays after a reload.
- A conversation is resolved and unresolved.
- A reply is drafted.
- Opening and cancelling a reply moves the card once.
- Preferences saves.
- The helper installs, and agrees on a version with the extension.
- An agent review starts and shows its results, using a stand-in.
- Explain, Address, Stop and Revert.
- GitHub's submit and send stay with the user, across the extension, helper, MCP tools and agent adapters.
- The release is packaged.

Add a test only for a new core flow, or when the owner asks. Small UI changes and one-off bug fixes get none.

## Run every feature change for real

Run each feature change once in Chrome before you call it done.

## Fixtures and waiting

- Read a real GitHub answer before you write its parser or stub.
- Copy markup, labels and CSS from GitHub, never from the selector you are testing. Mark anything invented.
- Wait for the element the next line uses, not a fixed time. With the fake clock, keep advancing it while you wait.
- Before adding a retry to a flaky test, check whether a user could hit the same bug.
