# Message contract, version 2

Content script (on github.com) asks the **service worker** (`sw.js`), and the service worker asks the **helper** (`helper/host.py`, started by Chrome through native messaging).

- Helper name: `com.ai_pr_review.helper`
- Launcher: `./install` copies the helper to `~/.local/share/ai-pr-review/helper/<version>/`, writes a launcher there, and writes the helper manifest `com.ai_pr_review.helper.json` pointing at that launcher
- Extension ID, derived from the `key` in `manifest.json`: `emgjgenhgagdpbfoekonofheaoefokoj`. The manifest's `allowed_origins` is `["chrome-extension://emgjgenhgagdpbfoekonofheaoefokoj/"]`

The version lives in `lib/protocol.js` (`version`), `helper/ops/__init__.py` (`PROTOCOL`) and the title above. `tests/helper/test-ext-manifest.py` keeps the three equal and checks that every `state` below is in `lib/protocol.js`.

- Every request and reply carries `"v": 2`. A change to a field is a new version.
- Both sides check it. The helper answers `protocol` when a request carries another version, and the service worker answers `protocol` when the helper replies with another.
- Either way the fix is `./install` in the extension folder, then Reload on chrome://extensions.
- The extension's own screens say it with one function, `PRR_CONTRACT.protocolWords(reply)` in `lib/protocol.js`: "The extension and its helper are different versions. Run ./install in the extension folder, then press Reload."

## What version 2 changed

- The helper chooses the review to show. The page's commit goes to `list_reviews` as `head`, and the reply names the review in `pick`. `review.load` passes that name on as `review_id`. Version 1 loaded the newest review, which could be a lighter copy restored from GitHub.
- A finding carries its rule, its evidence and the verifier's second look: `types`, `rule_id`, `section`, `convention_text`, `convention_why`, `evidence`, `basis`, `verifier_outcome`, `verifier_reason` and `group`. `reason` is now the finding's own reason and nothing else.
- The review header carries `base_sha`, `created_at`, `parts` and `restored`.
- The `walkthrough` part carries the changed files with their roles, what users will see differently, the surprises, the untested files, what was set aside and the findings with no file. The ticket criteria are read from `story.criteria`, where a review keeps them.
- `get_review` and `review.load` no longer send `decisions`. The `delete_kind` and `since` requests are gone too. No page read them.

## Replies

```json
{"v": 2, "ok": true}
{"v": 2, "ok": false, "state": "no-review", "detail": "owner/repo#12"}
```

A failed reply has a `state` from this table and a `detail` of 200 characters or fewer. The content script stamps both on `<html data-prr-state>` and `data-prr-detail`.

