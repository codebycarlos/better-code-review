# Work with your agent

## Without the helper

[Add annotations](checking-comments.md#say-what-should-change) to a comment, then [copy a prompt](checking-comments.md#run-or-copy-a-prompt) into your coding tool.

## With the helper

The helper gives your agent tools to read and change your comments. [Install the helper](getting-started.md#install-the-helper) and it connects Claude Code for you, if you have it. Other agents need [one more step](getting-started.md#tools-for-the-agent-you-work-in).

Then ask for what you want, with the pull request's link. For example:

> Rewrite my comments marked Needs editing on this pull request, following my annotations.

You can also name comments by [number or link](comment-numbers.md):

> #1 - address, #2 - edit, #3 - draft a reply saying we'll do it later

## What it can do

- Read every comment, with its status, your annotations and the code around it
- Set statuses and annotations
- Rewrite your pending comments. Their status stays the same
- Write reply drafts for you to send
- Resolve or reopen conversations on GitHub, which everyone sees at once
