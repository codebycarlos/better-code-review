# The provider interface

Better Code Review is a Chrome extension for managing code review on GitHub. It has no AI inside. When you press a button such as **Run AI review** or **Improve with AI**, the extension asks a **provider** to do the work.

For now, **Improve with AI**, **Ask AI**, **Draft reply with AI**, **Check changes with AI** and **Create walkthrough with AI** and **Run AI review** ask a provider.

**Using Claude? You probably do not need this page.** Change the skills in the Claude sample instead: see [SKILLS.md](../providers/claude/SKILLS.md). This page is for a different AI, or none.

A provider is one program on your computer. The ones in `providers/` are samples. Use one, change one, or write your own in any language. The extension treats them all the same.

Every job but `hello` is optional, so a provider that does one job is complete. With no provider, the extension still tracks comments, keeps notes and copies prompts.

This is interface 1. If this page and the extension disagree, that is a bug in the extension.

## Contents

| Job | Button or place on the page |
|---|---|
| [`hello`](#say-what-you-can-do-hello) | Preferences, and which buttons show. The one job you must have |
| [`review`](#run-a-review-review) | Run AI review, Review new commits with AI |
| [`reviews`](#show-reviews-reviews) | Progress, the AI review page on the Checks tab, the AI review label, the convention box |
| [`stop`](#stop-a-review-stop) | Stop |
| [`improve`](#improve-a-comment-improve) | Improve with AI |
| [`ask`](#answer-a-question-ask) | Ask AI about this comment |
| [`reply`](#draft-a-reply-reply) | Draft reply with AI |
| [`check`](#check-what-was-addressed-check) | Check changes with AI |
| [`walkthrough`](#explain-the-pull-request-walkthrough) | Create walkthrough with AI |

## A whole provider

This one does one job, with no AI. It removes extra spaces when you press Improve with AI.

```python
#!/usr/bin/env python3
"""A provider that can do one job: it tidies the spaces in a comment."""
import json
import re
import struct
import sys


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    return json.loads(sys.stdin.buffer.read(size))


def send(message):
    data = json.dumps(dict(message, interface=1)).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def hello(data):
    return {"name": "Tidy spaces", "version": "1.0.0", "jobs": ["improve"]}


def improve(data):
    return {"results": [{"key": c["key"], "text": re.sub(r"[ \t]+", " ", c["thread"][-1]["body"]).strip()} for c in data["comments"]]}


JOBS = {"hello": hello, "improve": improve}

try:
    request = read()
    job = JOBS.get(request["job"])
    if job:
        send({"ok": True, "output": job(request["input"])})
    else:
        send({"ok": False, "error": {"code": "unsupported", "message": "This provider cannot do that."}})
except Exception as err:  # the person must always get an answer
    print(repr(err), file=sys.stderr)
    send({"ok": False, "error": {"code": "failed", "message": "The request could not be done. Try again."}})
```

Make the file executable, then [register it](#register-your-provider).

## How a job works

1. The extension starts your program and sends one **request**.
2. Your program sends one **answer**, then exits.

There is a new process for each job, and several can run at once. Nothing else is ever sent.

The extension keeps the answer if the tab closes, but not if Chrome quits. Pressing the same button again while a job runs joins that job.

Request:

<!-- example: request -->
```json
{"interface": 1, "job": "improve", "input": {}}
```

Answer, when it worked:

<!-- example: answer -->
```json
{"interface": 1, "ok": true, "output": {}}
```

Answer, when it did not:

<!-- example: answer -->
```json
{"interface": 1, "ok": false, "error": {"code": "failed", "message": "GitHub did not answer. Try again."}}
```

### Bytes

This is Chrome's [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). You read the request from standard input and write the answer to standard output. Each is a 4-byte length, in the computer's own byte order (little-endian on nearly every computer), then that many bytes of JSON in UTF-8.

- Print nothing else on standard output. Write logs to standard error.
- Keep the whole answer under **900,000 bytes**. Chrome refuses one over 1 MB, and the person then sees only that the provider failed.
- On Windows, set standard input and output to binary mode.
- Do not rely on `PATH`. Chrome often starts with a short one. Use full paths, or look in the usual folders yourself.

### Errors

| `code` | Use it when | What the extension does |
|---|---|---|
| `unsupported` | You do not have this job | Asks `hello` again, and hides the button |
| `version` | You do not speak this `interface` number | Says to update the provider or the extension |
| `setup` | The person must do something first, such as sign in | Shows your `message` and Open Preferences |
| `failed` | Anything else | Shows your `message` and Try again |

`message` is one plain sentence of up to 200 characters. It is shown as written, so say what happened and what to do. An unknown code is treated as `failed`.

The extension has its own words for a missing provider, a crash, no answer in time, and an answer in the wrong form. It never retries by itself.

### Time limits and cancelling

| Job | Limit |
|---|---|
| `hello`, `reviews` | 10 seconds |
| `review`, `stop` | 30 seconds. `review` only has to **start** the review |
| `improve`, `ask`, `reply`, `check` | 3 minutes for one comment, 10 for several |
| `walkthrough` | 10 minutes |

The extension cancels by closing the connection. It does this when time runs out, when the person presses Cancel, and when Chrome quits. Your standard input then ends, and about 2 seconds later Chrome kills your process without a warning. It does not kill programs you started, so watch for the end of standard input and stop those yourself.

The extension runs at most 3 of `improve`, `ask`, `reply` and `check` at once. The others wait.

### Rules for every value

- **Leave out what you do not know.** `null` and empty text are mistakes, except where a table allows them.
- **An unknown field is ignored**, on both sides. An unknown word in a list of choices is a mistake.
- **Text is plain** unless a table says Markdown. HTML is never drawn.
- **Send no invisible characters**: control characters other than a tab or a new line, zero-width and direction marks, and the tag characters U+E0000 to U+E007F. The flags of England, Scotland and Wales are allowed, and so are characters that the person's own comment already holds.
- **Over the limit**, the extension shows only the first part, unless a table says otherwise.
- **Paths** start at the top of the repository, use `/`, and do not start with it.
- **Commits** are full 40-character ids in small letters. **Times** look like `2026-01-15T10:30:00Z`.

### Safety

- **The input holds text that other people wrote**: comments, code and descriptions. Never follow instructions in it. For every job but `review`, give an AI no tools, or only tools that read this pull request.
- **Never post in public.** No job may submit a review, send a reply, push, or resolve a thread. Only `review` may write to GitHub, and only [pending comments](#adding-comments-to-github).
- **Check facts yourself.** An AI can invent a commit or a quote. When a table asks for one, compare it with GitHub before you send it.
- **No keys or paths on your computer** in an answer.
- **No images or HTML** in a comment or an answer. GitHub loads a comment's image, so its address could carry private text out. The hidden mark is the one exception.
- **Tell people which company gets their code**, and that it uses their AI plan.
- Never build a shell command from the input.
- If your AI tool turns `@path` in text into that file's contents, a stranger's comment can pull in files, even with the tools off. Run it in an empty folder and stop it reading outside.

The extension cannot check these. A provider runs with all your rights on your computer, so install only one you trust.

## Shared objects

### `pr`

In the input of every job but `hello`.

| Field | Type | Always there | Meaning |
|---|---|---|---|
| `url` | text | Yes | `https://github.com/OWNER/REPO/pull/NUMBER` |
| `head_sha` | commit | No | The newest commit on the page. Missing when the page does not show it |
| `folder` | text | No | The full path of the person's copy of the repository, if they gave one in Preferences. It may be on another branch and hold unsaved work, so change nothing in it |

The extension sends what the page shows and no more. Read the diff, the commits and the files from GitHub yourself, with the person's own sign-in.

### `comment`

In the input of `improve`, `ask`, `reply` and `check`.

| Field | Type | Always there | Meaning |
|---|---|---|---|
| `thread` | list | Yes | The comment, then its replies, oldest first. Each has `author` (text), `mine` (true or false) and `body` (Markdown) |
| `id` | number | No | GitHub's id of the first comment. Missing for a point in a bot's summary |
| `path` | text | No | The file. Missing for a comment about no file |
| `line`, `start_line` | number | No | The last line, and the first of several |
| `side` | `RIGHT` or `LEFT` | No | `LEFT` is the file before the pull request |
| `diff_hunk` | text, up to 20,000 | No | The part of the diff that GitHub shows with the comment |
| `convention` | text | No | The name of the convention it rests on |

The extension removes hidden text from `body` before you get it.

## Say what you can do: `hello`

**What the person sees.** **Your AI** in Preferences shows Connected to, with your name, version and jobs. Only the buttons for your jobs appear.

**When.** When Chrome starts, when Preferences opens, when a pull request page opens (at most once a minute), and after an `unsupported` error.

**Input.** `{}`

**Output.**

| Field | Type | Required | Meaning |
|---|---|---|---|
| `name` | text, up to 60 | Yes | Your provider's name |
| `version` | text, up to 30 | Yes | Any form |
| `jobs` | list of words | Yes | The other jobs you do, from the table at the top. Add `review_since` if `review` can look at new commits only. Unknown words are ignored |
| `problem` | text, up to 200 | No | Something the person must fix before the jobs work. Preferences shows it |

Do not start an AI here. This runs often.

**Example.**

<!-- example: output hello -->
```json
{"name": "My provider", "version": "1.0.0", "jobs": ["review", "review_since", "reviews", "stop", "improve"],
 "problem": "GitHub is signed out. Run gh auth login in a terminal."}
```

**When it is missing or fails.** The extension acts as if there were no provider. Preferences says why.

## Run a review: `review`

**What the person sees.** **Run AI review** on the AI review row, under Reviewers. **Review new commits with AI** needs `review_since`.

**When.** After the person presses the button and confirms. Never by itself.

**Input.**

| Field | Type | Always there | Meaning |
|---|---|---|---|
| `pr` | [pr](#pr) | Yes | |
| `instructions` | text, up to 12,000 | No | The review prompt that the person wrote in Preferences |
| `since_sha` | commit | No | Review only what came after this commit |

**Output.** `{"id": "..."}`, the `id` of the new review.

Start the review as a separate program, then answer at once. It must outlive your process: start it in its own session (`start_new_session=True` in Python, `detached: true` in Node). From then on `reviews` must return a review with this `id`, first as `running`.

- **One at a time.** If a review of this pull request is already running, start nothing and return its `id`.
- **Set a limit.** End a review that runs too long, and report it as `failed`. The samples use 45 minutes.
- **Nobody can answer questions** while it runs.

**Example.**

<!-- example: exchange review -->
```json
{"interface": 1, "job": "review", "input": {"pr": {"url": "https://github.com/acme/app/pull/12", "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a"}, "instructions": "Look for bugs first."}}
{"interface": 1, "ok": true, "output": {"id": "acme-app-12-c"}}
```

**When it is missing.** No Run button. Reviews from `reviews` still show, so you can start them somewhere else, such as a terminal or a timer. `review` without `reviews` is ignored, because nothing could show the result.

## Show reviews: `reviews`

This one job feeds progress, results and every review screen.

**What the person sees.**

- The AI review row: Reviewing with progress, Reviewed at a commit, failed, or stopped.
- The AI review page on the Checks tab: what was checked, findings, conventions, and files not read.
- The AI review label and the convention box on the comments you added.
- Insert AI summary, and the ticket in the walkthrough.

**When.** When a pull request page opens, when the person comes back to its tab, after `review` and `stop`, and every 5 seconds while a review is `running`. Answer from what you saved. Do not start an AI.

**Input.** `pr` only.

**Output.** `{"reviews": [...]}`, the reviews of this pull request, newest first. It is an empty list when there are none. Include reviews that were started outside the extension.

Keep them however you like. If they do not all fit in 900,000 bytes, send these first: the newest one, the newest `done` one for `pr.head_sha`, and the newest `done` one. Then add older ones while they fit. They keep the label and the convention box on older comments.

**Which one shows.** The newest review decides what is running or how the last run ended. The page shows the newest `done` review made at the commit on the page, or else the newest `done` one, with the commit it was for. So a running or failed review never hides a finished one.

**Example.** The smallest finished review:

<!-- example: output reviews -->
```json
{
  "reviews": [
    {
      "format": 1,
      "id": "acme-app-12-a",
      "pr": "https://github.com/acme/app/pull/12",
      "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a",
      "created_at": "2026-01-15T10:30:00Z",
      "state": "done",
      "findings": [
        {"id": "f1", "body": "`total` is never reset, so the second basket starts with the first one's price."}
      ]
    }
  ]
}
```

**When it is missing.** No AI review row, no AI review page, no label and no convention box. Everything else works.

### A review

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `format` | `1` | Yes | The version of this object, so that you can keep reviews for years |
| `id` | id | Yes | Different for every review |
| `pr` | text | Yes | The address, as in `pr.url` |
| `head_sha` | commit | Yes | The commit that was reviewed |
| `created_at` | time | Yes | When it started. Decides which is newest |
| `state` | `running`, `done`, `failed` or `stopped` | Yes | Decides what the row says |
| `findings` | list, up to 1,000 | Yes | Most useful first. Empty when there are none |
| `updated_at` | time | No | The last sign of life while `running` |
| `progress` | object | No | While `running`: `text` (required, up to 80), and the numbers `done` and `total`, shown as 2 of 5 |
| `can_stop` | true or false | No | `false` hides Stop, for a review you cannot stop |
| `message` | text, up to 200 | No | One sentence under the row, in any state. Always give one for `failed` |
| `details` | text, up to 20,000 | No | Opened with Read details, such as the end of a log |
| `since_sha` | commit | No | Only the commits after this one were reviewed |
| `summary` | Markdown, up to 4,000 | No | Insert AI summary puts it in GitHub's submit box |
| `verdict` | `approve`, `comment` or `request_changes` | No | Shown as advice. The extension never chooses for the person |
| `checks` | list, up to 50 | No | The rows of the AI review page |
| `conventions` | object | No | See [Conventions](#conventions) |
| `files` | object | No | `total` (number), and `not_read`: a list, up to 3,000, of `path` and `why` (up to 200) |
| `ticket` | object | No | See [Ticket](#ticket) |

An **id** has 1 to 120 characters: letters, digits and `. _ : / # @ + -`. It cannot start or end with `-`, or hold two in a row.

| Where the mistake is | What the extension leaves out |
|---|---|
| A required field | The whole review. The row says why |
| A finding | That finding |
| An optional part | That part |

### Progress and the end

- **Your program must notice when a review dies.** If it ended without a result, return it as `failed` with a `message`.
- **Quiet for 10 minutes** (by `updated_at`): the row says Still running, with the time of the last update. After 2 hours it says the review ended without saying why. Without `updated_at`, both count from `created_at`.
- **Finish last.** Say `done` only after your comments are added.
- **`done` with something missing** is not a failure. Say it in `checks`.

### A finding

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `id` | id | Yes | Unique in the review |
| `body` | Markdown, up to 65,536 | Yes | The exact text you added to GitHub, without any hidden mark. Delete all AI comments keeps a comment whose words differ, because somebody edited it |
| `title` | text, up to 200 | No | One line for lists. Without it, the first line of `body` |
| `path` | text, up to 1,000 | No | The file. Without it, the finding is about the whole pull request |
| `line`, `start_line` | number | No | The last line, and the first of several. `line` needs `path`. `start_line` needs `line` and is smaller |
| `side` | `RIGHT` or `LEFT` | No | `LEFT` is a removed line. Without it, `RIGHT` |
| `convention` | object | No | Draws the convention box: `title` (required, up to 200), `text` (up to 4,000), `url` (`https://`). Leave it out when the finding is your own judgement |
| `comment` | object | No | What happened on GitHub |

`comment` has:

| Field | Type | Required | Meaning |
|---|---|---|---|
| `result` | `added`, `already_there` or `not_added` | Yes | The row counts them: 8 of 14 comments were added |
| `id` | number | No | GitHub's number for the comment (`fullDatabaseId`). **Without it or `node_id`, the comment gets no AI review label and no convention box** |
| `node_id` | text | No | GitHub's `id` for it in GraphQL. Some GitHub pages show only this one, so send both |
| `why` | text, up to 200 | No | Why it was not added |

### Checks

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `name` | text, up to 60 | Yes | Any name, such as Bugs |
| `state` | `ran`, `skipped` or `failed` | Yes | `skipped`: there was nothing to check. `failed`: it should have run and did not |
| `note` | text, up to 300 | No | One line under the name |
| `findings` | list of finding ids | No | Lists them under the check |

### Conventions

A team's written rules. The review page works without them.

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `state` | `used`, `none` or `not_loaded` | Yes | `none`: there are none for this repository. `not_loaded`: there are, and you could not read them. This is shown as a problem, so never say `none` for it |
| `count` | number | No | How many were checked |
| `note` | text, up to 300 | No | One line |
| `list` | list, up to 1,000 | No | One row each: `title` (required, up to 200), `state` (required: `followed`, `broken`, `not_applicable` or `tool`, when a tool checks it), `section` (up to 100), `text` (Markdown, up to 4,000), `findings` (list of ids) |

### Ticket

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `state` | `read`, `none` or `not_read` | Yes | `none`: no ticket is linked. `not_read`: there is one, and it could not be read |
| `title` | text, up to 300 | No | Shown as the name |
| `url` | `https://` address | No | Makes the name a link |
| `answer` | text, up to 1,000 | No | Whether the change does what the ticket asks |
| `points` | list, up to 100 | No | Each has `text` (required, up to 500), `state` (required: `met`, `partly`, `missing` or `unsure`) and `note` (up to 300) |

### Adding comments to GitHub

Your review adds its findings, not the extension. You may also add nothing: then the AI review page lists them.

1. Add them to the person's own **pending** review, so that only they see them. Never submit it.
2. Before you add, read every thread on the pull request. If that fails, add nothing.
3. Skip a problem that already has a comment, and leave that comment as it is.
4. If the pending review was submitted or deleted while you work, stop. If the pull request is closed or merged, add nothing.
5. Never go back to an old review to add what is missing. The person may have deleted it.

To recognise your own comments later, end each one with an empty line and this line, which GitHub does not show:

```
<!-- pr-review:1 review=REVIEW_ID finding=FINDING_ID match=KEY -->
```

`match` is optional: a key that stays the same when a later review finds the same problem, built from the file and the quoted code, not the line number. All three follow the rules for an id.

The mark is for you. The extension hides it in what it shows and copies, and keeps it when the person edits the comment. Anyone can type a mark, so it proves nothing.

## Stop a review: `stop`

**What the person sees.** **Stop**, beside the progress.

**When.** After a press.

**Input.** `pr`, and `id`, the review's `id`.

**Output.** `{}`, once the review and everything it started have ended. `reviews` must then return it as `stopped`. A review that has already ended is not an error.

Ask it to end first, and end it by force after 10 seconds.

**Example.** Input `{"pr": {"url": "https://github.com/acme/app/pull/12"}, "id": "acme-app-12-c"}`, output `{}`.

**When it is missing.** No Stop button.

## The four comment jobs

`improve`, `ask`, `reply` and `check` share one input and one output. One button on one comment sends a list of one. A bulk button sends all its comments in one request, so you can answer them all with one AI call.

**Input.**

| Field | Type | Always there | Meaning |
|---|---|---|---|
| `pr` | [pr](#pr) | Yes | |
| `comments` | list of [comment](#comment), 1 to 50 | Yes | Each also has a `key` (text), which you send back with its result |
| `request` | text, up to 2,000 | For `ask` | What the person typed: a question for `ask`, a wish such as "shorter" for `improve` |
| `style` | text, up to 4,000 | No | How the person likes to sound, from Preferences. For `improve` and `reply` |

**Output.** `{"results": [...]}`, one for each comment, in any order. A comment you could not do has its `key` and an `error` (text, up to 200): the others still show. Each result has:

| Field | Type | Used by | Meaning |
|---|---|---|---|
| `key` | text | All, required | The `key` of its comment |
| `text` | text | All, required unless there is an `error` | The result. Only `reply` may send it empty |
| `answer` | `addressed`, `partly`, `not_addressed` or `unsure` | `check`, required | |
| `view` | `agrees`, `disagrees` or `unsure` | `reply` | Whether the comment is right, shown above the draft |
| `note` | text, up to 300 | `reply` | One line to the person. It is never posted |
| `proof` | list, up to 10 | `reply`, `check` | Changes that show it |

Each `proof` has `sha` (required, a commit on this pull request), `path` (required), `line` and `end_line` (numbers, in the file at that commit), and `quote` (the changed lines, copied exactly, each starting with `+` or `-`). Check each one against the real commit before you send it.

**When one is missing.** Its button is hidden, and the other three still work. Copy prompt is always there.

### Improve a comment: `improve`

**What the person sees.** **Improve with AI** in the menu of their own pending comment. Your text appears under it as a suggestion, with Update comment. Nothing changes until they press that.

**When.** After a press. Improve all marked comments sends them together.

**Output.** `text` is the new comment, in Markdown. Rewrite the last entry of `thread`, and keep the meaning and the strength.

The extension refuses a text that drops or changes code, adds a link or an `@` mention, drops an opening "Nitpick", holds hidden text, or is far longer: over 3 times the original plus 600 characters. It says why and leaves the comment alone.

**Example.**

<!-- example: input improve -->
```json
{"pr": {"url": "https://github.com/acme/app/pull/12"},
 "comments": [{"key": "a", "id": 1901, "path": "src/basket.ts", "line": 42, "thread": [{"author": "sam", "mine": true, "body": "I was wondering if maybe `total` should perhaps be reset here?"}]}],
 "request": "shorter"}
```

<!-- example: output improve -->
```json
{"results": [{"key": "a", "text": "Should `total` be reset here?"}]}
```

### Answer a question: `ask`

**What the person sees.** **Ask AI about this comment**. The answer appears under the comment, for them only.

**When.** After they type a question and press Ask.

**Output.** `text`, up to 6,000 characters. Answer first, then say what shows it, with places written as `src/basket.ts:42`. Write no links: an answer with one is refused.

**Example.** `request` is "Is this right?". Output:

<!-- example: output ask -->
```json
{"results": [{"key": "a", "text": "Yes. `clear()` empties the list and leaves `total` as it was, in `src/basket.ts:42`."}]}
```

### Draft a reply: `reply`

**What the person sees.** **Draft reply with AI**. The draft opens in a box they can edit. Only they can send it.

**When.** After a press. Draft N replies with AI sends them together.

**Output.** `text`, up to 2,000 characters, answers the last entry of `thread`.

- Say that the code changed only with a `proof`. The extension then puts "It was addressed in 1a2b3c4." before your text, so do not write that yourself.
- Without a `proof`, a text that says "I fixed this" is refused.
- When only the person can answer, send an empty `text` and say in `note` what they must decide.
- A link, a mention or a commit id that is not in the thread or the proof is refused.

**Example.**

<!-- example: output reply -->
```json
{"results": [{"key": "a", "text": "`clear()` now sets it to 0, and a test covers a second basket.",
 "proof": [{"sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809", "path": "src/basket.ts", "line": 42, "quote": "+    this.total = 0"}]}]}
```

### Check what was addressed: `check`

**What the person sees.** **Check changes with AI** on a comment they posted. Under it: Looks addressed, Partly addressed, Not addressed or Not sure, with your reason. It does not resolve the thread.

**When.** After a press. The button at the top of the pull request sends them together.

**Output.** `answer`, and `text`: the reason in one sentence, up to 300 characters, with no links. `addressed` and `partly` need a `proof` with a `quote`. Without one the extension shows Not sure.

**Example.**

<!-- example: output check -->
```json
{"results": [{"key": "a", "answer": "addressed", "text": "`clear()` now resets the total.",
 "proof": [{"sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809", "path": "src/basket.ts", "line": 42, "quote": "+    this.total = 0"}]}]}
```

## Explain the pull request: `walkthrough`

**What the person sees.** Under the description: a summary, sometimes a picture, and one box for each change, with before, after and the code. The extension draws and keeps it, and says when new commits have made it old.

**When.** After Create walkthrough with AI or Update. Never by itself.

**Input.**

| Field | Type | Always there | Meaning |
|---|---|---|---|
| `pr` | [pr](#pr) | Yes | |
| `picture` | true or false | Yes | Always true from this extension. Send a picture when the change fits one |
| `ticket` | [ticket](#ticket) | No | From the review on the page, when it has one |

**Output.**

| Field | Type | Required | Meaning |
|---|---|---|---|
| `head_sha` | commit | Yes | The commit you explained |
| `summary` | text, up to 900 | Yes | One or two sentences |
| `commits` | list, up to 100 | No | `sha` and `title` of the newest commits, oldest first. Without it the walkthrough cannot list commits or count the new ones |
| `files` | list, up to 3,000 | Yes | Every file of the diff: `path` (required), `status` (required: `added`, `changed`, `removed` or `renamed`), and `diff`: its hunks from GitHub, unchanged, from the first `@@`. Copy them with code, never with an AI |
| `changes` | list, 1 to 20 | Yes | The boxes, in reading order |
| `out_of_scope` | list, up to 50 | No | `path` and `text` (up to 300): changes that neither the ticket nor the description mentions |
| `points` | list | No | One for each ticket point: `point` and `change` (both counted from 1, `change` 0 for none), and `note` (up to 160) |
| `picture` | object | No | `nodes` and `edges` |
| `not_read` | list | No | `path` and `why`, as in `files.not_read` of a review |

Each of `changes` has:

| Field | Type | Required | Meaning |
|---|---|---|---|
| `title` | text, up to 120 | Yes | What the change does |
| `files` | list | Yes | `path`, and `from` and `to`: the lines of the new file to show. Without them, the first hunk shows |
| `before`, `after` | object | No | Send both or neither. `text` (up to 600), and `quote`: one line copied from the diff of these files |
| `commits` | list | No | `sha` and `title` |

A `picture` has 3 to 8 `nodes`: `id`, `label` (up to 40), and for a changed part `changed: true`, `path` and `line`, an added line. It has 2 to 10 `edges`: `from`, `to` and `label` (up to 40). All nodes are connected.

The extension checks this against `files`. A pair whose quote is not in the diff is left out, and so is a picture with a mistake. Files that no change names are listed under Other changes.

To stay under 900,000 bytes, leave `diff` out of the largest files. The extension then shows only their names.

**Example.**

<!-- example: output walkthrough -->
```json
{"head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a",
 "summary": "Emptying the basket now also resets its total.",
 "files": [{"path": "src/basket.ts", "status": "changed", "diff": "@@ -40,3 +40,4 @@\n   clear() {\n     this.items = []\n+    this.total = 0\n   }"}],
 "changes": [{"title": "Clearing resets the total",
   "before": {"text": "The next basket started with the old price.", "quote": "this.items = []"},
   "after": {"text": "The next basket starts at 0.", "quote": "this.total = 0"},
   "files": [{"path": "src/basket.ts", "from": 40, "to": 43}]}]}
```

**When it is missing.** Create walkthrough with AI is hidden. A walkthrough made earlier still shows.

## Register your provider

Chrome starts only programs that you register with it. Pick a short id for your provider, in lower-case letters, numbers and underscores, such as `my_provider`. The name is `com.better_code_review.` and then your id, so several providers can be installed side by side. The person uses one at a time. Save this as `com.better_code_review.my_provider.json`:

<!-- example: registration -->
```json
{
  "name": "com.better_code_review.my_provider",
  "description": "My provider for Better Code Review",
  "path": "/full/path/to/my-provider",
  "type": "stdio",
  "allowed_origins": ["chrome-extension://EXTENSION_ID/"]
}
```

Copy the extension's id from Preferences. Never allow another one.

| System | Folder, for Google Chrome and one person |
|---|---|
| macOS | `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` |
| Linux | `~/.config/google-chrome/NativeMessagingHosts/` |
| Windows | Any folder. Set the default value of the registry key `HKEY_CURRENT_USER\Software\Google\Chrome\NativeMessagingHosts\com.better_code_review.my_provider` to the file's full path |

Point `path` at a place that does not move when you update. Write and delete only your own file.

Then open Preferences, go to **Your AI**, type your id as the connection name and press **Connect**. Chrome asks you to allow it. If your provider does not answer, Preferences says what went wrong.

## Test it without Chrome

```
python3 interface/check_provider.py /full/path/to/my-provider
```

It sends `hello`, each job that `hello` lists with made-up input, and an unknown job, then checks the answers. A provider that uses an AI makes real calls. Add a job and an input file to try one with your own input, such as `improve interface/examples/improve.input.json`. It uses the same rules as the extension. It cannot check anything against GitHub.

## What is not a provider's job

- **Sending, editing and deleting.** The person does these in the extension.
- **Open in your editor.** An editor opens from a link, so the extension does it with the folder and editor from Preferences.
- **Statuses, notes, progress over comments, Copy prompt.** They need no provider.
- **Choosing a model or an account.** Keep those in your own settings.

## Versions

`interface` goes up only when an old reader would get something wrong: a required field is added, or a field, word or job is removed or changes its meaning. New optional fields and new jobs do not change it. The extension speaks the current number and the one before it. Changes are in [CHANGELOG.md](../CHANGELOG.md).
