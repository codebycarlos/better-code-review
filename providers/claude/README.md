# Claude sample

This is a sample. It runs the AI buttons of Better Code Review with Claude on your own computer.
Copy it and change it. It is one folder, with its own helper program and skills.

The review is deliberately small: Claude sees the change, and nothing else. No repository, no tests, no tools of its own.

## Quick start

You need macOS or Linux, Python 3.8 or later, [Claude Code](https://code.claude.com), and `gh` signed in.

In Claude Code:

```
/plugin install better-code-review --marketplace codebycarlos/better-code-review
/better-code-review:setup YOUR_EXTENSION_ID
```

The extension shows its ID in Preferences. After setup, open the extension's Preferences, open **Your AI**, type or
pick `Claude` and press **Connect**. Allow what Chrome asks, then reload your pull request page. This is all Improve with
AI and Ask AI need: you do not need `./install`.

Setup remembers your `PATH` and Claude account. Run it again if either changes.

You can also type `/better-code-review:review` and a pull request's address in Claude Code. After 2 minutes
Claude Code moves the review to the background and tells you when it ends. Keep that session open. With
`claude -p`, it is stopped after 10 minutes in the background.

The AI buttons use your Claude usage. A review adds comments to your pending review. It never submits it.

## Add a convention

Your conventions are in `~/.local/share/better-code-review/claude/conventions`, one file each.
Setup puts five there the first time. Updates never touch them. Edit or delete any of them.

For example, `dates-carry-a-time-zone.md`:

```markdown
# Dates carry a time zone

Store and send times with their zone. A time without one means something different on each computer.
```

The first line is the title. A review comment names the convention it rests on.

## Change a skill

Each skill is a file in `skills/`. Change your own copy of this folder: an update replaces the installed one.
[SKILLS.md](SKILLS.md) says what each skill gets and gives back. The wire format is in
[INTERFACE.md](../../interface/INTERFACE.md).

To make your own, copy this folder, then:

1. Change `PROVIDER_ID` in `helper/common.py`. This sets the host name and data folder.
2. Change `name` in `.claude-plugin/plugin.json`.
3. Run `claude --plugin-dir path/to/your/copy`, then its setup command. Choose your provider in the extension.

## Settings

In `~/.local/share/better-code-review/claude/config.json`: `model` (`sonnet`), `effort` and `review_minutes` (45).

## Uninstall

```
/better-code-review:disconnect
/plugin uninstall better-code-review
```

Your conventions and saved reviews stay in `~/.local/share/better-code-review/claude`. Delete that folder to remove them.

## Tests

```
python3 tests/test_plugin.py
```

They use a fake `claude` and `gh`, so they cost nothing.
