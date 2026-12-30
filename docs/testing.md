# Testing

```sh
npm test
```

After `npm run setup`, a push that touches the code runs it too.

## The core flows

Only these have automated tests:

- The extension loads and draws on a pull request.
- A comment's status is set and stays after a reload.
- A conversation is resolved and unresolved.
- A reply is drafted.
- Opening and cancelling a reply moves the card once.
- Preferences saves.
- The helper installs, and agrees on a version with the extension.
- An agent review starts and shows its results, using a stand-in.
- Nothing submits or sends by itself: the extension, helper, MCP tools and agent adapters.
- The release is packaged.

Add a test only for a new core flow, or when the owner asks. Small UI changes and one-off bug fixes get none.

## Run every feature change for real

Passing tests are not enough. Run each feature change once in Chrome before you call it done.
