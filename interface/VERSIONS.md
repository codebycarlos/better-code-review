# Versions

The extension and the Better Code Review Helper update separately, so their release numbers often differ. That alone is fine. Preferences asks you to update the helper only when it can't do what the extension asked.

There are two numbers that have to agree: the contract between the extension and the helper, below, and `interface` for [adapters](INTERFACE.md).

## The helper contract


One contract number, raised rarely. The extension and the helper update separately: the Chrome Web Store updates the extension by itself, and the helper waits until someone installs it.

| Change | The number |
|---|---|
| A new request, or a new optional field | Stays |
| A field or request removed, or its meaning changed | Goes up |
| A write that must behave differently | Stays, but it is a new request: an older helper ignores a field it does not know |

- A helper asked for a request it does not know answers `bad-op`. The extension turns that into `protocol`: the helper is older.
- `settings_write` leaves out a setting it does not know, names it in `skipped` and saves the rest.
- A reply the extension makes for a mismatch holds the helper's number as `helper`. `PRR_CONTRACT.protocolWords(reply)` in `lib/protocol.ts` picks the words from it. Older: "This needs a newer helper. To update it, open Preferences, then Helper." Newer: "Your helper is newer than this extension. Open chrome://extensions, turn on Developer mode, press Update, then reload this page." A newer helper is never offered the download, which would take it back.
- **Raising the number.** Raise `version` in `lib/protocol.ts` and `PROTOCOL`, and leave `oldest` at the number before. A helper still on that number refuses the first message with `protocol` and does nothing, so `PRR_CONTRACT.ask` sends it again in the helper's number. Until `oldest` is raised, the extension must still read that helper's replies.
- **Release order.** Pushing a `v*` tag only drafts the release on GitHub. Publish it before sending that version to the store, or **Download the helper** has nothing to download.
