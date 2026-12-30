# Message contract, version 3

The content script (on github.com) asks the **service worker** (`sw.ts`), which asks the **helper** (`helper/host.ts`, started by Chrome through native messaging). Every request and reply carries `"v": 3`, the sender's contract number.

- Helper name: `com.better_code_review.helper`
- Launcher: `install` copies the helper program to `~/.local/share/ai-pr-review/helper/<version>/`, and writes a launcher there and the helper manifest `com.better_code_review.helper.json` that points at it
- Extension ID, from the `key` in `manifest.json`: `emgjgenhgagdpbfoekonofheaoefokoj`. The helper manifest's `allowed_origins` holds `chrome-extension://emgjgenhgagdpbfoekonofheaoefokoj/`
- Chrome Web Store: the extension has another ID there. `install --extension-id <id>`, run by the release's `better-code-review-helper.sh`, installs the helper, adds that ID to `allowed_origins` and keeps it in `~/.local/share/ai-pr-review/extension-id`

## Versions

The number is in `lib/protocol.ts` (`version`), `helper/ops/index.ts` (`PROTOCOL`) and the title above. `tests/helper/contract.test.ts` keeps them equal. The extension and the helper update separately, so their release numbers often differ. That is fine. This number and `interface` for [adapters](../interface/INTERFACE.md) are the two that must agree.

| Change | The number |
|---|---|
| A new request, or a new optional field | Stays |
| A field or request removed, or its meaning changed | Goes up |
| A write that must behave differently | Stays, but make it a new request: an older helper ignores a field it does not know |

- A helper answers `bad-op` to a request it does not know. The extension turns that into `protocol`: the helper is older.
- A reply the extension makes for a mismatch holds the helper's number as `helper`. `PRR_CONTRACT.protocolWords(reply)` in `lib/protocol.ts` uses it to say which side to update.
- **Raising the number.** Raise `version` in `lib/protocol.ts` and `PROTOCOL`, and leave `oldest` at the number before. An older helper refuses the first message with `protocol`, and `PRR_CONTRACT.ask` sends it again in the helper's number. Until `oldest` is raised, the extension must still read that helper's replies. Raise `oldest` too when the old helper must be replaced.
- **Release order.** Pushing a `v*` tag only drafts the release on GitHub. Publish it before sending that version to the store, or the install command in Preferences has nothing to download.

## Replies

```json
{"v": 3, "ok": true}
{"v": 3, "ok": false, "state": "no-review", "detail": "owner/repo#12"}
```

A failed reply has a `state` from this table and a `detail` of at most 200 characters. `ai.*` messages have [states of their own](../interface/INTERFACE.md), and `crash`.

