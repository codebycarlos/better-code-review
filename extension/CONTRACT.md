# Message contract, version 2

Content script (on github.com) asks the **service worker** (`sw.ts`), and the service worker asks the **helper** (`helper/host.py`, started by Chrome through native messaging).

Statuses, private notes and unsent reply drafts need no helper: the service worker keeps them in `chrome.storage.local` (`lib/keep.ts`). Open in editor is a link the page builds (`lib/editor-link.ts`).

- Helper name: `com.ai_pr_review.helper`
- Launcher: `./install` copies the helper to `~/.local/share/ai-pr-review/helper/<version>/`, writes a launcher there, and writes the helper manifest `com.ai_pr_review.helper.json` pointing at that launcher
- Extension ID, derived from the `key` in `manifest.json`: `emgjgenhgagdpbfoekonofheaoefokoj`. The manifest's `allowed_origins` is `["chrome-extension://emgjgenhgagdpbfoekonofheaoefokoj/"]`
- The Chrome Web Store gives the extension another ID. `./install --extension-id <id>`, which the release's `better-code-review-helper.sh` runs, installs the helper alone and adds that ID to `allowed_origins`; the ID is kept in `~/.local/share/ai-pr-review/extension-id`

The version lives in `lib/protocol.ts` (`version`), `helper/ops/__init__.py` (`PROTOCOL`) and the title above. `tests/helper/test-ext-manifest.py` keeps the three equal and checks that every `state` below is in `lib/protocol.ts`.

- Every request and reply carries `"v": 2`, the sender's contract number. See [Versions](#versions).

## Versions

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
- **Release order.** Publish the helper release (the `v*` tag on GitHub) before sending the same version to the store, so the download is there when the extension updates.

## What version 2 changed

- The helper chooses the review to show. The page's commit goes to `list_reviews` as `head`, and the reply names the review in `pick`. `review.load` passes that name on as `review_id`.
- A saved review is in the shared format (`format/review.schema.json`), and a finding and the review header carry only the fields below.
- `get_part` has two parts, `tab` and `conventions`, for the Checks tab.
- The extension never adds, restores or removes a comment by itself.
- Unresolved comments are counted only from the helper's `pr_comments`: the page alone does not say which threads are resolved.

## Replies

```json
{"v": 2, "ok": true}
{"v": 2, "ok": false, "state": "no-review", "detail": "owner/repo#12"}
```

A failed reply has a `state` from this table and a `detail` of 200 characters or fewer. The content script stamps both on `<html data-prr-state>` and `data-prr-detail`.

| `state` | Meaning |
|---|---|
| `host-missing` | Chrome has no helper manifest, or one that allows another copy of the extension (the detail says `forbidden`). Preferences, under Helper, has the steps |
| `host-error` | The helper did not start, exited, or hit a bug |
| `no-review` | No saved review for this pull request |
| `review-missing` | The review folder is gone, the id is not a plain folder name, or no review of the pull request holds the `review_key` |
| `review-unreadable` | The review file is missing or not JSON |
| `bad-message` | The request is not JSON, or a field has the wrong type |
| `storage` | The browser could not save your data |
| `storage-full` | The browser storage for your data is full. Nothing was saved |
| `bad-op` | The receiver does not know the request. From the helper, the service worker passes it on as `protocol` |
| `protocol` | The other side speaks another contract version |
| `not-allowed` | The request is not open to this `caller`, as the `caller` bullet under the helper requests explains. The service worker also sends it, without asking the helper, to a GitHub tab that asks while the switch in the toolbar popup is off |
| `finding-missing` | The review has no finding with that id |
| `no-place` | The finding has no file and line to put a comment on |
| `refused` | GitHub or `gh` refused the change (a closed or merged pull request, a line outside the diff, a missing permission) |
| `head-moved` | The pull request has new commits since the review. Nothing was added |
| `github` | `gh` could not reach GitHub or is signed out |

## Content script to service worker

Sent with `chrome.runtime.sendMessage`. The service worker ignores any sender that is not this extension.

