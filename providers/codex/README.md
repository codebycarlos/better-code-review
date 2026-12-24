# Codex sample

**Not tried yet.** Nobody has run this against real Codex. It is tested only with a stand-in program.

It does one thing: **Run AI review**, with the Codex command line. It has no other AI buttons.
The findings show on the AI review page. It adds no comments to GitHub.

**Codex may be able to read other files on your computer during a review.** It runs in an empty folder, read-only,
with its command tool and web search turned off, but a read-only sandbox does not stop reading.
A hostile pull request could try to get file contents into a finding. Read findings before you copy them anywhere.

Your code goes to OpenAI and uses your Codex plan.

## Set up

You need macOS or Linux, Google Chrome, Python 3.9 or later, the Codex command line signed in (`codex login`),
and `gh` signed in. In this folder:

```
python3 setup.py YOUR_EXTENSION_ID
```

The extension shows its ID in Preferences. There, choose Another AI and type `codex`.
Run setup again after you update this folder, or if your `PATH` or `CODEX_HOME` changes.

## Disconnect

```
python3 setup.py --remove
```

Your conventions and reviews stay in `~/.local/share/better-code-review/codex`.

## Add your own conventions

Put one `.md` file for each convention in `~/.local/share/better-code-review/codex/conventions`.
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
