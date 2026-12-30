# Reviewer contract

Any program can be the reviewer: a script, a coding agent or a CI job, in any language.

- The **reviewer** reads the pull request, saves one JSON file, and may add comments to GitHub.
- The **extension** reads that file and draws it on the pull request.

Each file has `"version": 1`. Every field on this page is required. Where there is nothing, write `null`: never leave a field out, and never write empty text or an empty list.

## The smallest review

Save this as `~/.local/share/better-code-review/reviews/acme-app-12-a.json`:

```json
{
  "version": 1,
  "id": "acme-app-12-a",
  "pr": "https://github.com/acme/app/pull/12",
  "head_sha": "4f1c2ab09d3e5f6789a0b1c2d3e4f5061728394a",
  "created_at": "2026-01-15T10:30:00Z",
  "state": "done",
  "findings": [
    {
      "id": "f1",
      "body": "`total` is never reset, so the second basket starts with the first one's price.",
      "title": null,
      "path": null,
      "line": null,
      "start_line": null,
      "side": null,
      "convention": null,
      "comment": null
    }
  ],
  "message": null,
  "progress": null,
  "since_sha": null,
  "summary": null,
  "verdict": null,
  "checks": null,
  "conventions": null,
  "files": null,
  "ticket": null,
  "updated_at": null,
  "details": null
}
```

Open that pull request. Under Reviewers, the agent review row says Reviewed commit 4f1c2ab. Any `null` above can hold a value instead.

`format/review.schema.json` is a JSON Schema for your editor or tests.

## Where files go

