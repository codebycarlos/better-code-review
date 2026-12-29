# Privacy practices: data use

Data kept only on the user's computer still has to be declared. Before you submit, check this agrees with
[docs/guides/privacy.md](../docs/guides/privacy.md).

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
| Authentication information | No | The browser sends its GitHub cookies with the inbox request. The extension does not read them |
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
| Saved data is in `chrome.storage.local` and `chrome.storage.session`, never synced | No use of `storage.sync` |
| Data leaves the extension for local programs only, through native messaging | `extension/sw.ts`, `extension/lib/provider.ts` |
| The clipboard is written, not read | `writeText` and `write` calls only |
| No analytics, remote scripts or `eval` | No such calls; `content_security_policy` in the manifest |

## What the helper and an AI get

If the user installs the helper, it reads GitHub with their `gh` sign-in each time they open a pull request, without a press:

| Read | Kept |
|---|---|
| Comments, who started each conversation and spoke last, and whether it is resolved (`helper/ops/threads.py`) | In Chrome's memory, until Chrome closes or the extension reloads |
| Every changed file with the user's own Viewed mark (`helper/ops/files.py`) | Not kept |

The helper is also sent the user's statuses, notes on what to change and drafts, and saves them in a file under `~/.local/share/ai-pr-review/shared/`.

An AI program the user connects gets the comment or pull request when the user presses an AI button, and may send it to
its own service. If it makes reviews, it is also asked for its saved ones when a pull request opens. That request holds
the pull request's address and the folder of the user's local copy of the repository, if they set one.
