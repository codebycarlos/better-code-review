# The helper

The helper is a small program on your computer that the extension starts for what a web page cannot do, such as reading your saved reviews and running your agent adapter. It needs [`gh`](https://cli.github.com), signed in with `gh auth login`.

To install it, see [Install the helper](getting-started.md#install-the-helper).

## Folders

| What | Where |
|---|---|
| The program | `~/.local/share/ai-pr-review/helper/<version>/` |
| Agent reviews | `~/.local/share/better-code-review/reviews/`, unless you set another reviews folder |
| What the helper keeps, such as statuses, drafts and comment numbers | `~/.local/share/better-code-review/helper.db` |
| The log | `~/.local/state/ai-pr-review/helper.log` |

In Preferences, under **Helper**, you can [set your own reviews folder](settings.md#helper) and **Open logs**. You cannot change the folder while a review runs.

## Reviews

The helper watches each review it starts, and shows it as running, failed or stopped. Each review is one JSON file in the reviews folder. A tool of your own can save one there, as the [reviewer contract](../reviewer-contract.md) describes.

## The log

The log holds one line for each request: the time, the version, the request, the pull request, how long it took and whether it failed. It can also hold where in the program an error happened, and what your agent adapter said went wrong. It does not hold comment text, prompts, code or tokens. Only you can read it, and it starts again at 1 MB, keeping one older file.

## Troubleshooting

| Problem | What to do |
|---|---|
| The helper is not installed. | Follow [the install steps](getting-started.md#install-the-helper), then restart Chrome |
| The helper is set up for a different copy of this extension. | Run the command that Preferences shows under **Helper** |
| This needs a newer helper. | [Update](getting-started.md#update) the helper |
| GitHub is not signed in | Run `gh auth login` in a terminal |
| An agent review is running. Wait for it to finish, or stop it. | Press **Stop** on the agent review row, or wait |
| Claude is signed out. | Run `claude` in a terminal and type `/login` |
| Something else fails | Read the log |

## Remove the helper

```sh
curl -fsSL https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review-helper.sh | sh -s -- --uninstall
```

This keeps your reviews, settings, your own adapters and the log. **Delete all data** in Preferences deletes what the helper keeps, including the log, so use it before you remove the helper. It leaves a reviews folder of your own as it is. To delete everything by hand, see [Privacy](privacy.md).
