# Work with your agent

## Without the helper

Mark a pending comment **Needs work** and say [what should change](checking-comments.md#say-what-should-change). Then press [**Copy prompt**](checking-comments.md#copy-prompt) and paste it into your coding tool.

## With the helper

The helper includes an MCP server, so your agent can work on your comments directly. Anything you can do to your comments in the extension, your agent can do too. [Install the helper](getting-started.md#install-the-helper) and it connects Claude Code and Codex for you. For another agent, see [Tools for your AI agent](getting-started.md#tools-for-your-ai-agent).

Then ask for what you want, with the pull request's link. For example:

> Rewrite my comments marked Needs work on this pull request, following my notes.

A rewrite leaves the comment's status as it is.

## What it can do

| Tool | What it does |
|---|---|
| `list_comments` | Reads every comment on a pull request, with its status, unsent draft and your **What should change?** note |
| `get_comment` | Reads one comment, with the code around it |
| `set_status` | Sets a status, which only you and your agent see. Can also set or clear your **What should change?** note |
| `update_pending_comment` | Rewrites one of your own pending comments on GitHub. Its status stays as it is |
| `write_draft` | Writes or removes an unsent reply draft |
| `set_resolved` | Resolves or reopens a conversation on GitHub straight away, for everyone |

## What it cannot do

It cannot submit a review, send a reply, start an AI review or change your settings. The only comments it can rewrite are your own pending ones, which nobody else sees until you submit.

What your agent reads goes to its AI company. See [Privacy](privacy.md).
