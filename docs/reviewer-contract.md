# Reviewer contract

This extension shows AI reviews on GitHub. It does not review code itself. Any program can be the reviewer: a script, a coding agent or a CI job, in any language. This page is everything the two sides know about each other.

- The **reviewer** reads the pull request, saves one JSON file, and may add comments to GitHub.
- The **extension** reads that file and draws it on the pull request.

This is format 1. If this page and the extension disagree, that is a bug in the extension.

## The smallest review

Save this as `~/.local/share/ai-pr-review/reviews/acme-app-12-a.json`:

```json
{
  "format": 1,
  "id": "acme-app-12-a",
  "pr": "https://github.com/acme/app/pull/12",
  "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a",
  "created_at": "2026-01-15T10:30:00Z",
  "state": "done",
  "findings": [
    {
      "id": "f1",
      "body": "`total` is never reset, so the second basket starts with the first one's price."
    }
  ]
}
```

Open that pull request. Under Reviewers, the AI review row says Reviewed at 4f1c2ab, and the Checks tab names the finding. Everything else on this page is optional.

Check a file before you use it:

```
python3 format/check_review.py my-review.json
```

It prints what is wrong and where. The extension loads files with the same code, so they always agree.

For your editor or your own tests, there is also a JSON Schema in `format/review.schema.json`. The command finds more than the schema does. Only the command sees an id used twice, a reference to something missing from the file, or lines in the wrong order.

## Where files go

| Rule | Detail |
|---|---|
| Folder | `~/.local/share/ai-pr-review/reviews/`. It is always this one. Create it if it is missing |
| Name | Letters, digits, `.`, `_` and `-`, up to 120 characters, then `.json`. It starts with a letter, a digit or `_`, and any other name is ignored. The name has no meaning, and need not match `id` |
| One file | One review of one pull request. A new review is a new file |
| Size | 5 MB at most, in UTF-8 |
| Writing | Write to a name that starts with a dot in the same folder, then rename it. Then nobody reads half a file |
| Owner | Only the reviewer writes, changes and deletes these files. The extension only reads them |

Links to files elsewhere (symlinks) are ignored. The folder itself may be a link.

### When the extension looks

It looks when a pull request page opens and when the user comes back to its tab. While a review of that pull request is running, it looks every 5 seconds. You do not need to tell it anything.

### Which review it shows

| Place | Review |
|---|---|
| What is running, or how the last run ended | The newest one, by `created_at` |
| The review, its findings, checks, summary and ticket | Of those that are `done`, the newest one made at the commit on the page. With none at that commit, the newest `done` one |
| The convention under a comment | The one named in the comment’s hidden mark |

So the last finished review stays on the page while a new one runs or after one fails. A review of an older commit is still shown, with the commit it was for.

## Required fields

| Field | Type | What the extension does with it |
|---|---|---|
| `format` | `1` | Decides whether it can read the file |
| `id` | id | Connects comments on GitHub to this file. Use a different one for every review |
| `pr` | text | The address of the pull request, exactly `https://github.com/OWNER/REPO/pull/NUMBER`. Capital letters do not matter |
| `head_sha` | full commit id, 40 characters | Shows which commit was reviewed, and how many came after it |
| `created_at` | UTC time, such as `2026-01-15T10:30:00Z` | Decides which review is newest. Set it at the start and do not change it |
| `state` | `running`, `done`, `failed` or `stopped` | Decides what the row says |
| `findings` | list, up to 1,000 | The findings, most useful first. Use an empty list when there are none |

An **id** has 1 to 120 characters: letters, digits and `. _ : / # @ + -`. It cannot start or end with `-`, or hold two in a row, because that would break the hidden mark.

If one of these fields is missing or wrong, the extension leaves out the whole file. It names the file and the reason on the pull request that `pr` gives, and the other reviews still show. A file with no readable `pr` belongs to no pull request, so only the check command can tell you about it.

## A finding

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `id` | id | Yes | Connects the finding to its comment. Unique in the file. `_summary` is reserved |
| `body` | text, up to 65,536 | Yes | Copied by Copy comments not added. It must be exactly the text you added to GitHub, without the hidden mark, with any label or suggestion you put in it. Delete all AI comments compares the two, and keeps a comment when they differ, because then somebody edited it |
| `title` | text, up to 200 | No | One line for lists. Without it, the first line of `body` |
| `path` | text, up to 1,000 | No | The file, from the top of the repository. Without it, the finding is about the whole pull request |
| `line` | number from 1 | No | The line, or the last line of several. Needs `path`. Without it, the finding is about the whole file |
| `start_line` | number from 1 | No | The first line of several. Needs `line`, and must be smaller |
| `side` | `RIGHT` or `LEFT` | No | `LEFT` means a line that the pull request removes. Without it, `RIGHT`. Needs `line` |
| `convention` | object | No | Draws the convention box under the comment. Without it, no box |
| `comment` | object | No | What happened on GitHub. See Adding comments |