| Rule | Detail |
|---|---|
| Folder | `~/.local/share/better-code-review/reviews/`, or the [reviews folder](guides/settings.md#helper) set in Preferences. Create it if it is missing |
| Name | Letters, digits, `.`, `_` and `-`, up to 120 characters, then `.json`. It starts with a letter, a digit or `_`, and any other name is ignored. It need not match `id` |
| One file | One review of one pull request. A new review is a new file |
| Size | 5 MB at most, in UTF-8 |
| Writing | Write to a name that starts with a dot in the same folder, then rename it, so nobody reads half a file |
| Owner | Only the reviewer writes, changes and deletes these files. The extension only reads them |
| Symlinks | A linked file is ignored. The folder itself may be a link |

### When the extension looks

It looks when a pull request page opens and when the user comes back to its tab. While a review of that pull request is running, it looks every 5 seconds.

### Which review it shows

| Place | Review |
|---|---|
| What is running, or how the last run ended | The newest one, by `created_at` |
| The review and its findings | Of those that are `done`, the newest one made at the commit on the page. With none at that commit, the newest `done` one |
| The convention under a comment | The `convention` of the finding that the comment’s hidden mark names |

## Fields that cannot be null

| Field | Type | What the extension does with it |
|---|---|---|
| `version` | `1` | Decides whether it can read the file |
| `id` | id | Connects comments on GitHub to this file. Different for every review: of two files with the same `id`, only one is used |
| `pr` | text | The address of the pull request, exactly `https://github.com/OWNER/REPO/pull/NUMBER`. Capital letters do not matter. It can be `null`, for a branch that is not pushed: the file is valid and shows on no pull request |
| `head_sha` | full commit id, 40 characters | Shows which commit was reviewed, and how many came after it |
| `created_at` | UTC time, such as `2026-01-15T10:30:00Z` | Decides which review is newest. Set it at the start and do not change it |
| `state` | `running`, `done`, `failed` or `stopped` | Decides what the row says |
| `findings` | list, up to 1,000, or `null` | The findings, most useful first. `null` when there are none. It can be `null`, unlike the fields above |

An **id** has 1 to 120 characters: letters, digits and `. _ : / # @ + -`. It cannot start or end with `-`, or hold two in a row.

If one of these fields is missing or wrong, the extension leaves out the whole file. It names the file and the reason on the pull request that `pr` gives, and the other reviews still show.

## A finding

| Field | Type | Can be null | What the extension does with it |
|---|---|---|---|
| `id` | id | No | Connects the finding to its comment. Unique in the file. `_summary` is reserved |
| `body` | text, up to 65,536 | No | Copied by Copy comments not added. Exactly the text you added to GitHub, without the hidden mark |
| `title` | text, up to 200 | Yes | One line for lists. When `null`, the first line of `body` |
| `path` | text, up to 1,000 | Yes | The file, from the top of the repository. When `null`, the finding is about the whole pull request |
| `line` | number from 1 | Yes | The line, or the last line of several. Needs `path` and `side`. When `null`, the finding is about the whole file |
| `start_line` | number from 1 | Yes | The first line of several. Needs `line`, and must be smaller |
| `side` | `RIGHT` or `LEFT` | Yes, when `line` is | `LEFT` means a line that the pull request removes. Needs `line` |
| `convention` | object | Yes | Draws the convention box under the comment. When `null`, no box |
| `comment` | object | Yes | What happened on GitHub. See [Say what happened](#say-what-happened) |

`convention` is the written team rule the finding rests on. It has `title` (never `null`, up to 200), `text` (up to 4,000), `source` (a short label for where it is written, such as `AGENTS.md`, up to 100, never a path on your computer) and `url` (starts with `https://`). For a file in the repository, link to it on GitHub at the base commit. Set `convention` to `null` when the finding is your own judgement.

Count lines in the file as it is at `head_sha`. For `LEFT`, count them in the file before the pull request, as GitHub does on the left side of the diff. To suggest a change, put a GitHub `suggestion` block in `body`.

A bad value in a field that can be `null` shows as `null`. A missing or bad `path`, `line`, `start_line` or `side`, or one that does not match the others, keeps the finding and shows `line`, `start_line` and `side` as `null`; a good `path` stays. A finding with any other mistake is left out, and the others are still used.

## Progress and the end

Save the file as soon as you start, with `state` set to `running`. Save it again as you go.

A review an adapter runs is watched by that adapter: if its process dies, it shows as failed. Anything else that writes a review file saves the final state itself.

| `state` | Row on the page |
|---|---|
| `running` | Reviewing, with `progress` |
| `done` | Reviewed commit, and the commit. No problems found, when `findings` is `null` |
| `failed` | The review failed, with `message` and Try again |
| `stopped` | Stopped, with `message` |

| Field | Type | What the extension does with it |
|---|---|---|
| `progress` | object | `done` and `total` are numbers, shown as 2 of 5. Used only while `running` |
| `message` | text, up to 200 | One plain sentence under the row, shown as written, for any `state`. Always give one for `failed`: what happened and what to do |

- **Not saved for 10 minutes.** The row says Still running, with the time of the last update. Save at least that often, even if nothing changed.
- **Finish last.** Set `done` only after you have added your comments. Findings show only then.
- **`done` with something missing** is not a failure. A `failed` entry in `checks` says so on the row.

## Parts that can be null

A mistake in one of these shows that whole part as `null`, and nothing else.

| Field | Type | What the extension does with it |
|---|---|---|
| `summary` | text, up to 4,000 | Accepted, not shown |
| `verdict` | `approve`, `comment` or `request_changes` | Accepted, not shown. The extension never picks one |
| `since_sha` | full commit id | Says that only the commits after this one were reviewed |
| `checks` | list, up to 50 | Accepted and otherwise ignored. A `failed` one makes the row say the review ran without that check |
| `conventions` | object | Says whether the reviewer had written team conventions to check against. The review row shows the count. See [Conventions](#conventions) |
| `files` | object | `total` is how many files the pull request changes. `not_read` lists the ones you did not read, up to 3,000, each with `path` and `why` (up to 200, or `null`) |
| `ticket` | object | Accepted, not shown |

### One check

| Field | Type | Can be null | What the extension does with it |
|---|---|---|---|
| `name` | text, up to 60 | No | Named on the row when `failed` |
| `state` | `ran`, `skipped` or `failed` | No | `failed` means it should have run and did not |
| `note` | text, up to 300 | Yes | Shown after the name when `failed` |
| `findings` | list of finding ids | Yes | Ignored |

### Conventions

| Field | Type | Can be null | What the extension does with it |
|---|---|---|---|
| `state` | `used`, `none` or `not_loaded` | No | `used`: you have conventions, and `count` of them were given to the reviewer. `none`: the user has not set any up for this repository. `not_loaded`: they are set up, and the reviewer could not read them |
| `count` | number from 0 | Yes | How many were checked |
| `note` | text, up to 300 | Yes | One line. For `not_loaded`, say why |
| `list` | list, up to 1,000 | Yes | Accepted, not shown. Its fields are below |

Each entry of `list`:

| Field | Type | Can be null | What the extension does with it |
|---|---|---|---|
| `title` | text, up to 200 | No | Ignored |
| `state` | `followed`, `broken`, `not_applicable` or `tool` | No | Ignored |
| `section` | text, up to 100 | Yes | Ignored |
| `source` | text, up to 100 | Yes | Ignored |
| `url` | `https://` link, up to 2,000 | Yes | Ignored |
| `text` | text, up to 4,000 | Yes | Ignored |
| `findings` | list of finding ids | Yes | Ignored |

Say `followed` only when the reviewer was given that convention and finished without a finding that rests on it, including findings you then left out. Otherwise leave the row out of `list`.

Never report `none` when reading them failed. For `none`, and for a `count` of 0, the review row shows nothing.

### The ticket

Accepted, not shown.

| Field | Type | Can be null | What the extension does with it |
|---|---|---|---|
| `state` | `read`, `none` or `not_read` | No | Ignored |
| `title` | text, up to 300 | Yes | Ignored |
| `url` | `https://` address | Yes | Ignored |
| `answer` | text, up to 1,000 | Yes | Ignored |
| `points` | list, up to 100 | Yes | Ignored |

## Rules for every value

- **Text is plain.** Only `body`, `summary` and the `text` of a convention in `list` are Markdown. The extension never draws HTML.
- **Treat everything as public.** Leave out keys, tokens and paths on your computer.
- **Too long.** Cut at the limit.
- **Unknown field.** Ignored.
- **Unknown word**, such as another `state`. A mistake.
- **Nothing to say.** Write `null`, for lists and objects too. `0` stays `0`.
- **Paths** use `/` and do not start with it.

## Adding comments to GitHub

The reviewer adds them. The extension never adds, restores or removes one by itself. A reviewer may also add nothing.

Add comments to the user’s own pending review, so that only they see them. A closed or merged pull request takes comments like an open one.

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
| `match=` | No | A key that stays the same when a later review finds the same problem. Build it from the file, the convention and the quoted code, not from the line number or your own wording |

All three values follow the rules for an id. The extension finds marks with this pattern, for JavaScript and Python. Do not write a looser one: it can freeze on long text.

```
<!--[ \t]*pr-review:(\d+)((?:[ \t]+[a-z_]+=[^\s>]+)+)[ \t]*-->
```

- Read the parts in any order, and ignore names you do not know. If there are two marks, the last one counts.
- A comment with a mark gets the From agent review label, even when its review file is gone or the version is unknown. An unknown version is never edited.
- The extension removes the mark from what it shows or copies, and keeps it when the user edits a comment.
- Anyone can type a mark, so the extension edits only the user’s own pending comments of the pull request on the page.

### Never add anything twice

Only GitHub knows which comments exist. Before you add:

1. Read every review thread on the pull request from GitHub: pending, posted, resolved and outdated. If that fails, add nothing.
2. Skip a finding when a comment has the same `finding`, or the same `match`. Each comment can stand for only one finding. Do not compare with comments you added in this run.
3. Leave the existing comment as it is. The user may have edited it.
4. Before each comment, look again. If the pending review was submitted or deleted, stop.
5. If GitHub does not answer, look for the mark before you try again.
6. Never go back to an old review to add what is missing: the user may have deleted it.

### Say what happened

Put it in each finding’s `comment`:

| Field | Type | Meaning |
|---|---|---|
| `result` | `added`, `already_there` or `not_added` | Never `null` |
| `id` | number | GitHub's `fullDatabaseId` of the comment |
| `node_id` | text | Its GraphQL `id` |
| `why` | text, up to 200 | Why it was not added |

The row counts them: 8 of 14 comments were added. The total is `added` plus `not_added`. When every finding is `already_there`, it says No new comments. The reason shown is the `why` of the first `not_added` finding. When `comment` is `null`, it says nothing about adding.

If you changed the text when you added it, save the new text in `body`.

## Versions

- `version` is a whole number. It goes up only when an old reader would get something wrong: a field is added that cannot be left out, or a field or word is removed or changes its meaning.
- A file with a newer version is left out: “This review was saved by a newer version. Update the extension to see it.”
- The number in the hidden mark is separate. Every version stays recognised.

## Examples

`format/examples/valid/` has the smallest review, a running one, one with everything, one with no conventions set up and one with a list of conventions. `format/examples/invalid/` has nine common mistakes, and `expected.json` says what is wrong with each.
