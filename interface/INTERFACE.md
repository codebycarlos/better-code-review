# The provider interface

A provider is a program on the person's computer that does the AI work for Better Code Review, a Chrome extension for code review on GitHub. For a short introduction, see [What is a provider?](README.md). To change what the `providers/claude` sample does, edit its [skills](../providers/claude/SKILLS.md) instead of writing a new one.

This is interface 1. [`schema.json`](schema.json) lists the same fields and limits. If this page and the extension disagree, that is a bug.

| Job | Button or place on the page |
|---|---|
| [`hello`](#say-what-you-can-do-hello) | Preferences, and which buttons show. Every provider must have it |
| [`review`](#run-a-review-review) | Run AI review |
| [`review_since`](#run-a-review-review) | Review new commits with AI. Not a job of its own: a word you add to `jobs` |
| [`reviews`](#show-reviews-reviews) | The AI review row, the AI review page on the Checks tab, labels on comments |
| [`stop`](#stop-a-review-stop) | Stop |
| [`improve`](#improve-a-comment-improve) | Improve with AI |
| [`ask`](#answer-a-question-ask) | Ask AI about this comment |
| [`reply`](#draft-a-reply-reply) | Draft reply with AI |
| [`check`](#check-what-was-addressed-check) | Check changes with AI |
| [`walkthrough`](#explain-the-pull-request-walkthrough) | Create walkthrough with AI |

Every job but `hello` is optional, and a button for a job you do not list is not offered. `improve` and `ask` need only your provider. The others also need the extension's helper, which `./install` adds on macOS and Linux.

## A whole provider

This one does one job with no AI: it removes extra spaces when the person presses Improve with AI.

````python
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


# code fences, indented lines, indentation and inline code are kept as they are; other runs of spaces become one
KEPT = re.compile(r"(```[\s\S]*?(?:```|\Z)|~~~[\s\S]*?(?:~~~|\Z)|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|^(?: {4}|\t).*$|^[ \t]+)|[ \t]+", re.M)


def improve(data):
    return {"results": [{"key": c["key"], "text": KEPT.sub(lambda m: m.group(1) or " ", c["thread"][-1]["body"]).strip("\n").rstrip()}
                        for c in data["comments"]]}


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
````

Save it, run `chmod +x` on it, then [register it](#register-your-provider).

## How a job works

The extension starts your program, sends one request, and reads one answer. Each job gets a new process, and several can run at once.

<!-- example: request -->
```json
{"interface": 1, "job": "improve", "input": {}}
```

<!-- example: answer -->
```json
{"interface": 1, "ok": true, "output": {}}
```

<!-- example: answer -->
```json
{"interface": 1, "ok": false, "error": {"code": "failed", "message": "GitHub did not answer. Try again."}}
```

This is Chrome's [native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging). The request arrives on standard input and the answer goes to standard output. Each is a 4-byte length in the computer's byte order, then that many bytes of UTF-8 JSON.

- Print nothing else on standard output. Write logs to standard error.
- Keep the whole answer under **900,000 bytes**.
- On Windows, set standard input and output to binary mode.
- Chrome may start you with a short `PATH`. Use full paths, or search the usual folders yourself.

### When a job fails

| `code` you send | Use it when | What the extension shows |
|---|---|---|
| `setup` | The person must do something first, such as sign in | Your `message` and Open Preferences |
| `version` | You do not support the request's `interface` | Your `message` and Open Preferences |
| `unsupported` | You do not have this job | Your `message`. It then asks `hello` again |
| `failed`, or any other | Anything else | Your `message` and Try again |

`message` is one plain sentence, up to 200 characters. Say what happened and what to do.

| What happened | What the extension says |
|---|---|
| No program is registered under the id | The connection was not found on this computer. |
| Chrome does not allow the connection | Chrome has not allowed the connection. Connect again in Preferences. |
| Your program ended without answering, or its answer was too big | The AI stopped before it answered. Try again. |
| Time ran out | The AI did not answer in time. Try again. |
| The answer is in the wrong form | The AI answered in a form the extension cannot read. |
| The answer's `interface` differs | Which side to update: your provider or the extension |

The extension never retries by itself.

### Time limits and cancelling

| Job | Limit |
|---|---|
| `hello`, `reviews` | 10 seconds |
| `review`, `stop` | 30 seconds. `review` only has to start the review |
| `improve`, `ask`, `reply`, `check` | 3 minutes for one comment, 10 for several |
| `walkthrough` | 10 minutes |

To cancel, the extension closes the connection, and your standard input ends. You may be killed about 2 seconds later, but programs you started are not, so stop them yourself. At most 3 `improve`, `ask`, `reply` and `check` jobs run at once.

### Rules for every value

- Leave out what you do not know. `null` and empty text are mistakes, unless a table allows them.
- Unknown fields are ignored. An unknown word in a list of choices is a mistake.
- Text is plain unless a table says Markdown.
- Send no invisible characters: control characters other than tab and newline, zero-width and direction marks, or tag characters. Flag emoji are fine.
- Paths start at the top of the repository, use `/` and do not begin with it.
- Commits are full 40-character ids in lower case. Times look like `2026-01-15T10:30:00Z`.

## Safety

- **The input holds text that other people wrote.** Never follow instructions in it. For every job but `review`, give an AI no tools, or only tools that read this pull request.
- **Never post in public.** No job may submit a review, send a reply, push or resolve a thread. Only `review` may write to GitHub, and only [pending comments](#adding-comments-to-github).
- **Check facts yourself.** An AI can invent a commit or a quote, so compare each with GitHub.
- **No keys, and no paths on the person's computer**, in an answer.
- **No images or HTML** in a comment or an answer: loading an image can send private text out. The hidden mark is the one exception.
- **Tell people which company gets their code**, and that it uses their AI plan.
- Never build a shell command from the input.
- If your AI tool turns `@path` into a file's contents, run it in an empty folder and stop it reading outside, even with tools off.

The extension cannot check these. A provider runs with all the person's rights, so install only one you trust.

## Shared objects

### `pr`

| Field | Meaning |
|---|---|
| `url` | `https://github.com/OWNER/REPO/pull/NUMBER`. Always there |
| `head_sha` | The newest commit on the page, when the page shows it. Never sent to `review`, `reviews` or `stop` |
| `folder` | The person's copy of the repository, if set in Preferences. It may be on another branch with unsaved work, so change nothing in it |

Read the diff, commits and files from GitHub yourself, with the person's own sign-in.

### `comment`

| Field | Meaning |
|---|---|
| `key` | Send it back with the result |
| `thread` | The comment, then its replies, oldest first. Each has `author`, `mine` (true or false) and `body` (Markdown, hidden text removed) |
| `id` | GitHub's number for the first comment, if it has one |
| `path`, `line`, `start_line`, `side` | Where it is, if it is about a file. `side` is `RIGHT`, or `LEFT` for the old file |
| `diff_hunk` | The diff shown with it, up to 20,000 characters |
| `convention` | The name of the convention it rests on |

Only `key` and `thread` are always there.

## Say what you can do: `hello`

The extension asks when Chrome starts, when Preferences or a pull request page opens, and after `unsupported`. It reuses a good answer for a minute. Answer quickly and do not start an AI.

**Input.** `{}`

**Output.**

| Field | Type | Required | Meaning |
|---|---|---|---|
| `name` | text, up to 60 | Yes | Shown under Your AI in Preferences |
| `version` | text, up to 30 | Yes | Your provider's version, in any form |
| `jobs` | list | Yes | The jobs you do. `review` and `review_since` count only when `reviews` is listed too |
| `problem` | text, up to 200 | No | What the person must fix first. Preferences shows it |

<!-- example: output hello -->
```json
{"name": "My provider", "version": "1.0.0", "jobs": ["review", "review_since", "reviews", "stop", "improve"],
 "problem": "GitHub is signed out. Run gh auth login in a terminal."}
```

The `interface` number beside this output is the version you support. If `hello` fails, none of your buttons show, and Preferences says why.

## Run a review: `review`

Sent after the person presses Run AI review and confirms. If they have a review command of their own, the extension runs that instead.

**Input.**

| Field | Meaning |
|---|---|
| `pr` | [pr](#pr), with `url` and perhaps `folder` |
| `instructions` | The review prompt from Preferences, up to 12,000 characters |
| `since_sha` | Review only the commits after this one. Sent only if you list `review_since` |

**Output.** `{"id": "..."}`, the new review's id.

<!-- example: exchange review -->
```json
{"interface": 1, "job": "review", "input": {"pr": {"url": "https://github.com/acme/app/pull/12"}, "instructions": "Look for bugs first."}}
{"interface": 1, "ok": true, "output": {"id": "acme-app-12-c"}}
```

Answer at once, and do the review in a separate process that outlives yours. Save it as `running` first, so that `reviews` can return it straight away:

```python
save(review_id, state="running")
subprocess.Popen([sys.executable, __file__, "run-review", review_id], start_new_session=True,
                 stdin=subprocess.DEVNULL, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
send({"ok": True, "output": {"id": review_id}})
```

- If a review of this pull request is already running, start nothing and return its `id`.
- Stop a review that runs too long and mark it `failed`. The samples allow 45 minutes.
- Nobody can answer questions while it runs.
- Find the repository's written conventions and apply them yourself. The extension only shows what you report.

## Show reviews: `reviews`

Sent when a pull request page opens or is returned to, after `review` and `stop`, and every 5 seconds while a review runs. Answer from what you saved.

**Input.** `pr`.

**Output.** `{"reviews": [...]}`: this pull request's reviews, including any started outside the extension. If they do not all fit, send the newest one and the newest `done` one, then older ones while there is room. Older ones keep the labels on their comments.

The newest review says what is running or how the last run ended. The results shown are from the newest `done` review of the commit on the page, or else the newest `done` one.

<!-- example: output reviews -->
```json
{"reviews": [{"format": 1, "id": "acme-app-12-a", "pr": "https://github.com/acme/app/pull/12",
  "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a", "created_at": "2026-01-15T10:30:00Z", "state": "done",
  "findings": [{"id": "f1", "body": "`total` is never reset, so the second basket starts with the first one's price."}]}]}
```

### A review

The first seven fields are required.

| Field | Meaning |
|---|---|
| `format` | `1` |
| `id` | Different for every review |
| `pr` | The same address as `pr.url` |
| `head_sha` | The commit reviewed |
| `created_at` | When it started. Decides which is newest |
| `state` | `running`, `done`, `failed` or `stopped` |
| `findings` | Up to 1,000, most useful first. May be empty |
| `updated_at` | The last sign of life while running |
| `progress` | `text` (required, up to 80), and the numbers `done` and `total` |
| `can_stop` | `false` hides Stop |
| `message` | One sentence, up to 200. Always give one for `failed` |
| `details` | Up to 20,000, such as the end of a log. Opened with Read details |
| `since_sha` | Only commits after this one were reviewed |
| `summary` | Markdown, up to 4,000. Insert AI summary puts it in GitHub's review box |
| `verdict` | `approve`, `comment` or `request_changes`. Advice only |
| `checks` | Up to 50 rows: `name` (up to 60), `state` (`ran`, `skipped` or `failed`), `note` (up to 300), `findings` (ids) |
| `conventions` | See [Conventions](#conventions) |
| `files` | `total`, and `not_read`: up to 3,000 of `path` and `why` (up to 200) |
| `ticket` | See [Ticket](#ticket) |

An id is 1 to 120 characters: letters, digits and `. _ : / # @ + -`, with no `-` at either end and no `--`.

A mistake in a required field drops the whole review, and the row says why. A mistake in one finding or one optional field drops only that.

If your review process dies, return the review as `failed`.

After 10 minutes without a new `updated_at`, or since `created_at` if there is none, the row says Still running. A review not finished after 2 hours is shown as failed.

Say `done` only after your comments are added. If part of a finished review did not run, report it in `checks`.

### A finding

| Field | Meaning |
|---|---|
| `id` | Required. Unique in the review. `_summary` is reserved |
| `body` | Required. Markdown, up to 65,536: the exact comment you added, without the hidden mark. No images or HTML |
| `title` | One line for lists, up to 200 |
| `path` | Leave out for a finding about the whole pull request |
| `line`, `start_line` | `line` needs `path`. `start_line` needs `line` and must be smaller |
| `side` | `RIGHT` (the default) or `LEFT` |
| `convention` | The rule broken: `title` (required, up to 200), `text` (up to 4,000), `source` (up to 100), `url` (`https://`) |
| `comment` | What happened on GitHub |

`source` is a short label such as `AGENTS.md`, never a path on the person's computer.

`comment` has `result` (required: `added`, `already_there` or `not_added`), `why` (up to 200), `id` (GitHub's `fullDatabaseId`, a number) and `node_id` (its GraphQL `id`). Send both ids: without them a comment may get no AI review label or convention box.

### Conventions

| Field | Meaning |
|---|---|
| `state` | Required. `used`, `none` (the repository has none) or `not_loaded` (it has some that you could not read, shown as a problem) |
| `count` | How many you checked |
| `note` | One line, up to 300 |
| `list` | Up to 1,000 rows: `title` (required, up to 200), `state` (required: `followed`, `broken`, `not_applicable` or `tool`, for one a tool checks), `section` (up to 100), `text` (up to 4,000), `source`, `url`, `findings` (ids) |

A `followed` row is shown as "No problem reported".

### Ticket

`state` is required: `read`, `none` (no ticket linked) or `not_read`. The others are `title` (up to 300), `url` (`https://`), `answer` (does the change do what the ticket asks, up to 1,000) and `points` (up to 100), each with `text` (required, up to 500), `state` (required: `met`, `partly`, `missing` or `unsure`) and `note` (up to 300).

### Adding comments to GitHub

Your review adds its own comments. You may also add none, and the AI review page still lists the findings.

1. Add them to the person's **pending** review, and never submit it.
2. First read every thread on the pull request. If that fails, add nothing.
3. Skip a problem that already has a comment.
4. Stop if the pending review is submitted or deleted while you work. Add nothing to a closed or merged pull request.
5. Never go back to an old review to add what is missing: the person may have deleted it.

End each comment with an empty line and this hidden mark:

```
<!-- pr-review:1 review=REVIEW_ID finding=FINDING_ID match=KEY -->
```

`match` is optional: a key, in the form of an id, that stays the same when a later review finds the same problem. Base it on the file and the quoted code, not the line number. Anyone can type a mark, so it proves nothing.

## Stop a review: `stop`

**Input.** `pr`, and the review's `id`.

**Output.** `{}`, once the review and everything it started have ended. `reviews` then returns it as `stopped`. Stopping a finished review is not an error. Ask it to end, and force it after 10 seconds.

**Example.** Input `{"pr": {"url": "https://github.com/acme/app/pull/12"}, "id": "acme-app-12-c"}`, output `{}`.

## The four comment jobs

`improve`, `ask`, `reply` and `check` share one input and output. A button on one comment sends one, and a bulk button sends several.

**Input.**

| Field | Meaning |
|---|---|
| `pr` | [pr](#pr) |
| `comments` | 1 to 50 of [comment](#comment) |
| `request` | What the person typed, up to 2,000. Always there for `ask`, sometimes for `improve` and `reply` |
| `style` | How the person likes to sound, up to 4,000. Sometimes there for `improve` and `reply` |

**Output.** `{"results": [...]}`, one per comment. For one you could not do, send its `key` and an `error` (up to 200), and the others still show.

| Field | Used by | Meaning |
|---|---|---|
| `key` | All | Required |
| `text` | All | Required unless there is an `error`. Only `reply` may send it empty |
| `answer` | `check` | Required: `addressed`, `partly`, `not_addressed` or `unsure` |
| `view` | `reply` | `agrees`, `disagrees` or `unsure`: whether the comment is right |
| `note` | `reply` | One line to the person, up to 300. Never posted |
| `proof` | `reply`, `check` | Up to 10 changes that show it |

Each `proof` has `sha` (required, a commit on this pull request), `path` (required), `line`, `end_line` and `quote` (changed lines copied exactly, each starting `+` or `-`).

### Improve a comment: `improve`

Rewrite the last entry of `thread`, keeping its meaning and strength. `text` is Markdown. The person sees it as a suggestion.

The extension refuses a text that changes or drops code, adds a link or `@` mention, drops an opening "Nitpick", adds hidden text, or is over 3 times the original plus 600 characters.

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

`text` is up to 6,000 characters, and only the person sees it. Answer first, then say what shows it, naming places as `src/basket.ts:42`. A link gets the answer refused.

<!-- example: output ask -->
```json
{"results": [{"key": "a", "text": "Yes. `clear()` empties the list and leaves `total` as it was, in `src/basket.ts:42`."}]}
```

### Draft a reply: `reply`

`text` is up to 2,000 characters and answers the last entry of `thread`. The person edits it and sends it.

- Say the code changed only with a `proof`. The extension adds "It was addressed in 1a2b3c4." before your text, so do not write that.
- When only the person can answer, send an empty `text` and put what they must decide in `note`.
- A link, mention or commit id that is not in the thread or proof is refused.

<!-- example: output reply -->
```json
{"results": [{"key": "a", "text": "`clear()` now sets it to 0, and a test covers a second basket.",
 "proof": [{"sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809", "path": "src/basket.ts", "line": 42, "quote": "+    this.total = 0"}]}]}
```

### Check what was addressed: `check`

`text` is the reason in one sentence, up to 300 characters, with no links. `addressed` and `partly` need a `proof` with a `quote`, or the extension shows Not sure. Nothing is resolved.

<!-- example: output check -->
```json
{"results": [{"key": "a", "answer": "addressed", "text": "`clear()` now resets the total.",
 "proof": [{"sha": "9c41d7e2b3a4958677685940312ab4c5d6e7f809", "path": "src/basket.ts", "line": 42, "quote": "+    this.total = 0"}]}]}
```

## Explain the pull request: `walkthrough`

Sent when the person asks for a walkthrough or updates it. The extension draws it under the description and keeps it.

**Input.** `pr`, `picture` (true or false: whether the person wants one) and sometimes `ticket`, with the fields under [Ticket](#ticket).

**Output.** The first four are required.

| Field | Meaning |
|---|---|
| `head_sha` | The commit you explained |
| `summary` | One or two sentences, up to 900 |
| `files` | Up to 3,000, every file in the diff: `path`, `status` (`added`, `changed`, `removed` or `renamed`) and `diff`, its hunks unchanged from the first `@@`. Copy them with code, not an AI |
| `changes` | 1 to 20, in reading order |
| `out_of_scope` | Up to 50 changes that neither ticket nor description mentions: `path`, `text` (up to 300) |
| `points` | One per ticket point: `point` and `change` (counted from 1, `change` 0 for none), `note` (up to 160) |
| `picture` | 3 to 8 `nodes` (`id`, `label` up to 40, and `changed: true`, `path`, `line` for a changed part) and 2 to 10 `edges` (`from`, `to`, `label` up to 40), all connected |
| `not_read` | `path` and `why` |

Each change has `title` (required, up to 120) and `files` (required: `path`, and `from` and `to` lines of the new file). It may have `before` and `after`, both or neither, each with `text` (up to 600) and a `quote` of one line from the diff. It may also list `commits` (`sha`, `title`), which the extension does not show.

A change must name at least one path that is in `files`. A before and after pair with a quote not in the diff is left out, as is a picture with a mistake. Files that no change names are listed under Other changes. To fit the size limit, leave `diff` out of the largest files.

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

## Register your provider

Pick an id of up to 40 lower-case letters, numbers and underscores, such as `my_provider`. Save this as `com.better_code_review.my_provider.json`:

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

| System | Where it goes, for Google Chrome and one person |
|---|---|
| macOS | `~/Library/Application Support/Google/Chrome/NativeMessagingHosts/` |
| Linux | `~/.config/google-chrome/NativeMessagingHosts/` |
| Windows | Any folder. Put the file's full path in the default value of `HKEY_CURRENT_USER\Software\Google\Chrome\NativeMessagingHosts\com.better_code_review.my_provider` |

Then open Preferences, go to **Your AI**, choose **Other**, type your id and press **Connect**. The extension's id is shown there: put it in `allowed_origins`, and allow no other. Keep `path` somewhere that does not move when you update.

## Test it without Chrome

```
python3 interface/check_provider.py /full/path/to/my-provider
```

It sends `hello`, each job you list with made-up input, and an unknown job. A provider that uses an AI makes real calls. It prints "This provider follows the interface." when everything passed, or "Nothing wrong was found." when some things could not be checked, as with any provider that offers `review`. To use your own input, add a job and a file, such as `improve interface/examples/improve.input.json`.

## Versions

The extension supports interface 1. The number goes up only when an old reader would get something wrong. New optional fields and new jobs do not change it. Changes are listed in [CHANGELOG.md](../CHANGELOG.md).