`convention` is the written team rule the finding rests on. It has `title` (required, up to 200), `text` (up to 4,000) and `url` (starts with `https://`). Leave `convention` out when the finding is your own judgement.

Count lines in the file as it is at `head_sha`. For `LEFT`, count them in the file before the pull request, as GitHub does on the left side of the diff. To suggest a change, put a GitHub `suggestion` block in `body`.

A finding with a mistake is left out. The other findings are still used.

## Progress and the end

Save the file as soon as you start, with `state` set to `running`. Save it again as you go.

| `state` | Row on the page |
|---|---|
| `running` | Reviewing, with `progress` |
| `done` | Reviewed at the commit. No problems found, when `findings` is empty |
| `failed` | The review failed, with `message` and Try again |
| `stopped` | Stopped, with `message` |

A review that is not `done` never replaces the last `done` one.

| Field | Type | What the extension does with it |
|---|---|---|
| `progress` | object | `text` (required, up to 80) says what is happening. `done` and `total` are numbers, shown as 2 of 5. Used only while `running` |
| `message` | text, up to 200 | One plain sentence under the row, for any `state`. Always give one for `failed`. It is shown as written, so say what happened and what to do |

- **Quiet for 10 minutes.** When the file has not been saved for 10 minutes, the row says Still running, with the time of the last update. Save it again at least that often, even if nothing changed.
- **Quiet for 2 hours.** The row says the review ended without saying why.
- **Finish last.** Set `done` only after you have added your comments. Findings are not shown before that.
- **`done` with something missing** is not a failure. Say it in `checks`.

## Optional parts

A mistake in one of these leaves out that whole part, and nothing else. The check command says why.

| Field | Type | What the extension does with it |
|---|---|---|
| `summary` | text, up to 4,000 | Insert AI summary puts it in GitHub’s submit box. Without it, there is no such button |
| `verdict` | `approve`, `comment` or `request_changes` | Shown as advice in the submit box. The extension never picks one for you |
| `since_sha` | full commit id | Says that only the commits after this one were reviewed |
| `checks` | list, up to 50 | Draws the AI review page on the Checks tab. Without it, there is no such page |
| `conventions` | object | Says whether the reviewer had written team conventions to check against. Shown on the Checks tab and in Preferences, under Conventions. Without it, nothing is said |
| `files` | object | `total` is how many files the pull request changes. `not_read` lists the ones you did not read, up to 3,000, each with `path` (required) and `why` (up to 200) |
| `ticket` | object | Your reading of the ticket. See The ticket |

### One check

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `name` | text, up to 60 | Yes | Shown as written. Choose any name |
| `state` | `ran`, `skipped` or `failed` | Yes | `skipped` means there was nothing to check. `failed` means it should have run and did not. Then the row says Reviewed, but this check did not run |
| `note` | text, up to 300 | No | One line under the name |
| `findings` | list of finding ids | No | Lists those findings under the check and counts them |

### Conventions

Conventions are optional. A review without them is a normal review.

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `state` | `used`, `none` or `not_loaded` | Yes | `used`: findings were checked against them. `none`: the user has not set any up for this repository. `not_loaded`: they are set up, and the reviewer could not read them |
| `count` | number from 0 | No | How many were checked |
| `note` | text, up to 300 | No | One line. For `not_loaded`, say why |
| `list` | list, up to 1,000 | No | Each convention, shown one per row when the Conventions row on the Checks tab is opened. Without it, only the count shows |

Each entry of `list`:

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `title` | text, up to 200 | Yes | The convention in a few words |
| `state` | `followed`, `broken`, `not_applicable` or `tool` | Yes | Shown as Followed, Broken, Does not apply or Checked by a tool (`tool`: a tool checks it, not you). Broken ones come first |
| `section` | text, up to 100 | No | Groups the rows under this heading |
| `text` | text, up to 4,000 | No | The explanation, shown when the row is opened. Paragraphs, lists, bold, code and `https` links are drawn |
| `findings` | list of finding ids | No | The findings a broken convention led to, named on its row |

Never report `none` when reading them failed. `none` is shown as a plain line. `not_loaded` is shown as a problem.

### The ticket

The extension shows this in the Ticket section of its walkthrough. It also gives it to the walkthrough prompt as data. The walkthrough itself belongs to the extension, so you do not write one.

