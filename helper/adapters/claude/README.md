# Claude Code

Optional: use Claude Code for Better Code Review's AI features, such as improving a comment or running a review. The extension and the helper work without it. This adapter comes with the helper, so there is nothing more to download from us.

The review is deliberately small. Claude sees the change, its title and description, your instructions and your
conventions. It gets no repository, tests or tools.

## Set up

1. Install the helper, as [Getting started](../../../docs/guides/getting-started.md#install-the-helper) says.
2. Install [Claude Code](https://code.claude.com) and sign in. You also need `gh` signed in.
3. In Preferences, open **AI (optional)**, then **Your AI**, and press **Connect** for Claude Code.

The helper remembers your `PATH` and `CLAUDE_CONFIG_DIR` from when you installed it. Install it again if either changes.

Every AI job uses your Claude usage. A review adds comments to your pending review and never submits it.

## Conventions

A review reads `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` from the top of the pull request's base branch. There is
nothing to set up.

To add your own, put `.md` files in `~/.local/share/better-code-review/claude/conventions`, one convention per
file. Subfolders count and `README.md` does not. For example, `dates-carry-a-time-zone.md`:

```markdown
# Dates carry a time zone

Store and send times with their zone. A time without one means something different on each computer.
```

The first line is the title. Claude is told never to quote these, and a finding or summary that copies six words
in a row from one is left out. That check does not catch rewording, so read comments before you submit them.
Sample conventions are in [conventions](conventions) if you want to copy any.

## Change a skill

Each skill is in `skills/`. [SKILLS.md](SKILLS.md) says what each one gets and gives back. An update replaces the
installed copy, so change the skills in a clone of this repository and run `./install` from it.

## Settings

In `~/.local/share/better-code-review/claude/config.json`: `model` (`sonnet`), `effort` (`low`) and `review_minutes` (45).

## Uninstall

Uninstall the helper. Your conventions and saved reviews stay in `~/.local/share/better-code-review/claude`. Delete that
folder to remove them.

## Tests

```
python3 tests/test_plugin.py
```

They use a fake `claude` and `gh`, so they cost nothing.
