# Claude sample

A sample provider that runs Better Code Review's AI jobs with Claude on your own computer. Copy it and change it:
it is one folder, with its own helper program and skills.

**Improve with AI**, **Ask AI**, **Draft reply with AI**, **Check changes with AI** and **Create walkthrough with AI** use this connection.
The last three also need the installer's helper. AI review needs it for the GitHub ids of its comments.

A walkthrough reads up to 270,000 characters of diff, and 45,000 of one file. The extension names what was not read.

The review is deliberately small. Claude sees the change, its title and description, your instructions and your
conventions. It gets no repository, tests or tools.

## Set up

Load Better Code Review unpacked, as the [Quick start](../../README.md#quick-start) says. You also need macOS or Linux, Python 3.8 or later,
[Claude Code](https://code.claude.com), and `gh` signed in.

In Claude Code:

```
/plugin marketplace add codebycarlos/better-code-review
/plugin install better-code-review@better-code-review
/better-code-review:setup YOUR_EXTENSION_ID
```

In Preferences, open **AI (optional)**, then **Your AI**. Choose **Claude Code** to see these commands with your
extension ID filled in. After setup, press **Connect**, allow what Chrome asks, then reload your pull request page. This
is all Improve with AI and Ask AI need: you do not need `./install`.

Setup remembers your `PATH` and Claude account. Run it again if either changes.

You can also type `/better-code-review:review` and a pull request's address in Claude Code. After 2 minutes
Claude Code moves the review to the background and tells you when it ends, so keep that session open. With
`claude -p`, a background review is stopped after 10 minutes.

Every AI job uses your Claude usage. A review adds comments to your pending review and never submits it.

## Add a convention

Conventions live in `~/.local/share/better-code-review/claude/conventions`, one per file. The first setup puts
five there. Updates never touch them, so edit or delete any you like.

For example, `dates-carry-a-time-zone.md`:

```markdown
# Dates carry a time zone

Store and send times with their zone. A time without one means something different on each computer.
```

The first line is the title. A review comment names the convention it rests on.

## Change a skill

Each skill is in `skills/`. Change your own copy of this folder, because an update replaces the installed one.
[SKILLS.md](SKILLS.md) says what each skill gets and gives back. The wire format is in
[INTERFACE.md](../../interface/INTERFACE.md).

To make your own, copy this folder, then:

1. Change `PROVIDER_ID` in `helper/common.py`. This sets the host name and data folder.
2. Change `name` in `.claude-plugin/plugin.json`.
3. Run `claude --plugin-dir path/to/your/copy`, then its setup command. In Preferences, under **Your AI**, connect using your `PROVIDER_ID`.

## Settings

In `~/.local/share/better-code-review/claude/config.json`: `model` (`sonnet`), `effort` (`low`) and `review_minutes` (45).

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
