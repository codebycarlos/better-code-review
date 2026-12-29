# Claude Code

Runs Better Code Review's AI features with Claude Code. Every job uses your Claude usage.

## Set up

1. [Install the helper](../../../docs/guides/getting-started.md#install-the-helper). It includes this adapter.
2. Install [Claude Code](https://code.claude.com) and sign in. You also need `gh` signed in.
3. In Preferences, open **Add more (optional)**, then **Your AI**, and press **Connect** for Claude Code.

Install the helper again if your `PATH` or `CLAUDE_CONFIG_DIR` changes.

## Reviews

Claude sees the change, its title and description, your instructions, your conventions and the findings you deleted from earlier reviews. It gets no repository, tests or tools. A review adds comments to your pending review and never submits it.

## Conventions

A review reads `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` from the top of the pull request's base branch.

To add your own, put `.md` files in `~/.local/share/better-code-review/claude/conventions`, one convention per file. Subfolders count and `README.md` does not. Copy a [sample](conventions), or write one:

```markdown
# Dates carry a time zone

Store and send times with their zone.
```

A finding or summary that copies six words in a row from your own conventions is left out. Rewording is not caught, so read comments before you submit them.

## Change a skill

See [SKILLS.md](SKILLS.md).

## Settings

In `~/.local/share/better-code-review/claude/config.json`: `model` (`sonnet`), `effort` (`low`) and `review_minutes` (45).

## Uninstall

Uninstalling the helper keeps your conventions and saved reviews. Delete `~/.local/share/better-code-review/claude` to remove them.

## Tests

From the top of the repository, at no cost:

```
python3 helper/adapters/claude/tests/test_plugin.py
```
