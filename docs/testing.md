# Testing

Only core flows have automated tests.

## The core flows

- The extension loads and draws on a pull request.
- A comment's status is set and stays after a reload.
- A conversation is resolved and unresolved.
- A reply is drafted.
- The review summary goes into GitHub's Submit review box.
- Preferences saves.
- The helper installs, and the helper and extension agree on a version.
- An AI review starts and shows its results, using a stand-in.
- The MCP tools and the AI adapters never submit or send.

There are also checks for safety (the extension and helper never press or call GitHub's send or submit by themselves) and for release packaging.

## When to add a test

Add a test only for a new core flow, or when the owner asks for one.

Do not add a test for a small UI change or a one-off bug fix.

## Run every feature change for real

Before a feature change is called done, run it once for real in Chrome. Passing tests are not enough.

## Running the tests

```sh
npm test
```

The pre-push hook runs the same command when a push touches the code.
