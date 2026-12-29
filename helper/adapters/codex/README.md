# Codex

Runs Better Code Review's AI features with the Codex command line. Your code goes to OpenAI and uses your Codex plan.

**Untried with the real program.** It is tested only with a stand-in.

**Codex may be able to read other files on your computer.** It runs in an empty folder with its command tool and web search turned off, but its read-only sandbox does not stop reading. A hostile pull request could try to get file contents into an answer or a pending comment, so read them before you send or submit anything.

## Set up

1. [Install the helper](../../../docs/guides/getting-started.md#install-the-helper). It includes this adapter.
2. Install the Codex command line and sign in with `codex login`. You also need `gh` signed in.
3. In Preferences, open **Add more (optional)**, then **Your AI**, and press **Connect** for Codex.

Install the helper again if your `PATH` or `CODEX_HOME` changes. Uninstalling it keeps your conventions and reviews in `~/.local/share/better-code-review/codex`.

A review adds comments to your pending review and never submits it.

## Conventions

These work [as they do for Claude Code](../claude/README.md#conventions), but your own go in `~/.local/share/better-code-review/codex/conventions`.

## Change a prompt

Change the files in [prompts](prompts) in a clone of this repository, then run `./install` from it. An update replaces the installed copy.

## Settings

In `~/.local/share/better-code-review/codex/config.json`: `model` (`gpt-6-luna`), `effort` (`low`), `codex` (the full path of the program) and `review_minutes` (45).

## Tests

From the top of the repository, at no cost:

```
python3 helper/adapters/codex/tests/test_codex.py
```
