# Work with your agent

## Without the helper

Say [what should change](checking-comments.md#say-what-should-change) with annotations on a pending comment. Then [copy a prompt](checking-comments.md#run-or-copy-a-prompt) and paste it into your coding tool.

## With the helper

The helper includes an MCP server, so your agent can work on your comments directly. Anything you can do with the extension's UI, your agent can also do. [Install the helper](getting-started.md#install-the-helper) and it connects Claude Code for you. For another agent, see [Tools for the agent you work in](getting-started.md#tools-for-the-agent-you-work-in).

Then ask for what you want, with the pull request's link. For example:

> Rewrite my comments marked Needs rewording on this pull request, following my annotations.

A rewrite leaves the comment's status as it is.

Every comment has a number in its header, so you can also go through them one by one:

> #1 - address, #2 - reword, #3 - draft a reply saying we'll do it later

For a single comment, you can copy its link with the button on its **Comment #2** label and paste that instead:

> Address https://github.com/octocat/hello-world/pull/42#discussion_r1234567890

See [Comment numbers and links](comment-numbers.md) for more examples.

Every prompt and the MCP server point your agent to the [guide for agents](../agent-guide.md).

## What it can do

| Tool | What it does |
|---|---|
| `list_comments` | Reads every comment on a pull request, with its status, unsent draft and your annotations |
| `get_comment` | Reads one comment, with the code around it |
| `set_status` | Sets a status, which only you and your agent see. Can also set or clear your annotations |
| `update_pending_comment` | Rewrites one of your own pending comments on GitHub. Its status stays as it is |
| `write_draft` | Writes or removes an unsent reply draft |
| `set_resolved` | Resolves or reopens a conversation on GitHub straight away, for everyone |
