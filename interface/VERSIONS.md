# Versions

The extension and the Better Code Review Helper update separately, so their release numbers often differ. That is fine. Two other numbers must agree: the helper contract, below, and `interface` for [adapters](INTERFACE.md).

## The helper contract

| Change | The number |
|---|---|
| A new request, or a new optional field | Stays |
| A field or request removed, or its meaning changed | Goes up |
| A write that must behave differently | Stays, but make it a new request: an older helper ignores a field it does not know |

- A helper answers `bad-op` to a request it does not know. The extension turns that into `protocol`: the helper is older.
- A reply the extension makes for a mismatch holds the helper's number as `helper`. `PRR_CONTRACT.protocolWords(reply)` in `lib/protocol.ts` uses it to say which side to update.
- **Raising the number.** Raise `version` in `lib/protocol.ts` and `PROTOCOL`, and leave `oldest` at the number before. An older helper refuses the first message with `protocol`, and `PRR_CONTRACT.ask` sends it again in the helper's number. Until `oldest` is raised, the extension must still read that helper's replies. A release whose helper keeps its data somewhere new, as 0.2.0's does, raises `oldest` too, so the old helper has to be replaced.
- **Release order.** Pushing a `v*` tag only drafts the release on GitHub. Publish it before sending that version to the store, or the install command in Preferences has nothing to download.
