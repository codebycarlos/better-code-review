# The helper

The helper is a small program on your computer. It does what a web page cannot, such as reading your saved reviews and running your agent adapter.

![The extension works on GitHub pages by itself. An optional helper adds more counts and passes requests to your agent. Its MCP server gives your agent tools.](../images/how-it-works.svg)

To install it, see [Install the helper](getting-started.md#install-the-helper).

## Folders

| What | Where |
|---|---|
| The program | `~/.local/share/ai-pr-review/helper/<version>/` |
| Agent reviews | `~/.local/share/better-code-review/reviews/`, unless you set another reviews folder |
| Your reviews folder setting | `~/.config/better-code-review/config.json` |
| What the helper keeps, such as statuses, annotations and comment numbers | `~/.local/share/better-code-review/helper.db` |
| The helper's log | `~/.local/state/ai-pr-review/helper.log` |
| The extension's log (also in the browser console, marked `[bcr]`) | `~/.local/state/ai-pr-review/extension.log` |

Each review is one JSON file. Your own tools can save one there too: see the [reviewer contract](../reviewer-contract.md).

You can [change the reviews folder](settings.md#helper) in Preferences, but not while a review runs.

## The log

The log holds one line for each request: the time, version, request, pull request, how long it took and any error, including what your agent adapter said went wrong. It never holds comment text, prompts, code or tokens. Only you can read it. At 1 MB it starts again, keeping one older file. To read it, press **Open logs** in Preferences, which opens both logs.

The extension writes its own log beside it, `extension.log`: what you clicked, what happened next and any error. The same lines are in the browser console, marked `[bcr]`.

If something fails, see [Troubleshooting](troubleshooting.md#the-helper).

## Remove the helper

```sh
curl -fsSL https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review-helper.sh | sh -s -- --uninstall
```

This keeps your reviews, settings, own adapters and the log. To delete what the helper keeps, press [**Delete all data**](settings.md#your-data) before you remove it. To delete everything by hand, see [Privacy](privacy.md#deleting-your-data).
