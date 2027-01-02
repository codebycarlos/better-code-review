# Claude Code

Runs Better Code Review's agent buttons with Claude Code. Each press uses your Claude usage.

## Set up

1. [Install the helper](../../../docs/guides/getting-started.md#install-the-helper). It includes this adapter.
2. Install [Claude Code](https://code.claude.com) and sign in. You also need `gh` signed in.
3. In Preferences, go to **Your agent adapter** and press **Connect** for Claude Code.

Install the helper again if your `PATH` or `CLAUDE_CONFIG_DIR` changes.

## Reviews

Claude gets your review request and runs with your plugins, skills, model and permissions. It isn't told where your local copy of the repository is. What it finds is added to your pending review.

Stop ends Claude and everything it started. A program that has detached itself into the background may keep running. A run whose process died shows as failed.

## Address

One run changes the code for all the comments, in your own copy of the repository, which Claude finds. It reports each result and commit as it goes. Nothing limits how long it takes.

## Permissions

Every job runs `claude -p --permission-mode auto`. Nobody is there to approve a prompt. If auto mode refuses something, Address shows it as an error. The other jobs show it only if Claude could not finish. Commit and push can still be refused or fail: allow what your work needs in `permissions.allow`. If a review cannot read the pull request, add `"Bash(gh pr view:*)"` and `"Bash(gh pr diff:*)"` there, in `~/.claude/settings.json`.

## Prompts

It sends the prompts in [Preferences](../../../docs/guides/settings.md#prompts), which you can change. It adds only the commit to start after, when you review new commits, and how to report progress during Address.

## Uninstall

Uninstalling the helper keeps your saved reviews, in `~/.local/share/better-code-review/reviews` unless you set another folder. This adapter's logs are in `~/.local/share/better-code-review/claude`. Delete either to remove it.
