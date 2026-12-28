# Message contract, version 2

The content script (on github.com) asks the **service worker** (`sw.ts`), which asks the **helper** (`helper/host.py`, started by Chrome through native messaging). Every request and reply carries `"v": 2`, the sender's contract number.

- Helper name: `com.better_code_review.helper`
- Launcher: `./install` copies the helper to `~/.local/share/ai-pr-review/helper/<version>/`, and writes a launcher there and the helper manifest `com.better_code_review.helper.json` that points at it
- Extension ID, from the `key` in `manifest.json`: `emgjgenhgagdpbfoekonofheaoefokoj`. The helper manifest's `allowed_origins` holds `chrome-extension://emgjgenhgagdpbfoekonofheaoefokoj/`
- Chrome Web Store: the extension has another ID there. `./install --extension-id <id>`, run by the release's `better-code-review-helper.sh`, installs the helper alone, adds that ID to `allowed_origins` and keeps it in `~/.local/share/ai-pr-review/extension-id`

## Versions

The number is in `lib/protocol.ts` (`version`), `helper/ops/__init__.py` (`PROTOCOL`) and the title above. `tests/helper/test-ext-manifest.py` keeps them equal. [Versions](../interface/VERSIONS.md) says when it goes up.

## Replies

```json
{"v": 2, "ok": true}
{"v": 2, "ok": false, "state": "no-review", "detail": "owner/repo#12"}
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
| `not-allowed` | The request is not open to this [`caller`](#rules-for-the-helper-requests), or a GitHub tab asked while the extension is switched off |
| `finding-missing` | The review has no finding with that id. Nothing sends it now |
| `no-place` | The finding has no file and line. Nothing sends it now |
| `refused` | The AI action is switched off, or the tab shows another pull request |
| `head-moved` | The pull request has new commits since the review. Nothing sends it now |
| `github` | `gh` could not reach GitHub or is signed out |

## Content script to service worker

Sent with `chrome.runtime.sendMessage`. The service worker ignores any other extension, and any message with another `v`.

| `type` | Request | Reply |
|---|---|---|
| `review.load` | `owner`, `repo`, `pr` (strings), `head` (the 40-character sha on the page, or `""`), optional `fresh: true` (skip the 20-second keep and read GitHub now), optional `keys[]` (the review keys in the page's comment markers) | `review_id` (the review file the helper chose), `review` (see [The review header](#the-review-header)), `verdict {decision, counts}`, `findings[]`, `left_out` and `coverage[]` (as in `get_review`), `stale`, `pending_unavailable` (why GitHub's comment ids could not be read, or `""`), and `older[]` when an [earlier review](#earlier-reviews) was loaded |
| `review.part` | `review_id`, `part` (`tab` or `conventions`), `offset` (from 0) | The reply to `get_part` |
| `row.op` | `op` (one of `start_review`, `cancel_review`, `review_status`, `github_info`, `get_review`, `pending_comments`, `pr_checks`, `pr_comments`, `pr_files`, `comment_save`, `comment_update`, `ai_start`, `ai_result`, `ai_cancel`, `reply_send`, `reply_drafts`, `reply_draft_save`, `pr_seen`, `reply_facts`, `since_check`, `sync.pull`), `fields` | The reply to that `op`. Any other `op` gets `bad-op` |
| `open.options` | none | none. Opens Preferences |
| `inbox.read` | optional `force: true` (the **Refresh** button). Extension pages only | `inbox`, see [The inbox](#the-inbox) |
| `ai.running` | none. Extension pages only | none. Reads the running AI reviews again for the side panel |
| other `ai.*` | The connected AI's messages, answered by `lib/provider.ts` | See [the adapter interface](../interface/INTERFACE.md) |

For `row.op`:

- The worker drops any `prompt` or `folder` in `fields` and sets its own. For `ai_start` it writes the prompt (kinds `improve`, `ask`, `reply`, `replies`, `addressed`).
- A GitHub tab may ask only about the pull request it shows, except for `comment_save` and `reply_draft_save`.
- `pr_comments` with `cached: true` returns `last` (the last read of that pull request, or `null`) and `data`, and asks no helper.
- For a GitHub tab, `review_status` and `pr_comments` replies also carry `ai`, the state of the connected AI. With none, `commands` is `none`.
- [The worker answers some itself](#what-the-worker-answers-itself).

### The inbox

`lib/inbox.ts` reads three undocumented addresses of `github.com/pulls/inbox/queries` with the browser's GitHub sign-in, without the helper. When `pageInfo.totalCount` is more than the rows of the first answer, it asks for `&page=2` and on, up to 4 requests and 100 rows a section, and stops when a page adds nothing.

`inbox` is `{state, sections, login, at, listAt, waitUntil}`. `listAt` is when the list shown was read:

| `state` | `sections` |
|---|---|
| `ok` | One `{key, rows[]}` for each section, in order. A section that could not be read has no rows and `failed: true`. One read only in part has `total`, GitHub's count |
| `offline` | The last list, or `null` |
| `signed-out`, `changed`, `not-agreed` | `null` |

A row is `{owner, repo, pr, title, author, reason}`, read from `payload.pullsInboxSurfaceContentRoute.results`. A section needs `pageInfo.totalCount`. A row needs a `category`; `reason` is empty for one without words of its own. The result is kept in `chrome.storage.session` under `prr.inbox`. It is read again when it is over 2 minutes old, had a failure, or on `force`. After a 403 or 429 only `force` reads it for 10 minutes. A change of `prr.login` deletes it.

### How `review.load` works

1. It sends `head` to `list_reviews` and loads the review named in `pick`. An empty list is `no-review`, and a list with rows and no `pick` among them is `host-error`.
2. It sets `stale` when the picked review was made at another commit than `head`.
3. It pages through `get_review` until `next` is `null`.
4. It asks `pending_comments` once and adds `comment_id` and `comment_node_id` to each finding GitHub has a comment for.
5. It loads the [earlier reviews](#earlier-reviews) into `older[]`.

When `pending_comments` fails, the findings carry no ids.

### Earlier reviews

A pending comment keeps the marker of the review that added it, so its convention box needs that review.

- **Which are loaded.** Those named in `others[]` of `pending_comments` or in `keys[]`, except the review shown. At most 8.
- **How one is read.** `get_review` with `review_key`, `owner`, `repo` and `pr`. Of two reviews with one key, a finished one comes first, then the newest. The service worker keeps each for 5 minutes, and a key that no review holds for 20 seconds.
- **What comes back.** `older[]` holds `{review_id, review, findings[]}` for each, as `get_review` sends them. A finding carries `comment_id` and `comment_node_id` when `others[]` named its comment.

### Which review is picked

`list_reviews` and `review_status` share one rule (`pick_review` in `helper/ops/store.py`):

1. Only reviews whose `state` is `done` count. With none, `pick` is `""` and `review` is `null`.
2. The newest one (`created_at`) made at `head` wins. With none, the newest one wins and `pick_matches_head` is `false`.

`commands.json` with a `review` command runs AI reviews through the helper. Without one, the worker (`lib/reviews.ts`) uses the connected AI. The page is shown the newer of the picks from the helper and the connected AI.

### Reply shapes

`unreadable[]`, in `list_reviews` and `review_status`, is `{file, reason}` for each saved file that was left out whole, at most 20. A file whose `pr` cannot be read is not listed.

`list_reviews` sends `reviews[]` (newest first) of `{id, owner, repo, pr, head_sha, created_at, findings, state}` (`findings` is a count), `pick`, `pick_matches_head` and `unreadable[]`.

`review_status` sends:

| Field | Holds |
|---|---|
| `running` | `null`, or `{stage, stage_key, done, of, started_at, elapsed_seconds, quiet_seconds, message, can_stop}`. `stage` is the review's `progress.text`, `done` and `of` its `progress.done` and `total` (`null` when not given), `message` the review's own line, or `""`. `can_stop`: `cancel_review` can stop it |
| `last` | `null`, or how the newest run ended: `{state, headline, reason, not_added, checks, log_tail, started_at, finished_at, answer}`. `state` is `cancelled`, `failed`, `stopped` (the review says `stopped`, `reason` is its `message`), `no_review` (the command ended well and saved nothing), `unreadable` (the run's own file was left out, `reason` is `<file>: <why>`) or `partial` (a check failed, `reason` names it). `answer` (at most 20 000 characters) and `reason` have secrets hidden and the home folder written `~` |
| `review` | `null`, or the picked review: `{id, head_sha, created_at, findings, matches_head, decision, rules, message}`. `message` is the review's own line, or `""` |
| `comments` | `null`, or how adding that review's comments went: `{state (partial or done), reason, added, skipped, failed, total}`. `reason` is the `why` of the first comment not added, as written. `skipped` counts `already_there`. `total` is `added` plus `failed` |
| `unreadable` | As above |
| `commands`, `limits` | `commands` as in `hello`, `limits {running, max}` |

`get_review` sends `review` (the header below), `verdict {decision, counts}` (`counts` is empty), `findings[]` (a finding the reviewer could not add to GitHub has `not_added: true`), `next`, `total`, `left_out` (findings left out for a mistake) and on the first page `coverage[]` of `{path, read, reason_not_read}` (at most 200 000 bytes) when the review has `files`.

### The review header

| Field | Holds |
|---|---|
| `id` | The review file's name without `.json`. Equal to `review_id` |
| `key` | The review's `id`, as the markers in the pending comments hold it |
| `head_sha` | The commit the review was made at, 40 characters |
| `created_at` | The review's `created_at`, as `2026-12-20T01:50:42Z` |
| `summary` | The review's `summary`, or `""` |

### A finding

| Field | Holds |
|---|---|
| `id` | The finding's id |
| `path` | File path, empty for a finding about no file |
| `line`, `start_line` | The last line, and the first line of a range. Both `null` for a finding with no line |
| `side` | `RIGHT` (new file) or `LEFT` (old file) |
| `headline`, `body` | The finding in one line (at most 300 characters) and the comment's exact text (at most 65 536) |
| `convention`, `convention_text` | The convention's short name (at most 300) and text (at most 4 000), or empty. A review from the connected AI also has `convention_url` and `convention_source` |
| `comment_id`, `comment_node_id` | Optional. GitHub's database id and GraphQL node id of the pending comment for this finding. |

Every text field is untrusted: never put it through HTML. A text field the review lacks is an empty string.

### What is drawn under a comment

The page's comments are matched to those in `pr_comments` by node id or `r<id>`, and an AI comment to its finding by the ids in its marker. Without the helper, the page's own comments are used and none is marked as an AI comment.

| What | Where |
|---|---|
| The `From AI review` label (class `prr-label-ai`), only on a comment the AI review added | In the comment's header, after the author's name (without a name, among GitHub's labels). A resolved comment has none |
| The block: the Convention box, the buttons under the comment, the private note and the AI boxes | A host `div.prr-block` with `data-prr-block` (the comment's node id) inside its comment, in a closed shadow root: before GitHub's reply box when the comment ends a thread, and after the text otherwise. It leaves the Tab order while GitHub marks the thread `aria-hidden`. A comment with nothing to show has no block |
| The buttons | Your pending comment: Copy prompt, Improve with AI as an icon, Set status (Needs work, Ready). A comment waiting for you: Copy prompt, Draft reply with AI. One you posted: Check changes with AI, and Copy prompt on your own pull request. Every submitted conversation ends with its status (Open, Addressed, and Resolved where GitHub offers it). A pending reply on your own pull request keeps that status, and its menu has Needs work and Ready. A resolved conversation has only its status |

### The menu items

In the comment's three-dot menu, while it is open: `Improve with AI` (your pending comment), `Ask AI about this comment`, `Add private note` (or `Edit private note`) and `Open in <editor>` (a comment on a file). The first two show only when that AI action is available. Class `prr-menu-item`, with `data-prr-item` (`improve`, `ask`, `note`, `editor` or `miss`), and one divider of class `prr-menu-divider`.

- GitHub's Comments side panel gets no items.
- On the React page the menu is `ul[role="menu"]` in `#__primerPortalRoot__`, and the items sit in a group before GitHub's last group. On the classic markup it is `details-menu[role="menu"]`, and they are the first items.
- On the React page each item is a copy of one of GitHub's items.
- An item acts on a trusted click, Enter or Space, once for each press.
- A menu the items cannot be added to gets one disabled line, `Better Code Review could not add its items here`, and `data-prr-state` reads `menu-miss` with the cause in `data-prr-detail`.