| Field | Type | Required | What the extension does with it |
|---|---|---|---|
| `state` | `read`, `none` or `not_read` | Yes | `none`: no ticket is linked. `not_read`: there is one, and it could not be read. For both, only that sentence is shown |
| `title` | text, up to 300 | No | Shown as the name |
| `url` | `https://` address | No | Makes the name a link |
| `answer` | text, up to 1,000 | No | Whether the change does what the ticket asks |
| `points` | list, up to 100 | No | Each has `text` (required, up to 500), `state` (required: `met`, `partly`, `missing` or `unsure`) and `note` (up to 300) |

## Rules for every value

- **Text is plain.** Only `body`, `summary` and the `text` of a convention in `list` are Markdown. GitHub draws the first two, and the extension draws the third. The extension shows them as text, with code between backticks. HTML is never drawn.
- **Treat everything as public.** Leave out keys, tokens and paths on your computer.
- **Too long.** The extension shows only the first part, up to the limit. The check command calls it a mistake.
- **Unknown field.** Ignored. The check command warns, because it is often a spelling mistake.
- **Unknown word**, such as another `state`. Wrong, like any other mistake.
- **Nothing to say.** Leave the field out. `null` and empty text are mistakes.
- **Paths** use `/` and do not start with it.

## Adding comments to GitHub

The reviewer adds them, and the extension never does. It never adds a finding, puts a deleted one back, or removes one by itself. A reviewer may also add nothing. Then the Checks tab names them by title.

Add comments to the user’s own pending review, so that only they see them. Never submit it.

### The hidden mark

End each comment with an empty line and this line. GitHub does not show it:

```
<!-- pr-review:1 review=REVIEW_ID finding=FINDING_ID match=KEY -->
```

| Part | Required | Meaning |
|---|---|---|
| `pr-review:1` | Yes | The version of the mark |
| `review=` | Yes | The `id` of the review file |
| `finding=` | Yes | The `id` of the finding, or `_summary` in the text of the pending review itself |
| `match=` | No | A key that stays the same when a later review finds the same problem. Build it from things that do not move, such as the file, the convention and the quoted code. Do not use the line number or your own wording |

All three values follow the rules for an id. The extension finds marks with this pattern, which works unchanged in JavaScript and Python:

```
<!--[ \t]*pr-review:(\d+)((?:[ \t]+[a-z_]+=[^\s>]+)+)[ \t]*-->
```

- Read the parts in any order, and ignore names you do not know. If there are two marks, the last one counts.
- A comment with a mark gets the AI review label, even when its review file is gone or the version is unknown. An unknown version is never edited.
- The mark is removed from everything the extension shows or copies. When the extension edits a comment because the user asked, it keeps the mark.
- A mark is not proof. Anyone can type one. The extension edits and deletes only the user’s own pending comments of the pull request on the page.
- Delete all AI comments finds the review by the `review=` id, whatever the file is called. It deletes a comment only while its words are still the `body` of that finding. A comment you edited, or whose review file is gone, is kept.

Do not write a looser pattern. An earlier one froze on long text that was almost a mark.

### Never add anything twice

GitHub is the only truth about which comments exist. Before you add:

1. Read every review thread on the pull request from GitHub: pending, posted, resolved and outdated. If that fails, add nothing.
2. Skip a finding when a comment has the same `finding`, or the same `match`. Each comment can stand for only one finding. Do not compare with comments you added in this run.
3. Leave the existing comment as it is. The user may have edited it.
4. Before each comment, look again. If the pending review was submitted or deleted, stop. If the pull request is merged or closed, add nothing.
5. If GitHub does not answer, look for the mark before you try again.
6. Never go back to an old review to add what is missing. The user may have deleted it. A new review may find the problem again, and then it is a new comment.

### Say what happened

Put it in each finding’s `comment`:

| Field | Type | Meaning |
|---|---|---|
| `result` | `added`, `already_there` or `not_added` | Required |
| `why` | text, up to 200 | Why it was not added |

The row counts them: 8 of 14 comments were added. The total is `added` plus `not_added`: it does not count `already_there`, and when every finding has that result it says No new comments. The reason shown is the `why` of the first `not_added` finding, as you wrote it. Without `comment`, it says nothing about adding.

Your `message` is the line under it. The extension never uses `result` to decide which comments exist. If you changed the text when you added it, save the new text in `body`.

## Starting from Chrome

Skip this part if you start your reviewer yourself. Save a file, and it appears.

A Chrome extension cannot know how to run your reviewer, so tell it in `~/.config/ai-pr-review/commands.json`:

```json
{
  "review": ["/path/to/your-reviewer", "--pr", "{pr}", "--out", "{file}", "--since={since}"],
  "answer": ["/full/path/to/my-ai", "--no-tools"]
}
```

