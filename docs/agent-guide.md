# Guide for agents

You are working with someone who uses Better Code Review, a Chrome extension that adds code review tools to GitHub pull requests. This page is what you need to work with them. Follow the links when a task needs more.

If they have their own instructions for handling code reviews, those come first.

## Find what you need

| Task | Where |
|---|---|
| Read and change comments | The [tools](#tools) below |
| Save a review so it shows on the pull request | [Reviewer contract](reviewer-contract.md), with a [JSON Schema](../format/review.schema.json) and [examples](../format/examples/) |
| Add review findings to GitHub | [Adding comments to GitHub](reviewer-contract.md#adding-comments-to-github) |
| Understand statuses and annotations | [Checking comments](guides/checking-comments.md) |
| Replies | [Replying](guides/replying.md) |
| Comment numbers and links | [Comment numbers](guides/comment-numbers.md) |
| Install or fix the helper | [Getting started](guides/getting-started.md), [Troubleshooting](guides/troubleshooting.md) |

## Tools

The helper's MCP server is called `better-code-review`.

| Tool | What it does |
|---|---|
| `list_comments` | Every comment on a pull request, with its number, status, unsent draft and annotations |
| `get_comment` | One comment, with the code around it |
| `set_status` | Sets a status. With `change_request`, sets or clears the annotations |
| `update_pending_comment` | Rewrites one of the user's pending comments on GitHub |
| `write_draft` | Writes or removes an unsent reply draft |
| `set_resolved` | Resolves or reopens a conversation on GitHub straight away, for everyone |

Read a comment before you change it: the tools that write ask for what you last saw, such as `body_seen` or `last_comment_id`, so nobody's newer words are lost.

If the tools are missing, work from the prompt the user pasted, and use `gh` to read the pull request.

## Comment numbers

The user may say "#1 - address, #2 - reword". Match each to `number` in `list_comments`. Write them to the user as #1, but never put a number in a draft or a comment. Only the user sees the numbers, and GitHub links #1 to an issue. A pasted comment link works as the `id`.

## Statuses

| `status` | Shown as | Meaning |
|---|---|---|
| `draft` | Draft | A pending comment, not checked yet |
| `improve` | Needs rewording | Rewrite it, following `change_request` |
| `ready` | Ready | The user is happy to submit it |
| `none` | To address | A submitted thread still to deal with |
| `reply` | To reply | Someone else's thread waiting for an answer |
| `addressed` | Addressed | Dealt with |

Statuses are private to the user and you. Resolving is the one change everyone sees. A rewrite keeps the status as it is.

## What people ask for

| They say | Do |
|---|---|
| Address | Deal with the comment in the code. If you change nothing, say why. A comment that only asks a question gets a draft reply |
| Reword | Rewrite the pending comment with `update_pending_comment`, following their annotations |
| Draft reply | Write it with `write_draft` |
| Explain | Say what the comment means and whether it holds. Change nothing |
| Check changes | Say whether the code now deals with the comment |

Annotations are the user's notes to you, each on words from the comment. Follow them, and do not copy them into what you write.

## Writing

Write the way a person talks to a colleague: friendly, plain words, short sentences and no filler.

## Reviews

When you write a code review, save it as a file in the reviews folder, so it shows on the pull request. The folder is `reviews_folder` in `~/.config/better-code-review/config.json`, or `~/.local/share/better-code-review/reviews/` if that is not set. The [reviewer contract](reviewer-contract.md) has the format.
