# Getting started

You need Google Chrome. GitHub Enterprise is not supported.

## Install

1. Install Better Code Review from the [Chrome Web Store](../../README.md#quick-start).
2. On the page that opens, press **Agree and turn on**. If you closed the page, press **Read and turn on** in the side panel.

## Try it

1. On a pull request, open **Files changed**.
2. Write a comment and choose **Start a review**.
3. At the end of the thread, find the **Copy prompt** icon and **Set status**. The three dots have **Add private note**.
4. In the row at the top, use the arrows to move between your comments.
5. Submit your review with GitHub's own button.

Next, read [Checking comments](checking-comments.md). If the pull request is yours, read [Replying](replying.md).

## Add more later (optional)

![What you get with the extension, then with the helper, then with the helper and your AI.](../images/what-you-need.svg)

| Add | To get |
|---|---|
| The [helper](#install-the-helper) | Counts of comments to address, conversations that need another look and every file in the progress bar |
| The helper and [an AI](#connect-an-ai) | AI reviews, better wording, answers about a comment, reply drafts and Check changes with AI |

## Install the helper

You need macOS or Linux, Python 3 and the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

1. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.
2. Choose your AI: Claude Code, Codex, another AI or none. Then press **Download the helper**.
3. Copy the command Preferences shows and run it in a terminal.
4. If you chose an AI, [connect it](#connect-an-ai).

If there is no download for your version, Preferences shows a command that installs from the code.

## Connect an AI

In Preferences, under **Your AI**:

- **[Claude Code](../../helper/adapters/claude/README.md):** choose it and press **Connect**.
- **[Codex](../../helper/adapters/codex/README.md):** read its page first, then choose it and press **Connect**. It is untested with real Codex.
- **Any other AI:** choose **Other**, press **Copy prompt** and paste it into your AI coding tool. It writes an adapter and tells you the name to type. The code runs on your computer, so read it first.

For AI reviews alone, you can use [your own reviewer command](connect-your-own-reviewer.md) instead.

## Tools for your AI agent

Installing the helper also connects Claude Code and Codex, if you have them. If you add one later, run the install command again. Your agent can then read your comments, statuses, private notes and drafts, set a status, write a note or draft, and resolve or reopen a conversation on GitHub.

For another agent, add a local (stdio) MCP server. Its command is the full path to `.local/share/ai-pr-review/helper/<version>/launcher` in your home folder (not `~`), and its argument is `mcp`. Change the path after each helper update.

## Update

Chrome updates the extension. When Preferences says the helper needs an update, delete the old download, press **Download the helper** and run the command again.

If you installed the helper from a clone, run `git pull`, then the command Preferences shows.

If you installed the extension from a clone too, `./install --rollback` puts back the previous version of both.

## Uninstall

1. [Export your notes and statuses](settings.md#your-data) if you want to keep them. They go when you remove the extension.
2. If you have the helper, run `sh ~/Downloads/better-code-review-helper.sh --uninstall`, or `./install --uninstall` in a clone.
3. Remove the extension on `chrome://extensions`.

Your AI reviews, comments and backups stay in `~/.local/share/ai-pr-review`, and your reviewer command in `~/.config/ai-pr-review`.
