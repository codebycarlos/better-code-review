# Codex sample

**Not tried yet.** Nobody has run this against real Codex. It is tested only with a stand-in program.

A sample provider with one job: an AI review by the Codex command line. Findings go to the AI review page, and
nothing is added to GitHub.

**The buttons on GitHub do not use this yet.** No AI review button asks a connected provider yet, and this
sample offers no other job.

**Codex may be able to read other files on your computer during a review.** It runs in an empty folder with its
command tool and web search turned off, but a read-only sandbox does not stop reading. A hostile pull request
could try to get file contents into a finding, so read findings before you copy them anywhere.

Your code goes to OpenAI and uses your Codex plan.

## Set up

Load Better Code Review unpacked, as the [Quick start](../../README.md#quick-start) says. You also need Google Chrome on macOS or Linux, Python 3.9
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

## Add a convention

Put one `.md` file per convention in `~/.local/share/better-code-review/codex/conventions`.
The first line is the title:

```markdown
# Dates carry a time zone

Store and send times with their zone.
```

## Settings

In `~/.local/share/better-code-review/codex/config.json`: `model`, `codex` (the full path of the program)
and `review_minutes` (45).

## Tests

```
python3 tests/test_codex.py
```