| `state` | Meaning |
|---|---|
| `host-missing` | Chrome has no helper manifest. Run `./install` |
| `host-error` | The helper did not start, exited, or hit a bug |
| `no-review` | No saved review for this pull request |
| `review-missing` | The review folder is gone, the id is not a plain folder name, or no review of the pull request holds the `review_key` |
| `review-unreadable` | The review file (or an older folder's `report.json`) is missing or not JSON |
| `bad-message` | The request is not JSON, or a field has the wrong type |
| `bad-op` | The helper does not know the request |
| `protocol` | The other side speaks another contract version |
| `not-allowed` | The request is not open to this `caller`, as the `caller` bullet under the helper requests explains. The service worker also sends it, without asking the helper, to a GitHub tab that asks while the switch in the toolbar popup is off |
| `finding-missing` | The review has no finding with that id |
| `no-place` | The finding has no file and line to put a comment on |
| `refused` | GitHub or `gh` refused the change (a closed or merged pull request, a line outside the diff, a missing permission) |
| `head-moved` | The pull request has new commits since the review. Nothing was added |
| `github` | `gh` could not reach GitHub or is signed out |
| `outside-checkout` | The path is not inside the review's checkout |
| `no-checkout` | The folder the review names is gone or was never named, and `~/Code` holds no local clone of its repository. `detail` names what is missing: `No local clone of owner/repo was found under ~/Code.` |
| `no-file` | The file is not in the checkout |
| `editor-missing` | The Editor setting names a program that is not installed, or none is set |

## Content script to service worker

Sent with `chrome.runtime.sendMessage`. The service worker ignores any sender that is not this extension.

| `type` | Request | Reply |
|---|---|---|
| `review.load` | `owner`, `repo`, `pr` (strings), `head` (the 40-character sha on the page, or `""`), optional `fresh: true` (skip the 20-second keep and read GitHub now; the page sends it on every load), optional `keys[]` (the review keys the page read from its pending comments' markers, at most 20) and `unmarked` (`true` when a pending comment on the page shows no marker) | `review_id` (the review file the helper chose), `review` (see [The review header](#the-review-header)), `verdict {decision, counts}`, `findings[]`, `left_out` (how many findings of the review file have a mistake and so are not in `findings`), `coverage[]` (from the review's first `get_review` page, absent for a review that holds none), `stale`, `pending_unavailable`, and `older[]` when an earlier review was loaded (see [Earlier reviews](#earlier-reviews)) |
| `review.part` | `review_id`, `part` (`tab` or `walkthrough`), `offset` (from 0). Sent by the Checks entry, the Walkthrough block, the review bar and the group chips on the file headers | The helper's reply to `get_part`, unchanged. The worker sets `caller` from the sender |
| `content.op` | `op` (one of `note`, `prompt_text`, `open_editor`), `fields`. Sent by an item of a pending comment's three-dot menu, after a click or a key press, and by the comment block under a comment | The helper's reply to that request, unchanged. Any other `op` gets `bad-op`. The worker sets `caller` from the sender |
| `row.op` | `op` (one of `start_review`, `cancel_review`, `review_status`, `github_info`, `get_review`, `pending_comments`, `pr_checks`, `pr_comments`, `comment_save`, `delete_ai`, `comment_update`, `ai_start`, `ai_result`, `ai_cancel`, `reply_send`, `reply_drafts`, `reply_draft_save`, `reply_facts`, `since_check`, `walkthrough_start`, `walkthrough_get`, `walkthrough_cancel`), `fields`. Sent by the AI review row under Reviewers, the Checks tab, the comment blocks and the Actions menu. For `walkthrough_start` the worker writes `instructions` itself and answers `refused` when the walkthrough is off. For `ai_start` the service worker writes the prompt itself from `fields` (kinds `improve`, `ask`, `reply`, `replies`, `addressed`), and answers `refused` when that AI action is switched off. The worker sets `code_folder` for `reply_facts`, `since_check` and `start_review`. | The helper's reply to that request, unchanged. Any other `op` gets `bad-op` |
| `panel.op` | `op`, `fields` (that request's fields). Sent by the side panel only, which asks for `all_reviews`, `archive` and `pr_state`. The service worker also passes on `hello`, `list_reviews`, `get_review`, `note`, `prompt_text`, `get_part`, `start_review`, `cancel_review`, `review_status`, `github_info`, `pr_checks`, which no page sends now | The helper's reply to that request, unchanged. A page of a GitHub tab gets `not-allowed`, and any other `op` gets `bad-op` |
| `open.options` | none. Opens the extension's preferences page | none |

`review.load` works in this order:

1. It sends `head` to `list_reviews` and loads the review the helper names in `pick`. The service worker has no rule of its own. An empty list is `no-review`, and a list with rows and no `pick` among them is `host-error`.
2. It sets `stale` when the picked review was made at another commit than `head`.
3. It pages through `get_review` until `next` is `null`.
4. It asks `pending_comments` once and adds `comment_id` and `comment_node_id` to each finding GitHub has a comment for.
5. It loads the earlier reviews that the pending comments' markers name, and returns them in `older[]`.

When `pending_comments` fails or has no gh, the findings carry no ids and the extension matches by marker, file, line and text instead.

### Earlier reviews

A pending comment keeps the marker of the review that added it. After a second review of the pull request, the page shows the newer review, and the comments the first one added are still pending. `review.load` loads the review each of those comments came from, so they keep their labels and their menu items.

- **Which reviews are loaded.** The ones a marker names. gh reads those keys into `others[]` of `pending_comments`, and the page sends the keys it read in `keys[]`. The key of the review shown is left out. At most 8 are loaded.
- **How one is read.** `get_review` with `review_key`, `owner`, `repo` and `pr`, paged like the review shown. Of two reviews with one key the fullest is read, then the newest. The service worker keeps each one 5 minutes, and keeps a key that no review holds for 20 seconds.
- **Without a marker.** gh could not be read and the page sent `unmarked: true`. The service worker then loads up to 3 more reviews, newest first: those made at the commit of the review shown, or saved no later than it. Their comments are found by file, line and text.
- **What comes back.** `older[]` holds one `{review_id, review, findings[]}` for each earlier review, with `review` and `findings` as `get_review` sends them. A finding carries `comment_id` and `comment_node_id` when `others[]` named its comment. `review.created_at` is filled from `list_reviews` for a review that holds no date of its own.

`keys[]`, `unmarked`, `older[]`, `review_key`, `others[]` and `comments.earlier`, `comments.not_found_again` (present only when `earlier` is non-zero) are optional fields, so the version stays 2. A helper that does not know them ignores them and the extension marks the comments of the review shown, as it did before.

### Which review is picked

A pull request can have more than one saved review of the same commit. The helper picks one (`pick_review` in `helper/ops/store.py`), and `review_status` uses the same rule, so the AI review row and the comments read the same review.

1. The candidates are the reviews made at `head`. With none, or with no `head`, they are the reviews made at the commit of the newest review, and `pick_matches_head` is `false`.
2. Among the candidates the fullest wins: the one with the most of the walkthrough, the story and the coverage filled in. The walkthrough counts when it has steps or files. The story counts when it says what the change does or what was asked, or lists changes or ticket criteria. The coverage counts when it lists the files read.
3. Two equally full reviews: the newest `created_at` wins.

So a review that holds its walkthrough wins over a newer copy restored from GitHub, which keeps the findings and loses the rest.

### The review header

`review` in the replies of `review.load` and `get_review`.

| Field | Holds |
|---|---|
| `id` | The review file's name without `.json`. Equal to `review_id` |
| `key` | The review's key, as the markers in the pending comments hold it (`review_key`, else the id) |
| `head_sha` | The commit the review was made at, 40 characters, or empty |
| `base_sha` | The commit the pull request branched from, 40 characters. Empty when the review does not record one |
| `title` | The pull request's title |
| `created_at` | When the review was saved, as `2026-12-20T01:50:42Z` |
| `summary` | The pending review's text, from `shared/pending.summary_of` |
| `parts` | Which of `walkthrough`, `story` and `coverage` the review holds with something in them, in that order. An empty list is a review with findings only |
| `restored` | `true` for a review rebuilt from the comments on GitHub (`origin` is `restored`): a lighter copy of the one first saved |

### A finding

| Field | Holds |
|---|---|
| `id`, `rank` | The report's finding id and rank |
| `path` | File path, empty for a finding about no file |
| `line`, `start_line` | The last line, and the first line of a range. Both `null` for a finding with no line |
| `side` | `RIGHT` (new file) or `LEFT` (old file) |
| `tier`, `severity` | As in `report.json`: tier `blocks`, `fix`, `nitpick` or `question`; severity `High`, `Medium`, `Low` or empty |
| `nitpick` | `true` when the finding's drafted comment is marked a nitpick, whatever its tier. |
| `headline`, `body`, `quote` | `headline` is the finding in one line, `body` the drafted comment, `quote` the code the finding quotes |
| `kind`, `ticket_status` | `kind` is `ticket` for a finding that rests on the ticket, else another word or empty. `ticket_status` is `missing`, `partly`, `extra` or empty. A ticket finding's reason panel starts `Ticket: ABC-12`, with the key read from the pull request's title, or `Ticket` when the title has none |
| `types` | The reviewer types that raised the finding, such as `conventions-check` or `general-check`. At most 8 |
| `rule_id`, `section`, `rule_title` | The written rule the finding rests on: its number (such as `5.14`), the section of the conventions it sits in, and its title. Each empty for a finding that rests on no rule |
| `convention`, `convention_text`, `convention_why` | The rule in plain words: its short name, its full text (at most 1,200 characters) and why the team has it. A `convention` of `General` means no written rule covers the finding: the reason panel then starts **Reviewer's judgement**, and the word General is never shown |
| `evidence` | The line of the change that breaks the rule, quoted |
| `reason` | The finding's own reason for being kept, shown in the **Show reason** panel. Empty when the review saved none: the rule's why is in `convention_why` and the verifier's in `verifier_reason` |
| `basis` | What the finding rests on, in the reviewer's word: `team_rule`, `ticket` or `reviewer_judgement`. It decides the first line of the reason panel. When it is empty the panel works it out from `kind`, the rule fields and `convention` |
| `verifier_outcome`, `verifier_reason` | The verifier's second look: its outcome in one word, and why. Read from `verifier_outcome` and `verifier_reason` on the finding, else from its `verifier` object. The reason panel says `confirmed` as **Confirmed by a second reviewer**, `downgraded` as **Lowered after a second look** and `not_checked` as **Not checked** |
| `group` | The id of the chapter the finding belongs to. It equals the `id` of a row in the walkthrough part's `chapters` |
| `comment_id`, `comment_node_id` | Optional. GitHub's database id and GraphQL node id of the pending comment for this finding. The page shows the database id as `#r<id>` and the node id as `data-marker-navigation-comment-id` |

Every text field is untrusted and limited in length. Render it with `textContent` only. A field missing from the review comes as an empty string, and `types` as an empty list.

### The walkthrough part

`get_part` with `part: "walkthrough"`. Its paged rows are `files`, and everything else is on the first page. A list missing from the review comes empty: the helper invents nothing.

| Field | Holds |
|---|---|
| `story` | What the change does, in a sentence or two |
| `head_sha`, `base_sha` | As in the review header |
| `reading[]` | The files to read, in order: `{kind, path, title, text, advice}`. `kind` is `file` for a row from the review's own `reading` list, where `advice` is `read`, `skim` or `skip`. It is `step` for a row made from an explainer step, where `advice` is empty and `path` is the first file the step quotes |
| `chapters[]` | The change in chapters: `{kind, id, title, text, why, advice, sha, files[]}`. `kind` is `topic` for the review's own chapters, where `id` is what a finding names in `group`, `why` says why the chapter sits where it does and `advice` is `read`, `skim` or `skip`. It is `commit` for a row made from a commit, where `sha` is its first 7 characters |
| `detailed` | `null`, or `{changes[], criteria[]}`. `changes` are the chapters' before and after rows. `criteria` are the ticket's criteria: `{text, status, reason, files[], finding}`, where `status` is `Met`, `Partly`, `Not found`, `Unconfirmed` or empty, `reason` says where it was found or what is missing, and `finding` is the id of the finding raised for it, if any |
| `changes[]` | What users will see differently: `{what, before, after}` |
| `surprises[]` | What the explainer did not expect: `{text, path, line}`. `path` is empty and `line` 0 for one that names no place |
| `untested[]` | The paths of the changed code files that no touched test names |
| `declined[]` | What the reviewers looked at and set aside: `{subject, reason, category}` |
| `unplaced[]` | The findings that name no file, listed apart: `{id, tier, severity, kind, ticket_status, headline}` |
| `files[]` | One row for each changed file, as the explainer described it: `{path, role, note, status, added, removed}`. `role` is one word for what the file is, such as `Logic` or `Tests` |

A marker matches a finding of the review it names: the review shown when it holds `review.key` (`review_key` in `report.json`, else the folder name), or the review in `older[]` with that key. A marker whose key no loaded review holds matches nothing.

### How a pending comment finds its finding

GitHub draws the comment and owns it. The extension marks only a comment that carries GitHub's **Pending** label and matches a finding. It adds three things, each in a place GitHub already has:

| What | Where |
|---|---|
| The `AI review` label, and a severity label: Blocking, Should fix, Nitpick or Question when the finding's `tier` is `blocks`, `fix`, `nitpick` or `question` (or `nitpick` is true), else High, Medium or Low when `severity` or `tier` holds that word, else none. Blocking is drawn in Primer's danger variant, High in its attention variant, the others in the neutral one | Straight after GitHub's Pending label, in the comment's header. Class `prr-label`, with `data-prr-label` (`origin` or `severity`) and `data-prr-finding` |
| The `Older review` label, only on a comment matched to a review in `older[]`. Its `title` names that review and the day it was saved, and both commits when the two reviews read different ones | After the severity label. Class `prr-label`, with `data-prr-label` `older` and `data-prr-finding` |
| The menu items | Inside the comment's own three-dot menu, while it is open. Class `prr-menu-item`, with `data-prr-item` (`prompt`, `note`, `editor`, `reason`, `seen` or `miss`), and one divider of class `prr-menu-divider` |
| A panel, a failure or a one-line status, only after a menu item asks for it | A host `div.prr-under` after the element in the column **Element the panel follows**, with `data-prr-comment`, `data-prr-surface` (`diff`, `panel` or `conversation`), `data-prr-open` and `data-prr-said`. Its content is in a closed shadow root. `data-prr-said` is `error` for a failure and `ok` for a status. A failure stays until its **Dismiss message** button or Escape removes it, or the next action works. A status goes after 4 seconds |
| The live region | One `div.prr-live` on `<body>`, visually hidden, with a `role="status"` polite region in a closed shadow root. Each message of a menu action is written there, so no comment holds a live region |

| Page | Comment | Three-dot menu | Element the panel follows |
|---|---|---|---|
| Classic Files changed, and a thread card on the Conversation tab | `[id^="discussion_r"]` or `#r<digits>` | `details > summary + details-menu[role="menu"]`. The menu holds an `include-fragment` until it is first opened, so the items are added when it opens and again when GitHub's own arrive | `.js-comment-body`, else `.comment-body` |
| New (React) Files changed | `#r<digits>` with `data-marker-navigation-comment-id`, class prefix `ReviewThreadContainer__`. The "Write a reply" box (`data-marker-navigation-thread-reply`) is not a comment | `button[data-testid="comment-header-hamburger"]` opens `ul[role="menu"][aria-labelledby=<the button's id>]`, drawn in `#__primerPortalRoot__` only while it is open | The comment's own child with class prefix `ReviewThreadWrapper__`, which holds the text box (`BodyHTMLContainer__`) and the reactions |
| GitHub's Comments side panel | `#paneldiscussion_r<digits>` inside `#docked-side-panel-content` | As on the React page | As on the React page |

On the new page the wrapper is a flex row, so a panel put beside the text box would be drawn as a column next to the text. After the wrapper it is the last child of the comment and a full line. The wrapper also stays while the comment is edited, when GitHub puts the editor in place of the text box.

On the Conversation tab the file and the line of a card are read from the card's own heading and its small diff, and the cards GitHub adds after **Load more** are matched on the next pass.

### The menu items

The items are `Copy fix prompt`, `Note for Claude` (`Edit note` once a note is saved), `Open in <editor>` and `Show reason` (`Hide reason` while the panel is open), then any item another module adds through `PRR.hooks.actions`, such as `Seen before 3`. A finding that rests on neither a rule nor a ticket keeps `Show reason` only when the review saved a reason, flagged code or a second look for it.

- On the React page and in the side panel they sit in a group of their own before GitHub's last group, which holds Edit and Delete. On the classic markup they are the first items, with a divider before GitHub's.
- Each item is a copy of one of GitHub's own items in the same menu, made again on every open. A menu React redraws while it is open gets them back, with focus on the same item.
- An item acts on a trusted click and on a trusted Enter or Space, once for each press. Then the menu closes and focus returns to the three-dot button, or moves into the panel the item opened. The arrow keys are left to GitHub.
- A menu the items cannot be added to (no item to copy, no group to follow) gets one disabled last line, `Claude actions unavailable here`, and the page's `data-prr-state` reads `menu-miss` with the cause in `data-prr-detail`.

**Pending** is the classic page's `is-pending` class, or a label in the comment whose whole text is the word Pending. On the new page the label is a `span` with `data-testid="pending-badge"` that holds a dot icon beside the word, so child elements that add no text are allowed.

The new page hides the marker (the drawn text has no HTML comments, and a comment has no edit box until **Edit** is chosen), so GitHub's ids come first. A comment matches in this order, and each step tries the review shown before the reviews in `older[]`:

1. `comment_id` equal to the `r<id>` of the comment, or `comment_node_id` equal to its `data-marker-navigation-comment-id`.
2. The hidden marker in the comment's edit box, where the page has one: `<!-- pr-review:1 review=<key> finding=<id> -->`. A marker with another version, an unsafe id, a key no loaded review holds or a finding its review lacks matches nothing, and step 3 is not tried.
3. The file, the line and the first 40 letters and digits of the text. On the new page the file is the `data-line-anchor` on the diff cell (`diff-` and the sha-256 of the path, then the side and the line, as in `diff-<sha>R37`) and the line is in `data-diff-line-key` (`b:37-l:32-r:37`, the `l` or the `r` number by `data-diff-side`).

Each finding of each review marks at most one comment on each surface. On the new page class names carry a hashed suffix, so only prefixes, `id`, `data-testid` and `role` are matched. A label is never inside text that React redraws, and the next pass puts it back when GitHub removes it.

The `AI review` label carries the title `Added by the AI review`. Only a comment matched to a finding gets it: the label marks the comments the AI review added, and a pending comment typed by hand has none.

## Service worker to helper

Sent with `chrome.runtime.sendNativeMessage` as `{"v": 2, "op": "...", ...}`. The helper also answers several requests on one connection.

| `op` | Request | Reply |
|---|---|---|
| `hello` | none | `protocol`, `extension_version` (from `extension/manifest.json`; `host_version` holds the same), `commands` (`ok`, `missing` or `broken`, for `~/.config/ai-pr-review/commands.json`), `tools {gh, python3: true or false}` |
| `list_reviews` | `owner`, `repo`, `pr`, optional `head` (the 40-character sha on the page) | `reviews[]` of `{id, owner, repo, pr, head_sha, created_at, findings, parts, restored}` (`findings` is a count, `parts` and `restored` as in the review header), `pick` (the id of the review to show, or `""` with no review) and `pick_matches_head`. See [Which review is picked](#which-review-is-picked) |
| `get_review` | `review_id`, or `review_key` (the key a marker holds, at most 200 characters) with `owner`, `repo` and `pr` when no id is given, and `offset` (from 0) | `review` (see [The review header](#the-review-header)), `verdict`, `findings[]`, `next`, `total`, `left_out`, and on the first page `coverage[]` of `{path, read, reason_not_read}` (unread files first, at most 200 000 bytes) when the review holds coverage |
| `get_part` | `review_id`, `part` (`summary`, `checked`, `details`, `walkthrough` or `tab`), `offset` (from 0), `caller` as every request | `review {id, key, head_sha}`, `part`, `data`, `rows_key`, `next`, `total`. Open to `github` and `extension` callers |
| `pending_comments` | `owner`, `repo`, `pr`, `review_id`, optional `fresh` (skip the 20-second keep) | `total` (every comment in the pending review now, AI or yours; without it the row shows no number), optional `body`, `path` and `line` on each comment (what the copy buttons build their text from); `key`, `comments[]` of `{finding, comment_id, comment_node_id}`, `others[]` of `{finding, comment_id, comment_node_id, review}` when pending comments carry the marker of another review (`review` is that review's key, at most 400 rows), and `unavailable` (a reason) when gh could not be read |
| `note` | `review_id`, `finding_id`, optional `text` (at most 4000 characters; empty removes the note) | `finding_id`, `note` |
| `prompt_text` | `review_id`, `finding_id` | `finding_id`, `text`: the prompt the **Copy fix prompt** button puts on the clipboard. Its first line is `Fix this review finding in <path>:<line>`. The comment, the team rule (left out for a `convention` of `General`), the flagged code, the suggested fix and the note follow, each only when the review has it, and the last line is `Do not change anything else.` No model is called |
| `open_editor` | `review_id`, `path` (relative to the checkout, or absolute inside it), optional `line`, `editor` (one command name, default `zed`), `code_folder` | `opened`: the path relative to the checkout |
| `all_reviews` | none | `reviews[]` (newest first, at most 1500) of `{id, owner, repo, pr, title, head_sha, created_at, verdict, findings, archived, parts, restored}` across every pull request, and `total`. `parts` and `restored` are as in the review header. Open to `extension` callers only |
| `archive` | `review_ids[]` (at most 200), `archived` (true or false) | `archived`, `done[]`, `failed[]` of `{id, state}`. The flag lives in the review's notes file. Open to `extension` callers only |
| `pr_state` | `review_ids[]` (at most 20) | `states {review id: {state: open, merged, closed or unknown, head_sha, comments, error}}`, from `gh`, kept 60 seconds. Open to `extension` callers only |
| `start_review` | `owner`, `repo`, `pr`, `prompt` (at most 12000 characters; the service worker adds it), optional `code_folder` and `since_review: true` (Review new commits: the helper uses the commit of your last submitted review as `{since}`, and none after a force push) | `{started: true}`, or `started: false` with a `reason` (`no-command`, `busy-pr`, `busy-total`, `no-clone`) and a `message`. Runs the `review` list of `commands.json` in the local clone, with the prompt on stdin and `AI_PR_REVIEW_PR`, `AI_PR_REVIEW_FILE` and sometimes `AI_PR_REVIEW_SINCE` set |
| `conventions` | none | `repos[]` of `{repo, created_at, state, count, note}` (at most 5, newest first, from the newest review of each repository that says anything) and `running`. Open to `extension` callers only |
| `cancel_review` | `owner`, `repo`, `pr` | `cancelled` |
| `review_status` | `owner`, `repo`, `pr`, optional `head` | `running` (`{stage, stage_key, done, of, started_at, elapsed_seconds, quiet_seconds}` or null), `last` (`{state (cancelled, failed, no_review or partial), headline, reason, not_added, checks, log_tail, started_at, finished_at, answer}` or null), `review` (`{id, head_sha, created_at, findings, matches_head, decision, rules}` or null), `comments` (`{state (partial or done), reason, added, skipped, failed, total}` or null), `commands` and `limits {running, max}` |
| `github_info` | `owner`, `repo`, `pr` | `login`, `state` (`OPEN`, `MERGED`, `CLOSED` or empty), `author`, `head`, `own`, `unavailable` |
| `pr_checks` | `owner`, `repo`, `pr` | `base`, `checks[]` of `{name, workflow, state (failed, cancelled, pending, passed or skipped), link, inherited, note}` (failed first), `counts`, `unavailable`, `cached`. `inherited` is true when the same check also failed on the base branch. The extension labels GitHub's own rows on the Checks tab with it and draws no list of its own. Reads `gh` only, kept 60 seconds. Open to `github` and `extension` callers |
| `pr_comments` | `owner`, `repo`, `pr` | `viewer`, `author`, `state`, `comments[]` (every review and issue comment: `id`, `node_id`, `author`, `mine`, `pending`, `body`, `ai` (carries our hidden mark), `thread`, `resolved`, `path`, `line`, `old`), `data` (status and note by `node_id`) and `commands`. Reads `gh` only |
| `comment_save` | `owner`, `repo`, `pr`, `node_id`, and `status` (`improve`, `ready`, `addressed` or empty), `note`, `suggestion` (the Improve job whose answer waits, or null) or `ai` (`{answer, why, sha}` or null: the last Check with AI if addressed) | The saved entry. Writes only the comment data file, `~/.local/share/ai-pr-review/comments/<owner>__<repo>__<pr>.json` |
| `delete_ai` | `owner`, `repo`, `pr`, and optional `ids` | Without `ids`: the `ids` a delete would take and how many stay (`kept`), from a fresh read. With `ids`: reads again, then deletes only those that are still the viewer's own pending comments, carry the hidden mark and are unedited. `deleted`, `failed`, `kept`. It never submits a review |
| `comment_update` | `owner`, `repo`, `pr`, `node_id`, `text`, `seen` | Edits one of the viewer's own pending comments in place, only while GitHub still holds `seen`, keeps the hidden mark, reads it back and sets the status `ready`. `updated: true` with `body` (and `message` when the review was submitted at that moment), or `updated: false` with `reason` (`changed`, `submitted`, `gone`, `not-yours` or `newer`) and `message`. A second identical request writes nothing |
| `ai_start` | `kind`, `comment`, `prompt`, and optional `about`, `again`, `code` and `code_folder` | `started: true` with the job, or `started: false` with `reason` (`no-command`, `moved` or `busy`) and `message`. Runs the `answer` command of `commands.json` in the background. Sent by Improve with AI and Ask AI |
| `ai_result` | `job`, or `kind` and `comment`, or nothing | `job`, `job_state` (`gone` when there is none), `about`, `supplied`, `cut`, `code_from`, and `answer` when done or `code` and `detail` when failed. With nothing: `answer_command`, the state of the command. Sent by Improve with AI and Ask AI |
| `ai_cancel` | `job` | `cancelled`: whether a waiting or running job was stopped. Sent by Improve with AI and Ask AI |
| `reply_send` | `owner`, `repo`, `pr`, `comment_id`, `last_id`, `text`, `request_id`, optional `last_body` | Posts one reply on the first comment of the thread, the one public write, only from a button press. `sent: true` with `reply_id`, `node_id`, `url`, `thread`, `where` (`thread`, `pending`, `elsewhere`, `unchecked`), `reused`, `message`, or `sent: false` with `reason` (`used-id`, `unknown`, `not-found`, `changed`, `pending-review`, `github`, `rejected`) and `message`. Never sends again by itself |
| `reply_drafts` | `owner`, `repo`, `pr` | `drafts`: `{node_id: {text, at}}` |
| `reply_draft_save` | `owner`, `repo`, `pr`, `node_id`, `text` (empty removes) | `node_id`, `saved` |
| `reply_facts` | `owner`, `repo`, `pr`, `comment_ids` (10 at most), optional `code_folder` | `head`, `viewer`, `repo`, `pr`, `facts` by comment id: the commits since the comment, which change its line or file, and the code near it |
| `since_check` | `owner`, `repo`, `pr`, `comment_ids` (100 at most), optional `code_folder` | `head`, `review` (`sha`, `submitted_at`, or `null`), `force_pushed`, `new_commits`, `comments` by id: `changed`, `history_changed`, `made_at`, `newer_commits`, `newer_reply`, and `since_command` (the `review` command takes `{since}`). `comment_ids` may be empty. No AI |
| `walkthrough_start` | `owner`, `repo`, `pr`, `instructions` (written by the worker), optional `again` | `started`, `head`, or `reason` and `message`. Starts one AI job for each part of the diff, 6 at most |
| `walkthrough_get` | `owner`, `repo`, `pr`, optional `head` | `answer_command`, `run` (the running job, or `null`), `walkthrough` (the raw answers and the diff they are checked against, or `null`), `stale`, `since` (commits since it was made) |
| `walkthrough_cancel` | `owner`, `repo`, `pr` | `cancelled` |

- Every message the service worker sends carries `caller`: `github` for a message that came from a content script on a GitHub tab, `extension` for one from a page of the extension (the side panel). Each module of `helper/ops/` holds a `CALLERS` table naming who may use each of its requests, and the helper answers `not-allowed` to anyone else. `note`, `prompt_text`, `open_editor`, `similar` are open to both, and only after a click.
- `get_part` pages like `get_review`: the first page's `data` has the part's head and its first rows, and later pages have only the next rows. `rows_key` names the list the rows belong in: `rules` for `checked`, `files` for `walkthrough`, and `null` for `summary` and `details`. The page joins the pages by adding each later page's `rows_key` list to the first page's.
- `review.load` returns `pending_unavailable`: the reason GitHub's comment ids could not be read (an empty string when they were). `fresh` skips the 20-second keep: the pages send it on load, tab focus, submit, delete and before copying.
- The extension never adds, restores or removes a comment. `add_comments` and `delete_stale_comments` are gone, and an old tab that sends one gets `bad-op`.
- `open_editor` reads the local clone of the review's repository (`helper/ops/local_clone.py`): a git checkout in `~/Code` or in `code_folder` whose `remote.origin.url` ends in `owner/repo` or `owner/repo.git`. The helper only reads, never leaves the home folder, and refuses a path outside the checkout (`outside-checkout`).
- A review is one file, `<owner>-<repo>-<pr>-<time>.json`, in the reviews folder (`helper/ops/store.py`). `review_id` is its name without `.json`. Notes live beside it in `<name>.notes.json`.
- `pending_comments` reads the signed-in user's own pending review with gh, sorts the comments by the review their marker names (this review in `comments[]`, another in `others[]`), and is asked only for the pull request open on the page, never from `list_reviews`. The service worker keeps an answer 20 seconds and so does the helper. It returns `ok` with an empty list when gh is missing or signed out.
- Chrome refuses a reply over 1 MB. `get_review` and `get_part` stop a page at 600 000 bytes (`REVIEW_EXT_PAGE_BYTES` changes it for tests). `next` is the offset of the next page, `null` on the last.
- The helper reads a request of at most 1 MB: a header that claims more gets one `bad-message` reply and the helper stops. A body that is not JSON, or is nested too deep, gets `bad-message` and the helper carries on. The service worker answers `review-unreadable` for a review whose pages repeat, never end (200 pages) or lack `findings`, never a part of the review as if it were whole.
- The helper never returns the diff, and reads only the review file, its notes file and, for a review made before schema 4, `report.json` and `start.json` in its folder. It writes notes and comment data on this computer. Two requests write on GitHub: `comment_update` changes your own pending comment, which only you see, and `reply_send` posts one reply that others see at once, only from a real press of Reply (the page checks `event.isTrusted`). `delete_ai` removes pending AI comments.
- Reviews are read from `~/.local/share/ai-pr-review/reviews`, in the format of `format/review.schema.json`. Notes, the archived flag and run records are under `~/.local/state/ai-pr-review`. A shared-format review has no walkthrough or story and is never `restored`.
- Each new request is a new module of `helper/ops/`, collected in `helper/host.py`. New `state` values need a contract version bump only if an old extension would misread them.

## What the page shows (stamps on `<html>`)

| Attribute | Holds |
|---|---|
| `data-prr-version` | The extension's version, from `manifest.json` |
| `data-prr-contract` | The contract version |
| `data-prr-anchors` | The version of the selectors in `content/anchors/` |
| `data-prr-state` | `idle`, `loading`, `decorated N of M` (N of M pending comments matched a finding), `no-comments` (no pending comment on the page, the helper is not asked; on a Conversation tab with no review comment the detail reads `conversation, no review comments`), `menu-miss` (the items could not be added to a three-dot menu, the cause in `data-prr-detail`), `no-match` (pending comments, none matched a finding), `off` (a self-check failed, the failed surfaces in `data-prr-detail`; or the switch in the toolbar popup is off, with `switched off from the toolbar icon` in `data-prr-detail`), `message` (a reason in `data-prr-detail`, nothing added), `preview-layout` (GitHub's preview layout, where the Conversation tab is named Overview: nothing is drawn), `unknown-layout` (nothing on the pull request page was recognised: nothing is drawn) or `pass-failed` (a pass of the loop threw, its name and the error in `data-prr-detail`; the other passes still ran) |
| `data-prr-layout` | The layout check, read before any pass draws: `react` (the new Files changed), `classic`, `preview`, `loading` (nothing recognised yet) or `unknown`. Absent off a pull request |
| `data-prr-detail` | With `decorated`, `no-comments` and `no-match`: the page flavour and how many comment containers were found, such as `react page, 13 comment containers` or `classic page, 1 comment container` |
| `data-prr-selfcheck` | JSON: `ok` (no surface failed), `kind` (`classic`, `react`, `unknown`), `layout` (as `data-prr-layout`), `checked` (the surfaces that found something to check and passed), `verified` (true only when `checked` names a surface and none failed: a page with nothing to check passes with `verified` false), `containers` (the comment containers the page showed) and `surfaces[]`, one `{surface, ok, status, reason, ...}` for each surface, where `status` is `ok`, `none-here` or `failed` and `reason` says why in plain words. The rows pass gives `rows` with `pending` (the reviewer's pending comments on the page), `checked` (the same count) and `anchored` (those with a place for a panel), `menus`, and `pending` with `labels` (the Pending labels GitHub draws in the diff), `checked` (the same count) and `pending` (the comments found to be pending). On a page where the rows pass stops before these checks (not a diff, no review comment, still loading), each of the three is listed as `none-here` with the page's state as its `reason`. `pending` fails when the page has labels and no pending comment was found: the selectors no longer fit the page. Only these three switch the rows off. Every other pass gives one surface read from the state it stamps: `addressed rows`, `checks tab`, `check notes`, `reviewers row`, `submit help`, `walkthrough` and `file chips`. A missing anchor (`no-anchor`), an error and a pass that threw read `failed`. Absent while the switch is off and off a pull request |
| `data-prr-decorated` | `0` when the page has no pending comment (the helper is not asked), else JSON: `comments`, `pending`, `anchored`, `matched`, `labelled` (matched comments that got their labels), `older` (matched comments that an earlier review added), `findings`, `kind` (`classic`, `react`, `react+classic`, `none`) and `by` (how many matched by `id`, `marker` and `text`) |
| `data-prr-review` | The id of the review in use |
| `data-prr-editor` | The editor name the menu uses in `Open in <editor>`, from the settings: `Zed`, or `editor` when the settings name none or could not be read |
| `data-prr-bar-state` | The review bar on Files changed: `shown`, `no-review`, `no-anchor` (no list of diffs to draw above), `preview` (GitHub's preview layout), `idle` (not Files changed), `off` or `message`, with the reason in `data-prr-bar-detail` |
| `data-prr-bar-viewed` | `done/total`, such as `6/20`, from GitHub's own Viewed buttons. Present only while the bar shows the count: every file header on the page has its button, and the page holds as many headers as GitHub counts files |
| `data-prr-group-chips` | How many file headers carry a group chip. A group chip is a label with `data-prr-chip="group"` |