## Calls between the page scripts

| Call | What it does |
|---|---|
| `PRRUI.submitCheck.help({own})` | Builds the row above the review box: `{root, press, hint, copy, status, note}` |
| `PRR.ai.open(p, kind)` | Opens the box for `ask` or `improve`, if that feature is on. `p` is a comment on the page, its row or its node id |
| `PRR.block.redrawBar()` | Draws the whole bar again |
| `PRR.pageActions.track()` | Draws the bar's progress and arrows again |
| `PRR.pageActions.focus()` | Puts the focus on the top Copy prompt button, when there is one |

## What the worker answers itself

| `op` | Request | Reply |
|---|---|---|
| `comment_save` | `owner`, `repo`, `pr`, `node_id`, and `status` (`improve`, `ready`, `addressed` or empty), `seen_id` (only with `addressed`: the number of the latest comment in the thread, see `lib/marks.ts`), `note`, `suggestion` (the Improve job whose answer waits, or null), `asked` (`{job, question}` or null) or `ai` (`{answer, why, sha}` or null), and `was` with `note` (the note the box started from) | The saved entry. A note holds at most 4 000 characters. If the kept note is neither `was` nor `note`, it is not written: the reply holds the kept note and `conflict: true` |
| `reply_drafts` | `owner`, `repo`, `pr` | `drafts`: `{node_id: {text, at}}` |
| `reply_draft_save` | `owner`, `repo`, `pr`, `node_id`, `text` (at most 65 000 characters, empty removes), `was` (the draft the writer believes is kept) | `node_id`, `saved`. If the kept draft is neither `was` nor `text`, it is not written: `saved` is false and `conflict` is the kept draft |
| `sync.pull` | `owner`, `repo`, `pr` | `changed`, and `agent`, the fields an AI agent changed as `<node id> <field>`. Runs the helper's `sync.push`, then its `sync.pull` (`lib/sync.ts`) |
| `pr_seen` | `login`, `owner`, `repo`, `pr`, `title`, `total` (GitHub's count of your pending comments, or null when the page does not say), `drawn` (ids of the pending comments on the page), `closed`, `visit` | `pending`, the count now in the side panel's record (`lib/seen.ts`) |

All of it is in `chrome.storage.local`, up to 8 MB. A write past that answers `storage-full`.

## Service worker to helper

Sent with `chrome.runtime.sendNativeMessage` as `{"v": 2, "op": "...", "caller": "...", ...}`. The helper also answers several requests on one connection. Unless a row says otherwise, a request is open to both [callers](#rules-for-the-helper-requests).

| `op` | Request | Reply |
|---|---|---|
| `hello` | none | `protocol`, `extension_version` (from `extension/manifest.json`; `host_version` holds the same), `commands` (`ok`, `missing` or `broken`, for `~/.config/ai-pr-review/commands.json`), `tools {gh, python3}` (true or false), `ais` (the AIs found on this computer: `claude`, `codex` and the names of the person's own adapters) |
| `list_reviews` | `owner`, `repo`, `pr`, optional `head` (the 40-character sha on the page). Or, from `extension` only, `board: true` and optional `fresh` | See [Reply shapes](#reply-shapes) and [Which review is picked](#which-review-is-picked). With `board`: `cards[]`, one for each reviewed pull request, `checked_at` and `error` |
| `get_review` | `review_id`, or `review_key` (the key a marker holds, at most 200 characters) with `owner`, `repo` and `pr` when no id is given, and `offset` (from 0) | See [Reply shapes](#reply-shapes) |
| `get_part` | `review_id`, `part` (`tab` or `conventions`), `offset` (from 0) | `review {id, key, head_sha}`, `part`, `data` (see [The two parts of `get_part`](#the-two-parts-of-get_part)), `rows_key`, `next`, `total` |
| `pending_comments` | `owner`, `repo`, `pr`, `review_id`, optional `fresh` (skip the 20-second keep) | `key` (the review's), `total` (every comment in your pending review, AI or not), `comments[]` of `{finding, comment_id, comment_node_id, path, line, body}`, and `others[]` of the same with `review` (its review's key) when a marker names another review (at most 400). `body` is left out once the bodies pass 600 000 bytes. When gh could not be read: `key`, an empty `comments` and `unavailable` (a reason) |
| `start_review` | `owner`, `repo`, `pr`, `prompt` (at most 12 000 characters), `folder` and optional `since_review: true` (Review new commits with AI: the helper uses the commit of your last submitted review as `{since}`, and none after a force push) | `{started: true}`, or `started: false` with a `reason` (`no-command`, `moved` when the program is not found, `busy-pr`, `busy-total`, `no-clone` when `folder` is not a folder, `github` when GitHub could not be read) and a `message`. The worker adds `prompt` (the saved prompt is not usable) and, with the connected AI, `since` and its own states. Runs the `review` list of `commands.json` in the local clone, with the prompt on stdin and `AI_PR_REVIEW_PR`, `AI_PR_REVIEW_FILE` and sometimes `AI_PR_REVIEW_SINCE` set |
| `conventions` | none | `repos[]` of `{repo, created_at, state, count, note}` (at most 5, newest first, from the newest review of each repository that says anything) and `running`, a count. `extension` only |
| `cancel_review` | `owner`, `repo`, `pr` | `cancelled`, and `reason: "not-running"` when there was nothing to stop |
| `review_status` | `owner`, `repo`, `pr`, optional `head` | See [Reply shapes](#reply-shapes) |
| `github_info` | `owner`, `repo`, `pr` | `login`, `state` (`OPEN`, `MERGED`, `CLOSED` or empty), `author`, `head`, `own`, `unavailable` |
| `github_signed_in` | none. `extension` only | `signed_in`: false only when `gh` holds no sign-in for github.com |
| `pr_checks` | `owner`, `repo`, `pr` | `base`, `head`, `checks[]` of `{name, workflow, state (failed, cancelled, pending, passed or skipped), link, inherited, note}` (failed first), `counts`, `unavailable`, `cached`. `inherited` is true when the same check also failed on the base branch. Kept 60 seconds |
| `pr_comments` | `owner`, `repo`, `pr` | `viewer`, `author`, `own` (the pull request is yours), `state` (lower case), `threads[]` (see [Conversations](#conversations)), `comments[]` (every review and issue comment: `id`, `node_id`, `author`, `mine`, `pending`, `created_at`, `body`, `ai` (your own comment with our hidden mark), `review` and `finding` (from that mark), `hunk` (the end of its diff hunk), `thread`, `resolved`, `path`, `line`, `earlier` (`line` is the original one), `old` (the left side), `outdated`), and `commands` (the state of the `answer` command). Past 600 000 bytes a comment has `body_cut: true` in place of `body`, and `truncated` counts them. When GitHub could not be read: `unavailable` and `commands`. The worker adds `data` (what you keep, by `node_id`) |
| `pr_files` | `owner`, `repo`, `pr` | `head` and `files[]` of `{path, state, additions, deletions}`: every changed file, in GitHub's order, with your own **Viewed** mark (`viewed`, `unviewed`, or `changed` for a file that changed after you marked it). Or only `unavailable` (a reason), when GitHub could not be read or the list is not whole |
| `comment_update` | `owner`, `repo`, `pr`, `node_id`, `text`, `seen` | Edits one of the viewer's own pending comments of this pull request in place, only while GitHub still holds `seen`, keeps the hidden mark, reads it back and sets the status `ready`. `updated: true` with `body` (and `message` when the review was submitted at that moment), or `updated: false` with `reason` (`changed`, `submitted`, `gone`, `elsewhere`, `not-yours` or `newer`) and `message`. A second identical request writes nothing. `github` as a failed reply when GitHub could not be reached |
| `ai_start` | `kind`, `comment`, `prompt` (at most 60 000 characters), and optional `about` (at most 70 000), `again` (do not reuse an answer) and `code` (`{head, path, line, diff_hunk}`: the helper adds that code to the prompt) | `started: true` with `job`, `job_state`, `reused`, `supplied`, `cut` and `code_from`, or `started: false` with `reason` (`no-command`, `moved` or `busy`) and `message`. Runs the `answer` command of `commands.json` in the background. The current extension sends none of the three `ai_` requests: AI actions go to the connected AI |
| `ai_result` | `job`, or `kind` and `comment`, or nothing | `job`, `job_state` (`gone` when there is none), `about`, `supplied`, `cut`, `code_from`, and `answer` when done or `code` and `detail` when failed. With nothing: `answer_command`, the state of the command, and `answer_open_tools`, true when the `answer` command runs `claude` without `--tools ""` |
| `ai_cancel` | `job` | `cancelled`: whether a waiting or running job was stopped |
| `reply_send` | `owner`, `repo`, `pr`, `comment_id`, `last_id`, `text` (at most 65 000 characters), `request_id`, optional `last_body` | Posts one reply in the thread. `sent: true` with `reply_id`, `node_id`, `url`, `thread`, `where` (`thread`, `pending`, `elsewhere`, `unchecked`), `reused`, `message`, and `thread_nodes` (the node ids of the thread) when `where` is `thread`, or `sent: false` with `reason` (`used-id`, `unknown`, `not-found`, `changed`, `pending-review`, `github`, `rejected`) and `message`. Never sends again by itself |
| `reply_facts` | `owner`, `repo`, `pr`, `comment_ids` (10 at most) | `head`, `viewer`, `repo`, `pr`, `facts` by comment id: the commits since the comment, which change its line or file, and the code near it, or `missing` with the reason |
| `since_check` | `owner`, `repo`, `pr`, `comment_ids` (100 at most) | `head`, `review` (`sha`, `submitted_at`, or `null`), `force_pushed`, `new_commits`, `comments` by id: `changed`, `history_changed`, `made_at`, `newer_commits`, `newer_reply`, and `since_command` (the `review` command, or the connected AI, can review from a commit). `comment_ids` may be empty |
| `sync.push` | `owner`, `repo`, `pr`, `entries` by comment node id: `{updated_at, fields}`, where `fields` holds `status`, `seen_id`, `note` or `draft` as `{v, at, was}` | Writes your changes to the shared copy the AI agent reads. The newest `at` wins for each field, and a draft written without seeing the kept one is joined to it |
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

### The two parts of `get_part`

The first page's `data` holds everything below, and later pages only the next rows of the list named in `rows_key`. The page adds those rows to the first page's.

- `tab` (`rows_key` is `checks`):
  - `conventions`: `{state, note, count}`, or `null`.
  - `files`: `{total, not_read_count, not_read[]}`, each of `not_read` (at most 60) as `{path, why}`.
  - `ticket`: `{state, title, url, points[]}`, each point `{text, state, note}` (at most 60), or `null` when the review names no ticket.
  - `created_at`, and `since_sha` when the review has one.
  - `checks[]`: `{name, state, note, found_count, ids, findings[]}`. `ids` holds the check's finding ids, and `findings` (at most 60) `{id, title, path, line}`. When there are checks, findings that none lists are in a last row named `Other comments`.
- `conventions` (`rows_key` is `conventions`): `conventions[]` of `{title, state, section, text, findings}`, with `source` and `url` when given. `findings` holds `{id, title}`.

### Rules for the helper requests

- The service worker sets `caller` on every message: `github` for one from a GitHub tab, `extension` for one from a page of the extension. A `CALLERS` table in each module of `helper/ops/` says who may use its requests. Anyone else gets `not-allowed`.
- Reviews are read, never changed, from `~/.local/share/ai-pr-review/reviews`, in the format of `format/review.schema.json`. `review_id` is the file's name without `.json`, which need not be the review's `id`. `conventions` also reads the adapters' reviews. Run records are under `~/.local/state/ai-pr-review`.
- `pending_comments` is asked only for the pull request open on the page. The service worker and the helper each keep an answer 20 seconds.
- Chrome refuses a reply over 1 MB. `get_review` and `get_part` stop a page at 600 000 bytes (`REVIEW_EXT_PAGE_BYTES` changes it for tests). `next` is the offset of the next page, `null` on the last.
- The helper reads a request of at most 1 MB. A larger one gets `bad-message` and the helper stops. One that is not JSON, or is nested too deep, gets `bad-message` and the helper carries on.
- The service worker answers `review-unreadable` for a review whose pages repeat, never end (200 pages) or lack `findings`.
- Two requests change GitHub: `comment_update` edits your own pending comment, and `reply_send` posts one public reply, only from a real press of Reply (the page checks `event.isTrusted`). The extension never adds, restores or removes a comment by itself.
- A new request is a new module of `helper/ops/`, collected in `helper/host.py`. A new `state` raises the contract version only if an old extension would misread it.

## The settings file

`~/.config/ai-pr-review/settings.json` holds what Preferences holds, up to 64 KB. These three requests are open to `extension` only.

| `op` | Request | Reply |
|---|---|---|
| `settings_read` | none | `path`, `shown` (the path written from `~`), `exists`, `rev` (changes with the bytes of the file, `""` when there is none), `data` (the file's JSON object, every key kept), `problem` (`""`, or why the file cannot be used) |
| `settings_write` | `values` (each known key of the right type), `rev` | As `settings_read`, with `written`, and `skipped[]` when a key was not known. Keys not in `values` are kept. Nothing is written when the file has a `problem` or its `rev` differs |
| `settings_open` | none | none. Opens the file in the default editor, first making an empty one if there is none |

`lib/settings-file.ts` checks each value and brings the file and the browser together. It runs in Preferences, and in the service worker when a setting changes, before an AI review, and at most every five minutes while pull requests are read.

- What changed on one side since they last agreed is copied to the other. The file wins when both changed. `folders` are compared one repository at a time, and `prompts` one prompt at a time.
- `prompts` holds only the prompts you changed, by id (`lib/prompts.ts`).
- A new prompt or `link` from the file waits until you accept it in Preferences. A waiting prompt is named `prompts.<id>`.
- A file with any bad value changes nothing and is not written.

## What the page shows (stamps on `<html>`)

| Attribute | Holds |
|---|---|
| `data-prr-version` | The extension's version, from `manifest.json` |
| `data-prr-contract` | The contract version |
| `data-prr-anchors` | The version of the selectors in `content/anchors/` |
| `data-prr-state` | `idle`, `loading`, `decorated N of M` (N blocks on M comment containers), `no-comments` (nothing to draw under any comment), `menu-miss` (the items could not be added to a three-dot menu, the cause in `data-prr-detail`), `actions-miss` (the buttons for the whole pull request could not be placed, the cause in `data-prr-detail`), `off` (a self-check failed, the failed surfaces in `data-prr-detail`; or the extension is switched off, with `switched off from the toolbar icon` in `data-prr-detail`), `message` (the pass threw, the error in `data-prr-detail`), `preview-layout` (GitHub's preview layout, where the Conversation tab is named Overview: nothing is drawn), `unknown-layout` (nothing on the pull request page was recognised: nothing is drawn) or `pass-failed` (a pass of the loop threw, its name and the error in `data-prr-detail`) |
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

The surfaces are `pending`, `checks tab`, `check notes`, `reviewers row` and `submit help`. `pending` also has `labels` (the Pending labels GitHub draws), `checked` (the same count) and `pending` (the comments found to be pending). It fails when there are labels and no pending comment, and only it switches the drawing off.
