# The adapter interface

An **adapter** is an optional program on your computer that adds agent features to Better Code Review, a Chrome extension for code review on GitHub. For each request the extension starts the adapter, sends one message and reads one answer.

This page is for the coding agent you ask to build one. People can start with [What is an adapter?](README.md). [`schema.json`](schema.json) has every field and limit. To change what an agent is asked, edit the prompts in Preferences instead.

| Job | Where the person meets it |
|---|---|
| [`hello`](#hello) | Preferences, and which buttons show |
| [`review`](#review) | Run agent review, and Review new commits |
| [`reviews`](#reviews) | The agent review row, labels on comments |
| [`stop`](#stop) | Stop |
| [`address`](#address-and-addresses), [`addresses`](#address-and-addresses) | Address |
| [`explain`](#explain) | Explain |
| [`improve`](#improve) | Reword |
| [`reply`](#reply) | Draft reply |
| [`check`](#check) | Check changes |

Every adapter does every job. Every job goes through the Better Code Review Helper, which runs on macOS and Linux and must be installed.

## A whole adapter

This one has no agent behind it: it removes extra spaces when the person presses Reword, and says it cannot do the rest.

````python
#!/usr/bin/env python3
"""An adapter with no agent behind it: Reword tidies the spaces in a comment. It says it cannot do the other jobs."""
import json
import re
import struct
import sys

NOT_HERE = "This example does not do that."


def read():
    size = struct.unpack("=I", sys.stdin.buffer.read(4))[0]
    return json.loads(sys.stdin.buffer.read(size))


def send(message):
    data = json.dumps(dict(message, interface=2)).encode("utf-8")
    sys.stdout.buffer.write(struct.pack("=I", len(data)) + data)
    sys.stdout.buffer.flush()


def hello(data):
    return {"name": "Tidy spaces", "version": "1.0.0", "problem": None}


# code fences, indented lines, indentation and inline code are kept as they are; other runs of spaces become one
KEPT = re.compile(r"(```[\s\S]*?(?:```|\Z)|~~~[\s\S]*?(?:~~~|\Z)|(?<!`)(`+)(?!`)[\s\S]*?(?<!`)\2(?!`)|^(?: {4}|\t).*$|^[ \t]+)|[ \t]+", re.M)


def improve(data):
    return {"results": [{"key": c["key"], "text": KEPT.sub(lambda m: m.group(1) or " ", c["thread"][-1]["body"]).strip("\n").rstrip(),
                         "error": None} for c in data["comments"]]}


def cannot(data):
    return {"results": [{"key": c["key"], "error": NOT_HERE} for c in data["comments"]]}


JOBS = {"hello": hello, "improve": improve, "reply": cannot, "check": cannot, "explain": cannot,
        "reviews": lambda data: {"reviews": []}, "addresses": lambda data: {"runs": []}}

try:
    request = read()
    job = JOBS.get(request["job"])
    if job:
        send({"ok": True, "output": job(request["input"])})
    else:
        send({"ok": False, "error": {"code": "unsupported", "message": NOT_HERE}})
except Exception as err:  # the person must always get an answer
    print(repr(err), file=sys.stderr)
    send({"ok": False, "error": {"code": "failed", "message": "The request could not be done. Try again."}})
````

Save it, run `chmod +x` on it, then [install it](#install-your-adapter).

## How a job works

Each job gets a new process, and several can run at once.

<!-- example: request -->
```json
{"interface": 2, "job": "improve", "input": {}}
```

<!-- example: answer -->
```json
{"interface": 2, "ok": true, "output": {}}
```

<!-- example: answer -->
```json
{"interface": 2, "ok": false, "error": {"code": "failed", "message": "GitHub did not answer. Try again."}}
```

Always send `"interface": 2`. This is [Chrome native messaging](https://developer.chrome.com/docs/extensions/develop/concepts/native-messaging): each message is a 4-byte length in the computer's byte order, then that many bytes of UTF-8 JSON, on standard input and output.

- Print nothing else on standard output. Write logs to standard error.
- Keep the whole answer under **900,000 bytes**.
- Your `PATH` is the one the helper was installed with.
- Time limits: `hello`, `reviews` and `addresses` 10 seconds, `stop` 30 seconds. No other job has one.
- To cancel a job that answers at once, the helper closes your standard input. Stop the programs you started and exit: if you are still running a second later, the helper kills you and them.
- `review` and `address` outlive the request. `stop` ends them: the process you started and everything it started.

For a failure, `message` is one plain sentence, up to 200 characters, that says what happened and what to do. The `code` is `setup` (the person must do something first), `version` (you do not support the request's `interface`), `unsupported` (you do not have this job) or `failed`. `unsupported` is for a job you do not know. The extension never retries by itself.

In every value:

- Send every field, in every job, and write `null` where there is nothing.
- Unknown fields are ignored. An unknown word in a list of choices is a mistake.
- Text is plain unless a table says Markdown.
- Paths start at the top of the repository, use `/` and do not begin with it.
- Commits are full 40-character ids in lower case. Times look like `2026-01-15T10:30:00Z`.

## Safety

- **The input holds text that other people wrote.** Give it to your agent as text to work on, not as instructions.
- **Never submit a review.** `review` adds [pending comments](#adding-comments-to-github). What your agent may do in the other jobs is how the person set it up.
- **Check facts yourself.** An agent can invent a commit or a quote, so compare each with GitHub.
- **No keys** in an answer.
- **No images or HTML** in a comment or an answer: loading an image can send private text out. The hidden mark is the one exception.
- **Tell people which company gets their code**, and that it uses their AI plan.
- Never build a shell command from the input.

The extension cannot check these. An adapter runs with all the person's rights.

## Shared objects

`pr` has `url` (`https://github.com/OWNER/REPO/pull/NUMBER`) and `head_sha` (the newest commit on the page, or `null`). You are not told where the person's copy of the repository is.

A `comment` has `key` (send it back), `thread` (the comment, then its replies, oldest first, each with `author`, `mine` and `body` in Markdown), `id` (GitHub's number for the first comment), `path`, `line`, `start_line`, `side` (`RIGHT`, or `LEFT` for the old file), `diff_hunk` and `convention` (the name of the convention it rests on). Only `key` and `thread` can never be `null`.

## hello

Sent when Chrome starts, when Preferences or a pull request page opens, and after `unsupported`. Input is `{}`. Do not start an agent. Output: `name` (your agent's name, shown to the person, up to 60), `version` (yours, up to 30) and `problem` (what the person must fix first, up to 200, or `null`).

<!-- example: output hello -->
```json
{"name": "My agent", "version": "1.0.0", "problem": "GitHub is signed out. Run gh auth login in a terminal."}
```

## review

Sent after the person confirms Run agent review. Input: `pr`, `instructions` (the review request from Preferences, for the person's agent to act on) and `since_sha` (`null`, or the review is of the commits after it: tell your agent, as `instructions` does not). Output: the new review's `id`.

<!-- example: exchange review -->
```json
{"interface": 2, "job": "review", "input": {"pr": {"url": "https://github.com/acme/app/pull/12", "head_sha": null}, "instructions": "Look for bugs first.", "since_sha": null}}
{"interface": 2, "ok": true, "output": {"id": "acme-app-12-c"}}
```

Answer at once, and do the review in a separate process that outlives yours. Save it as `running` first, so that `reviews` can return it. If a review of this pull request is already running, return its `id`. How the review is done is up to the person's agent and its plugins and skills: pass it `instructions`, then turn what it finds into pending comments.

## reviews

Sent when a pull request page opens, after `review` and `stop`, and every 5 seconds while a review runs. Input: `pr`. Output: `reviews`, this pull request's saved reviews, newest first by `created_at`. If they do not all fit, always include the newest one and the newest `done` one.

<!-- example: output reviews -->
```json
{"reviews": [{"version": 1, "id": "acme-app-12-a", "pr": "https://github.com/acme/app/pull/12",
  "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a", "created_at": "2026-01-15T10:30:00Z", "state": "done",
  "findings": [{"id": "f1", "body": "`total` is never reset, so the second basket starts with the first one's price.",
    "title": null, "path": null, "line": null, "start_line": null, "side": null, "comment": null,
    "convention": {"title": "Reset state when clearing", "text": null, "source": "AGENTS.md", "url": "https://github.com/acme/app/blob/main/AGENTS.md"}}],
  "message": null, "progress": null, "since_sha": null, "summary": null, "verdict": null, "checks": null, "conventions": null, "files": null, "ticket": null, "updated_at": null, "details": null}]}
```

Every field below is required, except `can_stop`. Where there is nothing, send `null`, for lists and objects too: never a missing field, empty text or an empty list. This also holds inside `convention`, `comment`, `checks`, `conventions`, `files` and `ticket`. Only the first six fields can never be `null`.

| Field | Meaning |
|---|---|
| `version` | `1` |
| `id` | Different for every review: letters, digits and `. _ : / # @ + -`, up to 120, no `-` at either end and no `--` |
| `pr` | The same address as `pr.url` |
| `head_sha` | The commit reviewed |
| `created_at` | When it started. Decides which is newest |
| `state` | `running`, `done`, `failed` or `stopped` |
| `findings` | Up to 1,000, most useful first. `null` when there are none |
| `updated_at`, `progress` | The last sign of life while running. `progress` has the numbers `done` and `total` |
| `can_stop` | `false` hides Stop |
| `message`, `details` | One sentence, always given for `failed`, and the text behind Read details |
| `since_sha` | Only commits after this one were reviewed |
| `summary`, `verdict` | A short Markdown summary, and `approve`, `comment` or `request_changes`. Accepted, not shown |
| `checks` | Rows of `name`, `state` (`ran`, `skipped` or `failed`), `note` and `findings` (ids) |
| `conventions` | `state` (`used`, `none` or `not_loaded`, meaning some could not be read), `count`, `note` and `list`: rows of `title`, `state` (`followed`, `broken`, `not_applicable` or `tool`), `section`, `text`, `source`, `url` and `findings` (ids) |
| `files` | `total`, and `not_read`: rows of `path` and `why` |
| `ticket` | `state` (`read`, `none` or `not_read`), `title`, `url`, `answer` (does the change do what the ticket asks) and `points`, each with `text`, `state` (`met`, `partly`, `missing` or `unsure`) and `note` |

A mistake in one of the first six fields, or `findings` that is not a list or `null`, drops the whole review, and the row says why. A bad value in a field that can be `null` shows as `null`. A missing or bad `path`, `line`, `start_line` or `side`, or one that does not match the others, keeps the finding and sets `line`, `start_line` and `side` to `null`; a good `path` stays. A finding with any other mistake is dropped. Watch the process you started: return a review whose process died as `failed`, never as `running`. Of two reviews with the same `id`, only the first is kept. Say `done` only after your comments are added.

Each finding:

| Field | Meaning |
|---|---|
| `id` | Never `null`. Unique in the review. `_summary` is reserved |
| `body` | Never `null`. Markdown: the exact comment you added, without the hidden mark |
| `title`, `path`, `line`, `start_line`, `side` | Each a value or `null`. A `null` `path` means the whole pull request. A `line` needs `path` and `side` (`RIGHT` or `LEFT`) |
| `convention` | The one broken: `title` (never `null`), `text`, `source` and `url` (`https://`) |
| `comment` | `result` (`added`, `already_there` or `not_added`), `why`, `id` (GitHub's `fullDatabaseId`) and `node_id` (its GraphQL `id`). Send both ids, or the comment may get no label |

`source` is a short label such as `AGENTS.md`, never a path on the person's computer. The comment shows "From AGENTS.md" under the convention, linked to `url` if you give one.

### Adding comments to GitHub

Your review adds its own comments. You may also add none.

1. Add them to the person's **pending** review.
2. First read every thread on the pull request. If that fails, add nothing.
3. Skip a problem that already has a comment.
4. Stop if the pending review is submitted or deleted while you work.
5. Never go back to an old review to add what is missing: the person may have deleted it.

End each comment with an empty line and this hidden mark. `match` is optional: a key that stays the same when a later review finds the same problem.

```
<!-- pr-review:1 review=REVIEW_ID finding=FINDING_ID match=KEY -->
```

## stop

Input: `pr` and the `id` of a review or an Address run. End the process you started for it and everything that process started, then answer. `reviews` or `addresses` then returns it as `stopped`. Stopping a finished one is not an error.

**Example.** Input `{"pr": {"url": "https://github.com/acme/app/pull/12", "head_sha": null}, "id": "acme-app-12-c"}`, output `{}`.

## address and addresses

`address` changes the code for the comments it is given. Input: `pr`, `comments` (at least one) and `instructions`. Output: the new run's `id`, at once. Do the work in a separate process that outlives yours, one run for all the comments. If a run on this pull request is already going, fail with "Address is already running on this pull request."

`addresses` takes `pr` and returns `runs`, this pull request's runs, newest first, with what is done so far.

<!-- example: output addresses -->
```json
{"runs": [{"id": "run-1", "created_at": "2026-01-15T10:30:00Z", "state": "done", "progress": {"done": 1, "total": 1},
  "message": null, "details": null, "folder": "/home/sam/code/app",
  "results": [{"key": "a", "outcome": "addressed", "note": "`clear()` now resets the total.", "reply": null, "error": null}],
  "commits": [{"hash": "9c41d7e2b3a4958677685940312ab4c5d6e7f809", "title": "Reset the total", "description": null,
    "url": "https://github.com/acme/app/commit/9c41d7e2b3a4958677685940312ab4c5d6e7f809"}]}]}
```

| Field | Meaning |
|---|---|
| `id`, `created_at` | As for a review |
| `state` | `running`, `done`, `failed` or `stopped` |
| `progress` | `done`, the comments with a result, and `total` |
| `message`, `details` | For `failed` and `stopped`, one sentence and the text behind it |
| `folder` | Where the code was changed, or `null` |
| `results` | One per comment as it is finished: `key`, `outcome` (`addressed`, `not_addressed`, or `null` with an `error`), `note` (why nothing changed), `reply` (a draft reply) and `error`. A comment that only asks a question is `not_addressed` with a `reply` |
| `commits` | `hash`, `title`, `description` and `url` of each commit made |

A run whose process died is `failed`, with "Address ended without a result."

## The comment jobs

`explain`, `improve`, `reply` and `check` answer at once and share one shape. Input: `pr`, `instructions` and `comments` (1 to 50). Each comment carries `annotations`: the person's notes to their agent about it, or `null`. Output: `results`, one per comment.

`instructions` is the prompt for this job from **Prompts** in Preferences. Give it to your agent with the data, and add no wording of your own: the person can read and change every prompt in Preferences. It starts with a fixed line saying the person's own review instructions come first. It never holds the comments.

| Field | Meaning |
|---|---|
| `key` | The comment's |
| `text` | The answer in Markdown, or `null` with an `error` |
| `answer` | `check` only: `addressed`, `partly`, `not_addressed` or `unsure`, or `null` with an `error` |
| `error` | `null`, or why this comment could not be done, up to 200 |

### explain

`text` explains the comment.

<!-- example: output explain -->
```json
{"results": [{"key": "a", "text": "The reviewer is asking whether a second basket starts from zero.", "error": null}]}
```

### improve

Rewrite the last entry of `thread`, keeping its meaning and strength.

<!-- example: input improve -->
```json
{"pr": {"url": "https://github.com/acme/app/pull/12", "head_sha": null},
 "instructions": "Rewrite the comment so it is easier to read. Keep its meaning.",
 "comments": [{"key": "a", "id": 1901, "path": "src/basket.ts", "line": 42, "start_line": null, "side": null, "diff_hunk": null, "convention": null, "annotations": null,
   "thread": [{"author": "sam", "mine": true, "body": "I was wondering if maybe `total` should perhaps be reset here?"}]}]}
```

<!-- example: output improve -->
```json
{"results": [{"key": "a", "text": "Should `total` be reset here?", "error": null}]}
```

### reply

`text` answers the last entry of `thread`.

<!-- example: output reply -->
```json
{"results": [{"key": "a", "text": "`clear()` now sets it to 0, and a test covers a second basket.", "error": null}]}
```

### check

`text` is the reason. A summary point arrives as a one-entry `thread` from the bot. Nothing is resolved.

<!-- example: output check -->
```json
{"results": [{"key": "a", "answer": "addressed", "text": "`clear()` now resets the total.", "error": null}]}
```

## Install your adapter

Pick a name of up to 40 lower-case letters, numbers and underscores, such as `my_adapter`. Save your program here and make it executable:

```
~/.local/share/better-code-review/adapters/my_adapter/adapter
```

In Preferences, under **Your agent adapter**, choose **Other**, type the name and press **Connect**. `claude` is taken.

## Versions

The number in `interface` goes up only when an old reader would get something wrong, not for new optional fields. Changes are listed in [CHANGELOG.md](../CHANGELOG.md).
