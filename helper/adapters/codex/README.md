# Codex

Optional: use Codex for Better Code Review's AI features. The extension and the helper work without it.

**Untried with the real program.** Nobody has run this against real Codex. It is tested only with a stand-in, so the
first real run may show something to change.

The adapter that runs every AI job with the Codex command line. It is part of the Better Code Review Helper.

A review adds comments to your pending review and never submits it.

**Codex may be able to read other files on your computer.** It runs in an empty folder with its command tool and web
search turned off, but a read-only sandbox does not stop reading. A hostile pull request could try to get file contents
into an answer or a pending comment, so read them before you send or submit anything.

Your code goes to OpenAI and uses your Codex plan.

## Set up

1. Install the helper, as [Getting started](../../../docs/guides/getting-started.md#install-the-helper) says.
2. Install the Codex command line and sign in with `codex login`. You also need `gh` signed in.
3. In Preferences, open **AI (optional)**, then **Your AI**, and press **Connect** for Codex.

Install the helper again if your `PATH` or `CODEX_HOME` changes. Uninstalling the helper keeps your conventions and
reviews in `~/.local/share/better-code-review/codex`.

## Conventions

A review reads `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` from the top of the pull request's base branch. To add your
own, put `.md` files in `~/.local/share/better-code-review/codex/conventions`, one per file. Subfolders count and
`README.md` does not. The first line is the title:

```markdown
# Dates carry a time zone

Store and send times with their zone.
```

A finding or summary that copies six words in a row from your own conventions is left out. That check does not
catch rewording.

## Change a prompt

Each job's prompt is a file in [prompts](prompts). An update replaces the installed copy, so change them in a clone of
this repository and run `./install` from it.

## Settings

In `~/.local/share/better-code-review/codex/config.json`: `model`, `codex` (the full path of the program)
and `review_minutes` (45).

## Tests

```
python3 tests/test_codex.py
```

They use a fake `codex` and `gh`, so they cost nothing.
