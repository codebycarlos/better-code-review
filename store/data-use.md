# Privacy practices: data use

Data kept only on the user's computer still has to be declared. Check this against
[Privacy](../docs/guides/privacy.md) before you submit.

## What data to tick

The dashboard wording can change. Match by meaning.

| Category | Tick | Why |
|---|---|---|
| Personally identifiable information | Yes | GitHub usernames: the user's own and those on pull requests |
| Website content | Yes | Review comments, which conversations are resolved, code, pull request titles, and the names of changed files with the user's own Viewed marks |
| Web history | Yes | Addresses and titles of pull requests the user opened are saved for the unfinished list |
| Personal communications | Yes | Review comments and replies are messages between people |
| Health information | No | |
| Financial and payment information | No | |
| Authentication information | No | The browser sends its GitHub cookies with the inbox request. The extension does not read them. The helper checks for a `gh` token and does not keep it |
| Location | No | |
| User activity | No | No logging of clicks, keys, mouse or network traffic |

## Certifications

Tick all three:

- No selling or transfer of user data to third parties, outside the approved use cases
- No use or transfer of user data for purposes unrelated to the single purpose
- No use or transfer of user data to decide creditworthiness or for lending

## Privacy policy URL

https://github.com/codebycarlos/better-code-review/blob/main/docs/guides/privacy.md

## Where this comes from

| Claim | Code |
|---|---|
| Web requests go only to github.com, and only after consent: `/pulls/inbox`, and in Preferences a check, without the user's sign-in, that this version's helper download exists | `extension/lib/inbox.ts`, `extension/options/options.ts` |
| Saved data is in `chrome.storage.local` and `chrome.storage.session`, and one layout value in github.com's `localStorage`. Never synced | No use of `storage.sync` |
| Data leaves the extension for local programs only, through native messaging | `extension/sw.ts`, `extension/lib/provider.ts` |
| The clipboard is written, not read | `writeText` and `write` calls only |
| No analytics, remote scripts or `eval` | No such calls; `content_security_policy` in the manifest |

## What the helper and an agent get

See [Privacy](../docs/guides/privacy.md). Nothing here changes the ticks above.