| `state` | Meaning |
|---|---|
| `host-missing` | Chrome has no helper manifest, or one that allows another copy of the extension (the detail says `forbidden`). Preferences, under Helper, has the steps |
| `host-error` | The helper did not start, exited, or hit a bug |
| `no-review` | No saved review for this pull request |
| `review-missing` | The review file is gone, the id is not a plain file name, or no review of the pull request holds the `review_key` |
| `review-unreadable` | The review file cannot be read: it is not JSON, or a required field is missing or wrong. Also a review whose pages do not add up |
| `bad-message` | The request is not JSON, or a field has the wrong type |
| `storage` | The browser could not save your data |
| `storage-full` | The write would pass the storage limit. Nothing was saved |
| `bad-op` | The receiver does not know the request. From the helper, the service worker passes it on as `protocol` |
| `protocol` | The other side speaks another contract version. `helper` is the helper's |
| `not-allowed` | The request is not open to this [`caller`](#rules-for-the-helper-requests), or a GitHub tab asked before the person agreed to turn the extension on |
| `refused` | The tab shows another pull request |
| `github` | `gh` could not reach GitHub or is signed out |

## Content script to service worker

Sent with `chrome.runtime.sendMessage`. The service worker ignores any other extension, and any message with another `v`.

| `type` | Request | Reply |
|---|---|---|
| `review.load` | `owner`, `repo`, `pr` (strings), `head` (the 40-character sha on the page, or `""`), optional `fresh: true` (skip the 20-second keep and read GitHub now), optional `keys[]` (the review keys in the page's comment markers) | `review_id` (the review file the helper chose), `review` (see [The review header](#the-review-header)), `verdict {decision, counts}`, `findings[]`, `left_out` and `coverage[]` (as in `get_review`), `stale`, `pending_unavailable` (why GitHub's comment ids could not be read, or `""`), and `older[]` when an [earlier review](#earlier-reviews) was loaded |
| `row.op` | `op` (one of `start_review`, `cancel_review`, `review_status`, `github_info`, `get_review`, `pending_comments`, `pr_checks`, `pr_comments`, `pr_files`, `find_checkouts`, `comment_save`, `comment_update`, `reply_send`, `reply_drafts`, `reply_draft_save`, `pr_seen`, `reply_facts`, `since_check`, `sync.pull`, `reply_pending`, `revert`), `fields` | The reply to that `op`. Any other `op` gets `bad-op` |
| `open.options` | optional `section`, the id of a heading, such as `h-ai` | none. Opens Preferences, or the tab it is already in, at that heading |
| `inbox.read` | optional `force: true` (the **Refresh** button). Extension pages only | `inbox`, see [The inbox](#the-inbox) |
| `ai.running` | none. Extension pages only | none. Reads the running agent reviews again for the side panel |
| other `ai.*` | The connected agent's messages, answered by `lib/provider.ts` | See [the adapter interface](../interface/INTERFACE.md) |

For `row.op`:

- The worker drops `prompt`, `instructions` and `saved` from `fields`. Prompts come from this browser's storage.
- A GitHub tab may ask only about the pull request it shows, except for `comment_save` and `reply_draft_save`.
- `pr_comments` with `cached: true` returns `last` (the last read of that pull request, or `null`) and `data`, and asks no helper.
- For a GitHub tab, `review_status` and `pr_comments` replies also carry `ai`, the state of the connected agent. With none, `commands` of `review_status` is `none`.
- [The worker answers some itself](#what-the-worker-answers-itself).

### The inbox

Read from an undocumented GitHub address with the browser's sign-in, without the helper. Shapes, limits and states: `lib/inbox.ts`.

### How `review.load` works

An empty list is `no-review`. When `pending_comments` fails, the findings carry no ids.

### Earlier reviews

A pending comment keeps the marker of the review that added it, so its convention box needs that review.

`older[]` holds up to 8 reviews named in `others[]` or `keys[]`, each `{review_id, review, findings[]}`.

### Which review is picked

`list_reviews` and `review_status` share one rule, `pickReview` in `helper/ops/store.ts`: see [Which review it shows](../docs/reviewer-contract.md#which-review-it-shows). With no `done` review, `pick` is `""` and `review` is `null`. `pick_matches_head` is `false` when the pick was made at another commit than `head`.

The worker (`lib/reviews.ts`) runs agent reviews with the connected agent. `review.load` shows the newer of the two picks. `review_status` prefers the connected agent's.

### Reply shapes

`unreadable[]`, in `list_reviews` and `review_status`, is `{file, reason}` for each saved file that was left out whole, at most 20. A file whose `pr` cannot be read is not listed.

`list_reviews` sends `reviews[]` (newest first) of `{id, owner, repo, pr, head_sha, created_at, findings, state}` (`findings` is a count), `pick`, `pick_matches_head` and `unreadable[]`.

`review_status` sends:

| Field | Holds |
|---|---|
| `running` | `null`, or `{stage, stage_key, done, of, started_at, elapsed_seconds, quiet_seconds, message, can_stop}`. `stage` is `""` for a saved review, `done` and `of` its `progress.done` and `total` (`null` when not given), `message` the review's own line, or `""`. `can_stop`: **Stop** can end it, false for a saved file |
| `last` | `null`, or how the newest run ended: `{state, headline, reason, not_added, checks, log_tail, started_at, finished_at}`. `state` is `failed`, `stopped` (the review says `stopped`, `reason` is its `message`) or `partial` (a check failed, `reason` names it). |
| `review` | `null`, or the picked review: `{id, head_sha, created_at, findings, matches_head, decision, rules, message}`. `message` is the review's own line, or `""` |
| `comments` | `null`, or how adding that review's comments went: `{state (partial or done), reason, added, skipped, failed, total}`. `reason` is the `why` of the first comment not added, as written. `skipped` counts `already_there`. `total` is `added` plus `failed` |
| `unreadable` | As above |
| `commands` | Added by the worker: `ok`, `missing` (the connected agent makes no reviews) or `none` (no agent is connected) |
| `using` | Added by the worker: `{name}` of the connected agent, or `null` |
| `fix` | Added by the worker: the state of the agent's failure, or `""` |

`get_review` sends `review` (the header below), `verdict {decision, counts}` (`counts` is empty), `findings[]` (a finding the reviewer could not add to GitHub has `not_added: true`), `next`, `total`, `left_out` (findings left out for a mistake) and on the first page `coverage[]` of `{path, read, reason_not_read}` (at most 200 000 bytes) when the review has `files`.

### The review header

| Field | Holds |
|---|---|
| `id` | The review file's name without `.json`. Equal to `review_id` |
| `key` | The review's `id`, as the markers in the pending comments hold it |
| `head_sha` | The commit the review was made at, 40 characters |
| `created_at` | The review's `created_at`, as `2026-12-20T01:50:42Z` |

### A finding

| Field | Holds |
|---|---|
| `id` | The finding's id |
| `path` | File path, empty for a finding about no file |
| `line`, `start_line` | The last line, and the first line of a range. Both `null` for a finding with no line |
| `side` | `RIGHT` (new file) or `LEFT` (old file) |
| `headline`, `body` | The finding in one line (at most 300 characters) and the comment's exact text (at most 65 536) |
| `convention`, `convention_text` | The convention's short name (at most 300) and text (at most 4 000), or empty. A review from the connected agent also has `convention_url` and `convention_source` |
| `comment_id`, `comment_node_id` | Optional. GitHub's database id and GraphQL node id of the pending comment for this finding. |

Every text field is untrusted: never put it through HTML. A text field the review lacks is an empty string.

## What the worker answers itself

| `op` | Request | Reply |
|---|---|---|
| `start_review` | `owner`, `repo`, `pr`, optional `since_review: true` | `started: true` with `id`, or `started: false` with `reason` and `message`. A GitHub failure is a failed reply |
| `cancel_review` | `owner`, `repo`, `pr` | `cancelled` |
| `comment_save` | `owner`, `repo`, `pr`, `node_id`, and any of `status` (`improve`, `ready`, `addressed`, `reply` or empty), `seen_id` (only with `addressed` or `reply`: the number of the latest comment in the thread, see `lib/marks.ts`), `suggestion` (the Improve job whose answer waits, or null), `ai` (`{answer, why, sha}` or null), `request`, `job` and `explain` | The saved entry. `request` (at most 2 000 characters) is what you said should change in a comment; the MCP tool `set_status` can also set it. With `request_was`, a save over newer words replies `conflict` with the kept words. |
| `reply_drafts` | `owner`, `repo`, `pr` | `drafts`: `{node_id: {text, at}}` |
| `reply_draft_save` | `owner`, `repo`, `pr`, `node_id`, `text` (at most 65 000 characters, empty removes), `was` (the draft the writer believes is kept) | `node_id`, `saved`. If the kept draft is neither `was` nor `text`, it is not written: `saved` is false and `conflict` is the kept draft |
| `sync.pull` | `owner`, `repo`, `pr` | `changed`, and `agent`, the fields an agent changed as `<node id> <field>`. Runs the helper's `sync.push`, then its `sync.pull` (`lib/sync.ts`) |
| `pr_seen` | `login`, `owner`, `repo`, `pr`, `title`, `total` (GitHub's count of your pending comments, or null when the page does not say), `drawn` (ids of the pending comments on the page), `closed`, `visit` | `pending`, the count now in the side panel's record (`lib/seen.ts`) |

All of it is in `chrome.storage.local`, up to 8 MB. A write past that answers `storage-full`.

## Service worker to helper

Sent with `chrome.runtime.sendNativeMessage` as `{"v": 3, "op": "...", "caller": "...", ...}`. The helper also answers several requests on one connection. Unless a row says otherwise, a request is open to both [callers](#rules-for-the-helper-requests).

| `op` | Request | Reply |
|---|---|---|
| `hello` | none | `protocol`, `extension_version` (from `extension/manifest.json`; `host_version` holds the same), `tools {gh}` (true or false), `ais` (the agents found on this computer: `claude` and the names of the person's own adapters), `reviews_folder`, `default_reviews_folder`, `install_folder`, `log_file` (full paths). `shared` lists the shared fields the helper keeps, so the extension sends no field or `reply` status an older helper would refuse |
| `list_reviews` | `owner`, `repo`, `pr`, optional `head` (the 40-character sha on the page). | See [Reply shapes](#reply-shapes) and [Which review is picked](#which-review-is-picked) |
| `get_review` | `review_id`, or `review_key` (the key a marker holds, at most 200 characters) with `owner`, `repo` and `pr` when no id is given, and `offset` (from 0) | See [Reply shapes](#reply-shapes) |
| `pending_comments` | `owner`, `repo`, `pr`, `review_id`, optional `fresh` (skip the 20-second keep) | `key` (the review's), `total` (every comment in your pending review, from an agent or not), `comments[]` of `{finding, comment_id, comment_node_id, path, line, body}`, and `others[]` of the same with `review` (its review's key) when a marker names another review (at most 400). `body` is left out once the bodies pass 600 000 bytes. When gh could not be read: `key`, an empty `comments` and `unavailable` (a reason) |
| `review_status` | `owner`, `repo`, `pr`, optional `head` | See [Reply shapes](#reply-shapes) |
| `github_info` | `owner`, `repo`, `pr` | `login`, `state` (`OPEN`, `MERGED`, `CLOSED` or empty), `author`, `head`, `own`, `unavailable` |
| `github_signed_in` | none. `extension` only | `signed_in`: false only when `gh` holds no sign-in for github.com |
| `pr_checks` | `owner`, `repo`, `pr` | `base`, `head`, `checks[]` of `{name, workflow, state (failed, cancelled, pending, passed or skipped), link, inherited, note}` (failed first), `counts`, `unavailable`, `cached`. `inherited` is true when the same check also failed on the base branch. Kept 60 seconds |
| `find_checkouts` | `owner`, `repo`, `pr` | `folders[]`: the full path of each clone in your home folder with this repository as a git remote. Kept for a week in `helper.db`, and checked before each use |
| `pr_comments` | `owner`, `repo`, `pr` | `viewer`, `author`, `own` (the pull request is yours), `state` (lower case), `threads[]` (see [Conversations](#conversations)), `comments[]` (every review and issue comment: `id`, `node_id`, `author`, `mine`, `pending`, `created_at`, `body`, `ai` (your own comment with our hidden mark), `review` and `finding` (from that mark), `hunk` (the end of its diff hunk), `number` (kept on this computer for this pull request, never given to another comment; missing when it could not be saved or the helper is older), `thread`, `resolved`, `path`, `line`, `earlier` (`line` is the original one), `old` (the left side), `outdated`). Past 600 000 bytes a comment has `body_cut: true` in place of `body`, and `truncated` counts them. When GitHub could not be read: `unavailable`. The worker adds `data` (what you keep, by `node_id`) |
| `pr_files` | `owner`, `repo`, `pr` | `head` and `files[]` of `{path, state, additions, deletions}`: every changed file, in GitHub's order, with your own **Viewed** mark (`viewed`, `unviewed`, or `changed` for a file that changed after you marked it). Or only `unavailable` (a reason), when GitHub could not be read or the list is not whole |
| `comment_update` | `owner`, `repo`, `pr`, `node_id`, `text`, `seen` | Edits one of the viewer's own pending comments of this pull request in place, only while GitHub still holds `seen`, keeps the hidden mark, reads it back and leaves the status as it is. `updated: true` with `body` (and `message` when the review was submitted at that moment), or `updated: false` with `reason` (`changed`, `submitted`, `gone`, `elsewhere`, `not-yours`, `busy` or `newer`) and `message`. A saved edit also has `html`, GitHub's rendering of the text, when GitHub gives it. A second identical request writes nothing. `github` as a failed reply when GitHub could not be reached |
| `reply_send` | `owner`, `repo`, `pr`, `comment_id`, `text` (at most 65 000 characters) | Posts one reply in the thread. With a pending review of yours, the reply goes into that review instead (`where` is `pending`, with `html` when GitHub gives it). `sent: true` with `reply_id`, `node_id`, `url`, `thread`, `where` (`thread`, `pending`, `elsewhere`, `unchecked`), `message`, and `thread_nodes` (the node ids of the thread) when `where` is `thread`, or `sent: false` with `reason` (`not-found`, `pending-reply`, `busy`, `github`) and `message`. Never sends again by itself |
| `reply_pending` | `owner`, `repo`, `pr`, `comment_id`, `text` | Adds a reply to your pending review, starting one if there is none. It never posts at once. `added: true` with `reply_id`, `node_id`, `url`, `thread`, `html` (when GitHub gives it) and `message`, or `added: false` with `reason` (`not-found`, `pending-reply`, `busy`, `github`) and `message` |
| `revert` | `owner`, `repo`, `pr`, `folder` (full path), `commits[]` (hashes) | On the pull request's branch in `folder`: `git revert --no-edit`, newest first, then push. Refused while a revert, cherry-pick, merge or rebase is in progress, with staged changes, with commits of yours not yet pushed (the run's own may be), or when a push address is not the repository's. `reverted: true` with `commits[] {hash, title, description, url}`, or `reverted: false` with `message` and `details` (what git said). A conflict is aborted and a failed push is taken back with `git reset --keep` |
| `open_logs` | none. Extension pages only | Opens the helper's log (`open -t` or `xdg-open`). `opened`, `path` |
| `set_reviews_folder` | `folder`: a full path, one that starts with `~/`, or `null` for the default. Extension pages only | `saved: true` with `reviews_folder`, or `saved: false` with `message` (the old folder stays). Refused while a review runs. Moves nothing |
| `delete_data` | none. Extension pages only | Deletes what the helper and the Claude adapter keep, and the log. The program and your own adapters stay. The reviews folder is cleared only when it is the default one. `deleted`, `message`. Refused while a review runs |
| `reply_facts` | `owner`, `repo`, `pr`, `comment_ids` (10 at most) | `head`, `viewer`, `repo`, `pr`, `facts` by comment id: the commits since the comment, which change its line or file, and the code near it, or `missing` with the reason |
| `since_check` | `owner`, `repo`, `pr`, `comment_ids` | `head`, `review` (`sha`, `submitted_at`, or `null`), `force_pushed`, `new_commits`, `comments` by id: `history_changed`, `made_at`, `newer_commits` and `newer_reply`, or `missing`. The worker adds `since_command` (the connected agent can review from a commit). `comment_ids` may be empty |
| `sync.push` | `owner`, `repo`, `pr`, `entries` by comment node id: `{updated_at, fields}`, where `fields` holds `status`, `seen_id` or `draft` as `{v, at, was}` | Writes your changes to the shared copy the agent reads. The newest `at` wins for each field, and a draft written without seeing the kept one is joined to it |
| `sync.pull` | `owner`, `repo`, `pr` | `entries` in the same shape, each field with `by` (`you` or `agent`), and `more` when not all of them fitted |

### Conversations

`threads[]` of `pr_comments` has one row for each conversation on a line or a file. `comments[].thread` is its `id`, `""` for a general comment. Pending comments are not counted.

| Field | What it holds |
|---|---|
| `id`, `resolved`, `outdated` | As GitHub has them |
| `pending` | Nothing in it is submitted yet |
| `started_mine` | You wrote its first comment |
| `authors` | Each person with a submitted comment, in the order they first spoke. `""` is a deleted account |
| `last_id`, `last_mine` | The number of the last submitted comment (the `id` in `comments[]`), and whether it is yours. `null` and `false` when `pending` |
| `last_other_id` | The number of the last submitted comment by somebody else, or `null`. Higher than the `seen_id` of an Addressed mark means a new reply |

"Yours" is GitHub's `viewerDidAuthor`. A reply with `unavailable` has no `threads` or `own`: show no count then.

### Rules for the helper requests

- The service worker sets `caller` on every message: `github` for one from a GitHub tab, `extension` for one from a page of the extension. A `CALLERS` table in each module of `helper/ops/` says who may use its requests. Anyone else gets `not-allowed`.
- Reviews are read from the reviews folder, in the format of `format/review.schema.json`. Only `delete_data` removes them. `review_id` is the file's name without `.json`, which need not be the review's `id`.
- `pending_comments` is asked only for the pull request open on the page. The service worker and the helper each keep an answer 20 seconds.
- Chrome refuses a reply over 1 MB. `get_review` stops a page at 600 000 bytes (`REVIEW_EXT_PAGE_BYTES` changes it for tests). `next` is the offset of the next page, `null` on the last.
- The helper reads a request of at most 1 MB. A larger one gets `bad-message` and the helper stops. One that is not JSON, or is nested too deep, gets `bad-message` and the helper carries on.
- The service worker answers `review-unreadable` for a review whose pages repeat, never end (200 pages) or lack `findings`.
- These requests change GitHub: `comment_update` edits your own pending comment (also the MCP tool `update_pending_comment`, which then leaves its status as it is), `reply_send` posts one public reply, only from a real press of Reply (the page checks `event.isTrusted`), and `reply_pending` adds to your pending review. `revert` pushes to the pull request's branch. The MCP tool `set_resolved` resolves or reopens a conversation. The extension never adds, restores or removes a comment by itself.
- A new request is a new module of `helper/ops/`, collected in `helper/host.ts`. [Versions](#versions) says when the number goes up.

## What the page shows (stamps on `<html>`)

| Attribute | Holds |
|---|---|
| `data-prr-version`, `data-prr-build` | The extension's version, from `manifest.json` |
| `data-prr-contract` | The contract version |
| `data-prr-anchors` | The version of the selectors in `content/anchors/` |
| `data-prr-state` | `idle`, `loading`, `decorated N of M` (N blocks on M comment containers), `no-comments` (nothing to draw under any comment), `menu-miss` (the items could not be added to a three-dot menu, the cause in `data-prr-detail`), `actions-miss` (the buttons for the whole pull request could not be placed, the cause in `data-prr-detail`), `off` (a self-check failed, the failed surfaces in `data-prr-detail`; or the extension is not turned on, with `not turned on yet` in `data-prr-detail`), `message` (the pass threw, the error in `data-prr-detail`), `unknown-layout` (nothing on the pull request page was recognised: nothing is drawn) or `pass-failed` (a pass of the loop threw, its name and the error in `data-prr-detail`) |
| `data-prr-layout` | The page's layout: `react` (the new Files changed), `classic`, `preview`, `loading` (nothing recognised yet) or `unknown`. Absent off a pull request |
| `data-prr-detail` | At most 200 characters. With `decorated` and `no-comments`: the page flavour and how many comment containers were found, such as `react page, 13 comment containers` or `classic page, 1 comment container` |
| `data-prr-selfcheck` | JSON, see below. Absent while the switch is off and off a pull request |
| `data-prr-decorated` | JSON: `comments` (the comment containers on the page) and `blocks` (those with something drawn under them) |

`data-prr-selfcheck` holds:

| Field | Holds |
|---|---|
| `ok` | No surface failed |
| `kind` | `classic`, `react` or `unknown` |
| `layout` | As `data-prr-layout` |
| `checked` | The surfaces that found something to check and passed |
| `verified` | True only when `checked` names a surface and none failed |
| `containers` | How many comment containers the page showed |
| `surfaces[]` | `{surface, ok, status, reason, ...}` for each surface. `status` is `ok`, `none-here` or `failed`, and `reason` says why. A missing anchor (`no-anchor`), an error and a pass that threw read `failed` |

The surfaces are `pending`, `check notes`, `reviewers row` and `submit help`. `pending` also has `labels` (the Pending labels GitHub draws), `checked` (the same count) and `pending` (the comments found to be pending). It fails when there are labels and no pending comment, and only it switches the drawing off.
