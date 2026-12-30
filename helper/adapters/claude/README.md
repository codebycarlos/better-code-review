# Claude Code

Runs Better Code Review's AI features with Claude Code. Every job uses your Claude usage.

## Set up

1. [Install the helper](../../../docs/guides/getting-started.md#install-the-helper). It includes this adapter.
2. Install [Claude Code](https://code.claude.com) and sign in. You also need `gh` signed in.
3. In Preferences, open **AI adapter (optional)** and press **Connect** for Claude Code.

Install the helper again if your `PATH` or `CLAUDE_CONFIG_DIR` changes.

## Reviews

Claude gets your review request and runs as you set it up, with your plugins, skills, model and permissions, in auto permission mode. It isn't told where your local copy of the repository is. The adapter turns what it finds into comments on your pending review and never submits it.

Stop ends Claude and everything it started. A background program that moved to its own process group and lost its parent is not found, and keeps running. A run whose process died shows as failed.

## Address

One run changes the code for all the comments, in your own copy of the repository, which Claude finds. It reports each result and commit as it goes. Nothing limits how long it takes.

The other jobs run with your own setup too.

## Permissions

Every job runs `claude -p --permission-mode auto`. Nobody is there to approve a prompt, so what auto mode refuses is shown as the run's error. Commit and push can still be refused or fail: allow what your work needs in `permissions.allow`.

## Prompts

This adapter has none. It sends the ones in [Preferences](../../../docs/guides/settings.md#prompts), and you can change them all.

## Uninstall

Uninstalling the helper keeps your saved reviews. Delete `~/.local/share/better-code-review/claude` to remove them.

## Tests

From the top of the repository, at no cost:

```
npm run test:helper
```
