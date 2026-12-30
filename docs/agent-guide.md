# Guide for agents

You are working with someone who uses Better Code Review, a Chrome extension that adds code review tools to GitHub pull requests.

If they have their own instructions for handling code reviews, those come first.

## Find what you need

| Task | Where |
|---|---|
| Read and change comments | The [tools](#tools) below |
| Add review findings to GitHub | [Adding comments to GitHub](reviewer-contract.md#adding-comments-to-github) |
| Understand statuses and annotations | [Checking comments](guides/checking-comments.md) |
| Replies | [Replying](guides/replying.md) |
| Comment numbers and links | [Comment numbers](guides/comment-numbers.md) |
| Install or fix the helper | [Getting started](guides/getting-started.md), [Troubleshooting](guides/troubleshooting.md) |

## Tools

The helper's MCP server is called `better-code-review`.

| Tool | What it does |
|---|---|
| `list_comments` | The comments on a pull request, with number, status and annotations. Leaves out review summaries and any comment after the first 100 in a conversation |
| `get_comment` | One comment, with the code around it |
| `set_status` | Sets a status. With `change_request`, sets or clears the annotations |
| `update_pending_comment` | Rewrites one of the user's pending comments on GitHub |
| `set_resolved` | Resolves or reopens a conversation on GitHub |

Read a comment before you change it: the tools that write ask for what you last saw, such as `body_seen` or `last_comment_id`, so nobody's newer words are lost.

If the tools are missing, work from the prompt the user pasted, and use `gh` to read the pull request.

## Comment numbers

The user may say "#1 - address, #2 - edit". Match each to `number` in `list_comments`. Write them to the user as #1, but never put a number in a reply or a comment. Only the user sees the numbers, and GitHub links #1 to an issue. A pasted comment link works as the `id`.

## Statuses

| `status` | Shown as | Meaning |
|---|---|---|
| `draft` | Draft | A pending comment, not checked yet |
| `improve` | Needs editing | Rewrite it, following `change_request` |
| `ready` | Ready | The user is happy to submit it |
| `none` | To address | A submitted thread still to deal with |
| `reply` | To reply | Someone else's thread waiting for an answer |
| `addressed` | Addressed | Dealt with |
| `resolved` | Resolved | Read only. Change it with `set_resolved` |

A submitted conversation has one status. When someone replies after it was marked `addressed`, it reads `none` with `new_reply`.

Statuses are private to the user and you. Of these tools, only `set_resolved` changes something everyone can see. A rewrite keeps the status.

## What people ask for

| They say | Do |
|---|---|
| Address | Deal with the comment in the code. If you change nothing, say why. A comment that only asks a question gets a pending reply, which the user sends by submitting their review. Then commit and push |
| Edit | Rewrite the pending comment with `update_pending_comment`, following their annotations |
| Draft reply | Write a reply and save it as a pending reply on the thread. Never post it |
| Explain | Say what the comment means and whether it holds. Change nothing |
| Check changes | Say whether the code now deals with the comment |

Annotations are the user's notes to you, each on words from the comment. Follow them, and do not copy them into what you write.

## Writing

Write the way a person talks to a colleague: friendly, plain words, short sentences and no filler.

## Reviews

Save a code review as a file in the reviews folder, so it shows on the pull request: `reviews_folder` in `~/.config/better-code-review/config.json`, or `~/.local/share/better-code-review/reviews/`. Format: [reviewer contract](reviewer-contract.md), with a [JSON Schema](../format/review.schema.json) and [examples](../format/examples/).
