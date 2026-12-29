# Claude Code

Runs Better Code Review's AI features with Claude Code. Every job uses your Claude usage.

## Set up

1. [Install the helper](../../../docs/guides/getting-started.md#install-the-helper). It includes this adapter.
2. Install [Claude Code](https://code.claude.com) and sign in. You also need `gh` signed in.
3. In Preferences, open **Add more (optional)**, then **Your AI**, and press **Connect** for Claude Code.

Install the helper again if your `PATH` or `CLAUDE_CONFIG_DIR` changes.

## Reviews

Claude gets your review request and runs as you set it up, with your plugins, skills, model and permissions. It isn't told where your local copy of the repository is. The adapter turns what it finds into comments on your pending review and never submits it.

Nobody is there to approve a prompt, so allow what your review needs, at least reading the pull request: `"Bash(gh pr view:*)"` and `"Bash(gh pr diff:*)"` in `permissions.allow`.

The other jobs run with no tools, on the comments and changed code they are given.

## Prompts

This adapter has none. It sends the ones in [Preferences](../../../docs/guides/settings.md#prompts), and you can change them all.

## Settings

In `~/.local/share/better-code-review/claude/config.json`: `review_minutes` (45).

## Uninstall

Uninstalling the helper keeps your saved reviews. Delete `~/.local/share/better-code-review/claude` to remove them.

## Tests

From the top of the repository, at no cost:

```
python3 helper/adapters/claude/tests/test_claude.py
```
