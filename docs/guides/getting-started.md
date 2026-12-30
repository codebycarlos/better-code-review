# Getting started

You need Google Chrome. GitHub Enterprise is not supported. The optional [helper](#install-the-helper) also needs macOS or Linux, and the [GitHub CLI](https://cli.github.com), installed and signed in.

## Install

1. Install Better Code Review from the [Chrome Web Store](../../README.md#install).
2. On the page that opens, press **Agree and turn on**. If you closed the page, press **Read and turn on** in the side panel.

## Try it

Start with **Copy prompt**. It needs no setup.

1. On a pull request, open **Files changed**.
2. Write a comment and choose **Start a review**.
3. On a comment, press the copy button beside the emoji button, choose **Edit**, and paste into your AI coding tool.
4. Press the status button, which starts as **Draft**, to mark the comment.
5. In the row at the top, use the arrows to move between your comments.
6. Submit your review with GitHub's own button.

Next, read [Checking comments](checking-comments.md). If the pull request is yours, read [Replying](replying.md).

## Add more later (optional)

![What you get with the extension, then with the helper, then with the helper and your agent.](../images/what-you-need.svg)

| Add | To get |
|---|---|
| The [helper](#install-the-helper) | Counts of comments to address, submitted conversations and every file in the progress bar |
| The helper and [an agent](#connect-an-agent-adapter) | Agent reviews, editing, fixes, reply drafts and checking changes |

## Install the helper

The helper runs on macOS and Linux only. The extension without it works anywhere Chrome does.

You need the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

1. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.
2. Choose your agent: Claude Code, another agent or none.
3. Press **Copy command** and run the command in a terminal. It downloads this version of the helper, checks the download against its SHA-256 and installs it.
4. If you chose an agent, [connect it](#connect-an-agent-adapter).

An agent can do step 3 for you. Paste it the command you copied, after this:

```text
Run this to install the Better Code Review helper, then tell me what it printed.
```

The installer asks no questions. Sign in with `gh auth login` yourself first.

## Connect an agent adapter

In Preferences, under **Your agent adapter**:

- **[Claude Code](../../helper/adapters/claude/README.md):** choose it and press **Connect**.
- **Any other agent:** choose **Other**, press **Copy prompt** and paste it into your AI coding tool. It writes an adapter and tells you the name to type. The code runs on your computer, so read it first.

## Tools for the agent you work in

Installing the helper also connects Claude Code, if you have it. If you add it later, run the install command again. See [Work with your agent](work-with-your-agent.md) for what it can then do.

For another agent, add a local (stdio) MCP server. Its command is the full path to `.local/share/ai-pr-review/helper/<version>/launcher` in your home folder (not `~`), and its argument is `mcp`. Change the path after each helper update.

## Update

Chrome updates the extension. When Preferences says the helper needs an update, copy the command it shows and run it again.

## Uninstall

1. Removing the extension [deletes your statuses and drafts](settings.md#your-data).
2. If you have the helper, run `curl -fsSL https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review-helper.sh | sh -s -- --uninstall`.
3. Remove the extension on `chrome://extensions`.

Your agent reviews, settings, your own adapters and the log stay on your computer. See [Remove the helper](helper.md#remove-the-helper).