| `type` | Request | Reply |
|---|---|---|
| `review.load` | `owner`, `repo`, `pr` (strings), `head` (the 40-character sha on the page, or `""`), optional `fresh: true` (skip the 20-second keep and read GitHub now; the page sends it on every load), optional `keys[]` (the review keys the page read from its pending comments' markers, at most 20) | `review_id` (the review file the helper chose), `review` (see [The review header](#the-review-header)), `verdict {decision, counts}`, `findings[]`, `left_out` (how many findings of the review file have a mistake and so are not in `findings`), `coverage[]` (from the review's first `get_review` page, absent for a review that holds none), `stale`, `pending_unavailable`, and `older[]` when an earlier review was loaded (see [Earlier reviews](#earlier-reviews)) |
| `review.part` | `review_id`, `part` (`tab` or `conventions`), `offset` (from 0). Sent by the Checks entry | The helper's reply to `get_part`, unchanged. The worker sets `caller` from the sender |
| `row.op` | `op` (one of `start_review`, `cancel_review`, `review_status`, `github_info`, `get_review`, `pending_comments`, `pr_checks`, `pr_comments`, `pr_files`, `comment_save`, `delete_ai`, `comment_update`, `ai_start`, `ai_result`, `ai_cancel`, `reply_send`, `reply_drafts`, `reply_draft_save`, `pr_seen`, `reply_facts`, `since_check`), `fields`. Sent by the AI review row under Reviewers, the Checks tab, the comment blocks and the Actions menu. For `ai_start` the service worker writes the prompt itself from `fields` (kinds `improve`, `ask`, `reply`, `replies`, `addressed`), and answers `refused` when that AI action is switched off. The worker sets `folder`, the folder kept for this repository, for `start_review`. `comment_save`, `reply_drafts` and `reply_draft_save` are answered by the worker from its own storage, with the shapes under [What the worker answers itself](#what-the-worker-answers-itself) | The reply, unchanged. Any other `op` gets `bad-op` |
| `open.options` | none. Opens the extension's preferences page | none |
| `inbox.read` | optional `force: true` (the **Refresh** button). Only a page of this extension may send it; a GitHub tab gets `not-allowed` | `inbox`, described under [The inbox](#the-inbox) |

### The inbox

`lib/inbox.ts` reads three addresses of `github.com/pulls/inbox/queries` with the browser's GitHub sign-in. No helper takes part. GitHub does not document these addresses. When `pageInfo.totalCount` is more than the rows of the first answer, it asks for `&page=2` and on, up to 4 requests and 100 rows a section, and stops when a page adds nothing.

`inbox` is `{state, sections, login, at, waitUntil}`:

| `state` | `sections` |
|---|---|
| `ok` | One `{key, rows[]}` for each section, in order. A section that could not be read has no rows and `failed: true`. One read only in part has `total`, GitHub's count |
| `offline` | The last list, or `null` |
| `signed-out`, `changed` | `null` |

A row is `{owner, repo, pr, title, author, reason}`, read from `payload.pullsInboxSurfaceContentRoute.results`. A section needs `pageInfo.totalCount`. A row needs a `category`; `reason` is empty for one without words of its own. The result is kept in `chrome.storage.session` under `prr.inbox`. It is read again when it is over 2 minutes old or on `force`, and not by itself for 10 minutes after a 403 or 429. A change of `prr.login` deletes it.

`review.load` works in this order:

1. It sends `head` to `list_reviews` and loads the review the helper names in `pick`. The service worker has no rule of its own. An empty list is `no-review`, and a list with rows and no `pick` among them is `host-error`.
2. It sets `stale` when the picked review was made at another commit than `head`.
3. It pages through `get_review` until `next` is `null`.
4. It asks `pending_comments` once and adds `comment_id` and `comment_node_id` to each finding GitHub has a comment for.
5. It loads the earlier reviews that the pending comments' markers name, and returns them in `older[]`.

When `pending_comments` fails or has no gh, the findings carry no ids.

### Earlier reviews

A pending comment keeps the marker of the review that added it. After a second review of the pull request, the page shows the newer review, and the comments the first one added are still pending. `review.load` loads the review each of those comments came from, so they keep their Convention box.

- **Which reviews are loaded.** The ones a marker names. gh reads those keys into `others[]` of `pending_comments`, and the page sends the keys it read in `keys[]`. The key of the review shown is left out. At most 8 are loaded.
- **How one is read.** `get_review` with `review_key`, `owner`, `repo` and `pr`, paged like the review shown. Of two reviews with one key a finished one is read first, then the newest. The service worker keeps each one 5 minutes, and keeps a key that no review holds for 20 seconds.
- **What comes back.** `older[]` holds one `{review_id, review, findings[]}` for each earlier review, with `review` and `findings` as `get_review` sends them. A finding carries `comment_id` and `comment_node_id` when `others[]` named its comment. `review.created_at` is filled from `list_reviews` for a review that holds no date of its own.

`keys[]`, `older[]`, `review_key` and `others[]` are optional fields, so the version stays 2. A helper that does not know them ignores them and the extension marks the comments of the review shown, as it did before.

### Which review is picked

`start_review`, `cancel_review` and `review_status` go to the helper's `review` command when `commands.json` has one. With none, the worker (`lib/reviews.ts`) uses the connected AI, and `review_status` still gives the decision and last run of the reviews the helper saved.

A pull request can have more than one saved review. `list_reviews` and `review_status` use one rule (`pick_review` in `helper/ops/store.py`), so the AI review row and the comments read the same review.

1. Only reviews whose `state` is `done` count. A review that is still running or that failed never replaces the last finished one. With none, `pick` is `""` and `review` is `null`.
2. Among them, the reviews made at `head` come first. With none, or with no `head`, they are those made at the commit of the newest one, and `pick_matches_head` is `false`.
3. Of those, the newest `created_at` wins.

### Reply shapes

`unreadable[]`, in `list_reviews` and `review_status`, is `{file, reason}` for each saved file of this pull request that was left out whole: `file` is the file name, `reason` says why in plain words. At most 20. A file counts for the pull request its `pr` names, so a file that names none is not listed. A bad file never hides a good one.

`list_reviews` sends `reviews[]` (newest first) of `{id, owner, repo, pr, head_sha, created_at, findings, state}` (`findings` is a count), `pick` (a review id or `""`), `pick_matches_head` and `unreadable[]`.

`review_status` sends:

| Field | Holds |
|---|---|
| `running` | `null`, or `{stage, stage_key, done, of, started_at, elapsed_seconds, quiet_seconds, message, can_stop}`. `stage` is the review's `progress.text`, `done` and `of` its `progress.done` and `total` (`null` when not given), `message` the review's own line, or `""`. `can_stop` is true only for a run that the helper started, which `cancel_review` can stop |
| `last` | `null`, or how the newest run ended: `{state, headline, reason, not_added, checks, log_tail, started_at, finished_at, answer}`. `state` is `cancelled`, `failed`, `stopped` (the review says `stopped`, `reason` is its `message`), `no_review` (the command ended well and saved nothing), `unreadable` (the run's own file was left out, `reason` is `<file>: <why>`) or `partial` (a check failed, `reason` names it). `answer` (at most 20 000 characters) and `reason` have secrets hidden and the home folder written `~` |
| `review` | `null`, or the picked review: `{id, head_sha, created_at, findings, matches_head, decision, rules, message}`. `message` is the review's own line, or `""` |
| `comments` | `null`, or what adding the comments of that review came to: `{state (partial or done), reason, added, skipped, failed, total}`. `reason` is the `why` of the first comment not added, as written. `skipped` counts `already_there`, which `total` leaves out: `total` is `added` plus `failed` |
| `unreadable` | As above |
| `commands`, `limits` | `commands` as in `hello`, `limits {running, max}` |

`get_review` sends `review` (the header below), `verdict {decision, counts}`, `findings[]` (a finding the reviewer could not add to GitHub has `not_added: true`), `next`, `total`, `left_out` (findings left out for a mistake) and on the first page `coverage[]` of `{path, read, reason_not_read}` (at most 200 000 bytes) when the review lists unread files.

### The review header

`review` in the replies of `review.load` and `get_review`.

| Field | Holds |
|---|---|
| `id` | The review file's name without `.json`. Equal to `review_id` |
| `key` | The review's `id`, as the markers in the pending comments hold it |
| `head_sha` | The commit the review was made at, 40 characters |
| `created_at` | When the review was saved, as `2026-12-20T01:50:42Z` |
| `summary` | The pending review's text, or `""` |

### A finding

| Field | Holds |
|---|---|
| `id` | The finding's id |
| `path` | File path, empty for a finding about no file |
| `line`, `start_line` | The last line, and the first line of a range. Both `null` for a finding with no line |
| `side` | `RIGHT` (new file) or `LEFT` (old file) |
| `headline`, `body` | The finding in one line (at most 300 characters) and the comment's exact text (at most 65 536) |
| `convention`, `convention_text` | The convention's short name (at most 300) and text (at most 1 200), or empty |
| `comment_id`, `comment_node_id` | Optional. GitHub's database id and GraphQL node id of the pending comment for this finding. The page shows the database id as `#r<id>` and the node id as `data-marker-navigation-comment-id` |

Every text field is untrusted and limited in length. Render it with `textContent` only. A field missing from the review comes as an empty string.

### What is drawn under a comment

The comments of the page are matched to the ones `pr_comments` reads from GitHub, by node id or `r<id>`. GitHub's own comment is left as it is. A comment the AI review added carries the AI review and finding ids, and its finding is read from the saved review by those ids. With no helper, the page's own comments are used and nothing is marked as an AI review comment.

| What | Where |
|---|---|
| The `AI review` label (class `prr-label-ai`), only on a comment the AI review added | In the comment's header, right after the author's name (without a name, among GitHub's own labels). A resolved comment, one you spoke last on and a status bot's have none |
| The block: the Convention box, the buttons under the comment, the private note and the AI boxes | A host `div.prr-block` with `data-prr-block` (the comment's node id) inside its comment, in a closed shadow root: before GitHub's reply box when the comment ends a thread, and after the text otherwise. It leaves the Tab order while GitHub marks the thread `aria-hidden`. A comment with nothing to show has no block |
| The buttons | Your pending comment: Copy prompt, Improve with AI as an icon, Set status (Needs work, Ready). A comment waiting for you: Copy prompt, Draft reply with AI. One you posted: Check changes with AI, and Copy prompt on your own pull request. Every submitted conversation, waiting or not, ends with its status (Open, Addressed, and Resolved where GitHub offers it). A pending reply on your own pull request keeps that status, and its menu has the reply's own Needs work and Ready. A resolved conversation has only its status |

### The menu items

Inside the comment's own three-dot menu, while it is open: `Improve with AI` (your pending comment), `Ask AI about this comment`, `Add private note` and `Open in <editor>` (a comment on a file). The first two show only when their AI commands are set up. Class `prr-menu-item`, with `data-prr-item` (`improve`, `ask`, `note`, `editor` or `miss`), and one divider of class `prr-menu-divider`.

- GitHub's Comments side panel gets no items, because its comments carry no id to match. On the React page the menu is `ul[role="menu"]` in `#__primerPortalRoot__`, and the items sit in a group before GitHub's last group. On the classic markup it is `details-menu[role="menu"]`, and they are the first items.
- Each item is a copy of one of GitHub's own items in the same menu, made again on every open.
- An item acts on a trusted click and on a trusted Enter or Space, once for each press. The arrow keys are left to GitHub.
- A menu the items cannot be added to gets one disabled line, `AI review actions unavailable here`, and `data-prr-state` reads `menu-miss` with the cause in `data-prr-detail`.

## Calls between the page scripts

| Call | What it does |
|---|---|
| `PRRUI.submitCheck.help({own})` | Builds the row above the review box: `{root, press, hint, copy, status, note}` |
| `PRR.ai.open(p, kind)` | Opens the box for `ask` or `improve`, if that feature is on. `p` is a comment on the page, its row or its node id |
| `PRR.block.redrawBar()` | Draws everything of ours in the bar again |
| `PRR.pageActions.track()` | Draws the bar's progress and arrows again, and nothing else. Scrolling calls it |
| `PRR.pageActions.focus()` | Puts the focus on the Review tools button, which is there on every pull request once the comments are read |

## What the worker answers itself

| `op` | Request | Reply |
|---|---|---|
| `comment_save` | `owner`, `repo`, `pr`, `node_id`, and `status` (`improve`, `ready`, `addressed` or empty), `seen_id` (only with `addressed`: the number of the latest comment in the thread, see `lib/marks.ts`), `note`, `suggestion` (the Improve job whose answer waits, or null) or `ai` (`{answer, why, sha}` or null), and `was` with `note` (the note the box started from) | The saved entry. If the kept note is neither `was` nor `note`, it is not written: the reply holds the kept note and `conflict: true` |
| `reply_drafts` | `owner`, `repo`, `pr` | `drafts`: `{node_id: {text, at}}` |
| `reply_draft_save` | `owner`, `repo`, `pr`, `node_id`, `text` (empty removes), `was` (the draft the writer believes is kept) | `node_id`, `saved`. If the kept draft is neither `was` nor `text`, it is not written: `saved` is false and `conflict` is the kept draft |
| `pr_seen` | Answered by the service worker alone: `login`, `owner`, `repo`, `pr`, `title`, `total` (GitHub's count of your pending comments, or null when the page does not say), `drawn` (ids of the pending comments on the page), `closed`, `visit`. It keeps the side panel's record (`lib/seen.ts`) | `pending`, the count the record now holds |

A write that would pass the size limit answers `storage-full`.

## Service worker to helper

Sent with `chrome.runtime.sendNativeMessage` as `{"v": 2, "op": "...", ...}`. The helper also answers several requests on one connection.

| `op` | Request | Reply |
|---|---|---|
| `hello` | none | `protocol`, `extension_version` (from `extension/manifest.json`; `host_version` holds the same), `commands` (`ok`, `missing` or `broken`, for `~/.config/ai-pr-review/commands.json`), `tools {gh, python3: true or false}` |
| `list_reviews` | `owner`, `repo`, `pr`, optional `head` (the 40-character sha on the page). Or `board: true` and optional `fresh`, for `extension` callers only | See [Reply shapes](#reply-shapes) and [Which review is picked](#which-review-is-picked). With `board`: `cards[]`, one for each reviewed pull request, `checked_at` and `error` |
| `get_review` | `review_id`, or `review_key` (the key a marker holds, at most 200 characters) with `owner`, `repo` and `pr` when no id is given, and `offset` (from 0) | `review` (see [The review header](#the-review-header)), `verdict`, `findings[]`, `next`, `total`, `left_out`, and on the first page `coverage[]` of `{path, read, reason_not_read}` (unread files first, at most 200 000 bytes) when the review holds coverage |
| `get_part` | `review_id`, `part` (`tab` or `conventions`), `offset` (from 0), `caller` as every request | `review {id, key, head_sha}`, `part`, `data` (see [The two parts of `get_part`](#the-two-parts-of-get_part)), `rows_key`, `next`, `total`. Open to `github` and `extension` callers |
| `pending_comments` | `owner`, `repo`, `pr`, `review_id`, optional `fresh` (skip the 20-second keep) | `total` (every comment in the pending review now, AI or yours; without it the row shows no number), optional `body`, `path` and `line` on each comment (what the copy buttons build their text from); `key`, `comments[]` of `{finding, comment_id, comment_node_id}`, `others[]` of `{finding, comment_id, comment_node_id, review}` when pending comments carry the marker of another review (`review` is that review's key, at most 400 rows), and `unavailable` (a reason) when gh could not be read |
| `start_review` | `owner`, `repo`, `pr`, `prompt` (at most 12000 characters; the service worker adds it), `folder` and optional `since_review: true` (Review new commits with AI: the helper uses the commit of your last submitted review as `{since}`, and none after a force push) | `{started: true}`, or `started: false` with a `reason` (`no-command`, `busy-pr`, `busy-total`, `no-clone` when `folder` is empty, `github` when GitHub could not be read) and a `message`. Runs the `review` list of `commands.json` in the local clone, with the prompt on stdin and `AI_PR_REVIEW_PR`, `AI_PR_REVIEW_FILE` and sometimes `AI_PR_REVIEW_SINCE` set |
| `conventions` | none | `repos[]` of `{repo, created_at, state, count, note}` (at most 5, newest first, from the newest review of each repository that says anything) and `running`. Open to `extension` callers only |
| `cancel_review` | `owner`, `repo`, `pr` | `cancelled` |
| `review_status` | `owner`, `repo`, `pr`, optional `head` | `running` (`{stage, stage_key, done, of, started_at, elapsed_seconds, quiet_seconds, message, can_stop}` or null), `last` (`{state (cancelled, failed, stopped, no_review, unreadable or partial), headline, reason, not_added, checks, log_tail, started_at, finished_at, answer}` or null), `review` (`{id, head_sha, created_at, findings, matches_head, decision, rules, message}` or null), `unreadable[]`, `comments` (`{state (partial or done), reason, added, skipped, failed, total}` or null), `commands` and `limits {running, max}` |
| `github_info` | `owner`, `repo`, `pr` | `login`, `state` (`OPEN`, `MERGED`, `CLOSED` or empty), `author`, `head`, `own`, `unavailable` |
| `github_signed_in` | none, for `extension` callers only | `signed_in`: false only when `gh` holds no sign-in for github.com. Asked by the side panel |
| `pr_checks` | `owner`, `repo`, `pr` | `base`, `checks[]` of `{name, workflow, state (failed, cancelled, pending, passed or skipped), link, inherited, note}` (failed first), `counts`, `unavailable`, `cached`. `inherited` is true when the same check also failed on the base branch. The extension labels GitHub's own rows on the Checks tab with it and draws no list of its own. Reads `gh` only, kept 60 seconds. Open to `github` and `extension` callers |
| `pr_comments` | `owner`, `repo`, `pr` | `viewer`, `author`, `own` (the pull request is yours), `state`, `threads[]` (see [Conversations](#conversations)), `comments[]` (every review and issue comment: `id`, `node_id`, `author`, `mine`, `pending`, `created_at` (GitHub's time, or `""`; an older helper leaves it out), `body`, `ai` (your own comment with our hidden mark), `thread`, `resolved`, `path`, `line`, `old`, `outdated` (a thread on an older version of the code)), and `commands`. The worker adds `data` (status and note by `node_id`) from its storage. Reads `gh` only |
| `pr_files` | `owner`, `repo`, `pr` | `head` and `files[]` of `{path, state, additions, deletions}` (an older helper leaves out the last two): every changed file, in GitHub's order, with your own **Viewed** mark (`viewed`, `unviewed`, or `changed` for a file that changed after you marked it). Or only `unavailable` (a reason), when GitHub could not be read or the list is not whole: a short list is never sent. Reads `gh` only and keeps nothing. Open to `github` and `extension` callers. A helper from before this request answers `bad-op`, which reaches the page as `protocol` |
| `delete_ai` | `owner`, `repo`, `pr`, and optional `ids` | Without `ids`: the `ids` a delete would take and how many stay (`kept`), from a fresh read. With `ids`: reads again, then deletes only those that are still the viewer's own pending comments, carry the hidden mark and hold words a saved review of this pull request added for that finding. Each is read once more just before it goes. `deleted`, `failed`, `kept`. It never submits a review |
| `comment_update` | `owner`, `repo`, `pr`, `node_id`, `text`, `seen` | Edits one of the viewer's own pending comments of this pull request in place, only while GitHub still holds `seen`, keeps the hidden mark, reads it back and sets the status `ready`. `updated: true` with `body` (and `message` when the review was submitted at that moment), or `updated: false` with `reason` (`changed`, `submitted`, `gone`, `elsewhere`, `not-yours` or `newer`) and `message`. A second identical request writes nothing |
| `ai_start` | `kind`, `comment`, `prompt` (the instructions, yours or the default, followed by the fixed answer format and data blocks), and optional `about`, `again` and `code` | `started: true` with the job, or `started: false` with `reason` (`no-command`, `moved` or `busy`) and `message`. Runs the `answer` command of `commands.json` in the background. Sent by Improve with AI and Ask AI |
| `ai_result` | `job`, or `kind` and `comment`, or nothing | `job`, `job_state` (`gone` when there is none), `about`, `supplied`, `cut`, `code_from`, and `answer` when done or `code` and `detail` when failed. With nothing: `answer_command`, the state of the command, and `answer_open_tools`, true when the `answer` command runs `claude` without `--tools ""`. Sent by Improve with AI and Ask AI |
| `ai_cancel` | `job` | `cancelled`: whether a waiting or running job was stopped. Sent by Improve with AI and Ask AI |
| `reply_send` | `owner`, `repo`, `pr`, `comment_id`, `last_id`, `text`, `request_id`, optional `last_body` | Posts one reply on the first comment of the thread, the one public write, only from a button press. `sent: true` with `reply_id`, `node_id`, `url`, `thread`, `where` (`thread`, `pending`, `elsewhere`, `unchecked`), `reused`, `message`, or `sent: false` with `reason` (`used-id`, `unknown`, `not-found`, `changed`, `pending-review`, `github`, `rejected`) and `message`. Never sends again by itself |
| `reply_facts` | `owner`, `repo`, `pr`, `comment_ids` (10 at most) | `head`, `viewer`, `repo`, `pr`, `facts` by comment id: the commits since the comment, which change its line or file, and the code near it, and `thread_nodes`. Reads GitHub only |
| `since_check` | `owner`, `repo`, `pr`, `comment_ids` (100 at most) | `head`, `review` (`sha`, `submitted_at`, or `null`), `force_pushed`, `new_commits`, `comments` by id: `changed`, `history_changed`, `made_at`, `newer_commits`, `newer_reply`, and `since_command` (the `review` command takes `{since}`). `comment_ids` may be empty. No AI |

### Conversations

`threads[]` of `pr_comments` has one row for each conversation on a line or a file. `comments[].thread` is its `id`; general comments have no row. Pending comments count for nobody here, as only their author sees them.

| Field | What it holds |
|---|---|
| `id`, `resolved`, `outdated` | As GitHub has them |
| `pending` | Nothing in it is submitted yet |
| `started_mine` | You wrote its first comment |
| `authors` | Each person with a submitted comment, in the order they first spoke. `""` is a deleted account |
| `last_id`, `last_mine` | The number of the last submitted comment (the `id` in `comments[]`), and whether it is yours. `null` and `false` when `pending` |
| `last_other_id` | The number of the last submitted comment by somebody else, or `null`. Higher than the `seen_id` of an Addressed mark means a new reply |

"Yours" is GitHub's `viewerDidAuthor`. An older helper sends no `threads` or `own`, and neither does a reply with `unavailable`: show no count then.

## The settings file

`~/.config/ai-pr-review/settings.json` holds what Preferences holds. `caller` must be `extension` for these three requests, and none takes a path or a program. An older helper answers `bad-op`; Preferences then asks for an update, and nothing else changes. The contract version stays the same.

| `op` | Request | Reply |
|---|---|---|
| `settings_read` | none | `path`, `shown` (the path written from `~`), `exists`, `rev` (changes with the bytes of the file, `""` when there is none), `data` (the file's JSON object, every key kept), `problem` (`""`, or why the file cannot be used) |
| `settings_write` | `values` (each known key of the right type), `rev` | As `settings_read`, with `written`, and `skipped[]` when a key was not known. Keys not in `values` are kept. Nothing is written when the file has a `problem` or its `rev` differs |
| `settings_open` | none | none. Opens the file in the default editor, first making an empty one if there is none |

The extension checks each value (`lib/settings-file.ts`). The service worker (when a setting changes, before an AI review, and at most every five minutes while pull requests are read) and Preferences bring the two sides together: what changed on one side since they last agreed is copied to the other, the file winning when both changed, folders one repository at a time, prompts one at a time. A new prompt or `link` from the file is not used until you accept it in Preferences. `prompts` holds only the prompts you changed, by id (`lib/prompts.ts`), and they are merged one at a time. A waiting one is named `prompts.<id>`. A file with any bad value changes nothing and is not written.

- Every message the service worker sends carries `caller`: `github` for a message that came from a content script on a GitHub tab, `extension` for one from a page of the extension (the side panel). Each module of `helper/ops/` holds a `CALLERS` table naming who may use each of its requests, and the helper answers `not-allowed` to anyone else. 
- `get_part` pages like `get_review`: the first page's `data` has `conventions`, `files` and the first rows of `checks`, and later pages have only the next rows. `rows_key` is `checks`, or `conventions` for that part. A helper that does not know `conventions` answers `bad-message`, and the page then shows the count alone. The page joins the pages by adding each later page's `rows_key` list to the first page's.
### The two parts of `get_part`

- `tab` sends, on the first page:
  - `conventions`: `{state, note, count}`, or `null`.
  - `files`: `{total, not_read_count, not_read[]}`, each of `not_read` as `{path, why}`.
  - `ticket`: `{points[]}`, each `{text, state, note}`, or `null` when no ticket was read.
  - `created_at`.
  - `checks[]`: `{name, state, note, found_count, ids, findings[]}`. `ids` holds the finding ids of the check, and `findings` holds `{id, title, path, line}`. Findings that no check lists are in a last row named `Other comments`.
- `conventions` sends `conventions[]` of `{title, state, section, text, findings}`, where `findings` holds `{id, title}`.

- `review.load` returns `pending_unavailable`: the reason GitHub's comment ids could not be read (an empty string when they were). `fresh` skips the 20-second keep: the pages send it on load, tab focus, submit, delete and before copying.
- The extension never adds, restores or removes a comment. `add_comments` and `delete_stale_comments` are gone, and an old tab that sends one gets `bad-op`.
- A review is one file in the reviews folder (`helper/ops/store.py`). `review_id` is its name without `.json`, which need not be the review's `id`.
- `pending_comments` reads the signed-in user's own pending review with gh, sorts the comments by the review their marker names (this review in `comments[]`, another in `others[]`), and is asked only for the pull request open on the page, never from `list_reviews`. The service worker keeps an answer 20 seconds and so does the helper. It returns `ok` with an empty list when gh is missing or signed out.
- Chrome refuses a reply over 1 MB. `get_review` and `get_part` stop a page at 600 000 bytes (`REVIEW_EXT_PAGE_BYTES` changes it for tests). `next` is the offset of the next page, `null` on the last.
- The helper reads a request of at most 1 MB: a header that claims more gets one `bad-message` reply and the helper stops. A body that is not JSON, or is nested too deep, gets `bad-message` and the helper carries on. The service worker answers `review-unreadable` for a review whose pages repeat, never end (200 pages) or lack `findings`, never a part of the review as if it were whole.
- The helper never returns the diff, and reads saved reviews without changing them. It writes its own records on this computer. Three requests change GitHub: `comment_update` changes your own pending comment, which nobody else sees yet, `delete_ai` removes your own pending AI comments whose words are unchanged, and `reply_send` posts one reply that others see at once, only from a real press of Reply (the page checks `event.isTrusted`).
- Reviews are read from `~/.local/share/ai-pr-review/reviews`, in the format of `format/review.schema.json`. Run records are under `~/.local/state/ai-pr-review`.
- Each new request is a new module of `helper/ops/`, collected in `helper/host.py`. New `state` values need a contract version bump only if an old extension would misread them.

## What the page shows (stamps on `<html>`)

| Attribute | Holds |
|---|---|
| `data-prr-version` | The extension's version, from `manifest.json` |
| `data-prr-contract` | The contract version |
| `data-prr-anchors` | The version of the selectors in `content/anchors/` |
| `data-prr-state` | `idle`, `loading`, `decorated N of M` (N blocks on M comment containers), `no-comments` (nothing to draw under any comment), `menu-miss` (the items could not be added to a three-dot menu, the cause in `data-prr-detail`), `actions-miss` (the Actions menu could not be placed, the cause in `data-prr-detail`), `off` (a self-check failed, the failed surfaces in `data-prr-detail`; or the switch in the toolbar popup is off, with `switched off from the toolbar icon` in `data-prr-detail`), `message` (the pass threw, the error in `data-prr-detail`), `preview-layout` (GitHub's preview layout, where the Conversation tab is named Overview: nothing is drawn), `unknown-layout` (nothing on the pull request page was recognised: nothing is drawn) or `pass-failed` (a pass of the loop threw, its name and the error in `data-prr-detail`; the other passes still ran) |
| `data-prr-layout` | The layout check, read before any pass draws: `react` (the new Files changed), `classic`, `preview`, `loading` (nothing recognised yet) or `unknown`. Absent off a pull request |
| `data-prr-detail` | With `decorated` and `no-comments`: the page flavour and how many comment containers were found, such as `react page, 13 comment containers` or `classic page, 1 comment container` |
| `data-prr-selfcheck` | JSON: `ok` (no surface failed), `kind` (`classic`, `react`, `unknown`), `layout` (as `data-prr-layout`), `checked` (the surfaces that found something to check and passed), `verified` (true only when `checked` names a surface and none failed: a page with nothing to check passes with `verified` false), `containers` (the comment containers the page showed) and `surfaces[]`, one `{surface, ok, status, reason, ...}` for each surface, where `status` is `ok`, `none-here` or `failed` and `reason` says why in plain words. The rows pass gives `rows` with `pending` (the reviewer's pending comments on the page), `checked` (the same count) and `anchored` (those with a place for a panel), `menus`, and `pending` with `labels` (the Pending labels GitHub draws in the diff), `checked` (the same count) and `pending` (the comments found to be pending). On a page where the rows pass stops before these checks (not a diff, no review comment, still loading), each of the three is listed as `none-here` with the page's state as its `reason`. `pending` fails when the page has labels and no pending comment was found: the selectors no longer fit the page. Only these three switch the rows off. Every other pass gives one surface read from the state it stamps: `addressed rows`, `checks tab`, `check notes`, `reviewers row`, `submit help` and `file chips`. A missing anchor (`no-anchor`), an error and a pass that threw read `failed`. Absent while the switch is off and off a pull request |
| `data-prr-decorated` | JSON: `comments` (the comment containers on the page) and `blocks` (those with something drawn under them) |
