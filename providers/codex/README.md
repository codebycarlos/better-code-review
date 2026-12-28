# Codex sample

**Not tried yet.** Nobody has run this against real Codex. It is tested only with a stand-in program.

A sample provider with one job: an AI review by the Codex command line. The provider adds nothing to GitHub.

**Codex may be able to read other files on your computer during a review.** It runs in an empty folder with its
command tool and web search turned off, but a read-only sandbox does not stop reading. A hostile pull request
could try to get file contents into a finding, so read findings before you copy them anywhere.

Your code goes to OpenAI and uses your Codex plan.

## Set up

Add Better Code Review to Chrome, as the [Quick start](../../README.md#quick-start) says. You also need Google Chrome on macOS or Linux, Python 3.9
or later, the Codex command line signed in (`codex login`), and `gh` signed in. In this folder:

```
python3 setup.py YOUR_EXTENSION_ID
```

Your extension ID is in Preferences, under **Your AI**, once you choose **Other**. After setup, type `Codex` there as the connection name
and press **Connect**. Run setup again after you update this folder, or if your `PATH` or `CODEX_HOME` changes.

## Disconnect

```
python3 setup.py --remove
```

Your conventions and reviews stay in `~/.local/share/better-code-review/codex`.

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

## Settings

In `~/.local/share/better-code-review/codex/config.json`: `model`, `codex` (the full path of the program)
and `review_minutes` (45).

## Tests

```
python3 tests/test_codex.py
```