Each command is a list: a full path, then its arguments. The extension starts it directly, without a shell. Without `review`, Run AI review is not shown.

You write this file. No reviewer writes it for you.

### Placeholders

The extension replaces these inside any argument of `review`:

| Placeholder | Replaced with |
|---|---|
| `{pr}` | The address of the pull request |
| `{file}` | The full path where the review must be written |
| `{since}` | The commit to start after |

When there is no commit to start after, every argument that contains `{since}` is dropped, so write `--since={since}` as one argument. Other text in braces stays as it is. Nothing else in the command is read.

Both use whatever account that program is signed in to, and the extension never chooses, shows or stores one.
`answer` gets only what a program needs to run and sign in: your home folder, `PATH`, language and proxy settings, and variables that start with `ANTHROPIC_`, `CLAUDE_`, `OPENAI_`, `CODEX_`, `GEMINI_`, `MISTRAL_`, `OLLAMA_`, `AZURE_`, `AWS_`, `GOOGLE_`, `VERTEX_`, `CLOUD_ML_`, `CLOUDSDK_` or `XDG_`. If yours needs another one, point `answer` at a small script that sets it.

If your reviewer needs a model or a key, choose it there or in your own settings.

### What a review gets

| Where | What |
|---|---|
| Standard input | The prompt from the extension’s Settings, as plain text. The user writes it. Do not depend on its words |
| Working folder | The user’s clone of the repository. It can be on another branch and hold unsaved work, so change nothing in it |
| `AI_PR_REVIEW_PR` | The address of the pull request, ready for `pr` |
| `AI_PR_REVIEW_FILE` | The full path of the file to save. Its folder exists, and the file does not |
| `AI_PR_REVIEW_SINCE` | Only for Review new commits with AI: the commit to start after, ready for `since_sha` |

The last three are environment variables, for reviewers that prefer them to placeholders.

### What the extension expects

- **Save to the path you are given.** That is how the page knows that this review is the one it started.
- **The review ends when the program ends.** If the file is still `running` then, the row says the review ended early.
- **No file.** The row says that the review finished but saved nothing. Read the answer shows the last 20,000 characters the program printed, so print something useful. The extension does not turn printed text into findings.
- **Stop** asks the program and everything it started to end (SIGTERM). Save `stopped` then, if you can. After 10 seconds the extension ends them by force. It does the same when a review has run for 45 minutes. A program that starts its own session and outlives its parent cannot be found, so end such a program yourself.
- **One at a time.** The extension does not start a second review of a pull request while one is running. It runs at most three reviews at once.
- **Nobody can answer questions.** Do not wait for one.
- **The program must exist.** When the first item of `review` is not found, nothing starts and the row says: The AI reviewer has moved or was removed. Install it again.

### Other AI buttons

Draft reply, Check with AI and the walkthrough are not part of this contract. They belong to the extension, with its own prompts and its own checks on the answer. Each can be switched off in the extension’s Preferences. Improve with AI and Ask AI use Your AI instead, under [the provider interface](../interface/INTERFACE.md).

They all use the `answer` command. The prompt comes in on standard input, and the answer goes out on standard output. The program must end with code 0, change nothing, and finish within 3 minutes. You can leave `answer` out. Then none of them is shown.

The prompt holds text that other people wrote, such as comments and code. So the `answer` command must have no tools, no access to files or the network, and no connected servers. With Claude Code, this is the safe line, with the full path of `claude` as the first item:

```
CLAUDE_CODE_DISABLE_ARTIFACT=1 claude -p --model claude-sonnet-5-6 --effort low --safe-mode --restricted --strict-mcp-config --tools "" --disallowedTools "mcp__*" --permission-mode dontAsk --no-session-persistence
```

Run it in a new, empty folder and keep `--restricted`: otherwise `@path` in a stranger’s comment can attach a file from your computer, even with tools off. The extension’s helper makes that folder and sets the variable for you.

## Versions

- `format` is a whole number. It goes up only when an old reader would get something wrong: a required field is added, or a field or word is removed or changes its meaning.
- A new optional field does not change it. Old extensions ignore the field.
- The extension reads the current format and the one before it. A file with a newer format is left out: “This review was saved by a newer version. Update the extension to see it.”
- The number in the hidden mark is separate, because comments stay on GitHub for years. Every version stays recognised.
- Every change to this contract is in `CHANGELOG.md`.

## Examples

`format/examples/valid/` has the smallest review, a running one, one with everything, one with no conventions set up and one with a list of conventions. `format/examples/invalid/` has nine common mistakes, and `expected.json` says what the check command prints for each. You may copy them into your own tests.

What a reviewer checks, how, and with which AI is its own business. The extension does not ask, and there is no field for it.
