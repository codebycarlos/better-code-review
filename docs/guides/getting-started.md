# Getting started

You need Google Chrome. GitHub Enterprise is not supported.

## Install

1. Install Better Code Review from the [Chrome Web Store](../../README.md#install).
2. On the page that opens, press **Agree and turn on**. If you closed the page, press **Read and turn on** in the side panel.

## Try it

Start with **Copy prompt**. It needs no setup.

1. On a pull request, open **Files changed**.
2. Write a comment and choose **Start a review**.
3. On a comment, press the copy button beside the emoji button, choose **Edit**, and paste it into your coding agent.
4. Press the status button, which starts as **Draft**, to mark the comment.
5. In the row at the top, use the arrows to move between your comments.
6. Submit your review with GitHub's own button.

Next, read [Checking comments](checking-comments.md). If the pull request is yours, read [Replying](replying.md).

## Add more later (optional)

![What you get with the extension, then with the helper, then with the helper and your agent.](../images/what-you-need.svg)

## Install the helper

The helper runs on macOS and Linux. First install the [GitHub CLI](https://cli.github.com) and sign in with `gh auth login`.

1. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.
2. Choose your agent adapter, or none.
3. Press **Copy command** and run it in a terminal. It downloads the helper, checks the download and installs it. Preferences notices when it is done.
4. If you chose an agent, [connect it](#connect-an-agent-adapter).

Your agent can run the command for you.

## Connect an agent adapter

In Preferences, under **Your agent adapter**:

- **[The adapter that comes with the helper](../../helper/adapters/claude/README.md):** choose it and press **Connect**.
- **Any other agent:** choose **Other**, press **Copy prompt** and paste it into your agent, which writes an adapter. Read the code, because it runs on your computer. Then type the adapter's name and press **Connect**.

## Tools for the agent you work in

Installing the helper also connects your agent, if it is a supported one. If you install the agent later, run the install command again. See [Work with your agent](work-with-your-agent.md) for what it can then do.

For another agent, add a local (stdio) MCP server. Its command is the full path to `.local/share/ai-pr-review/helper/<version>/launcher` in your home folder (not `~`), and its argument is `mcp`. Change the path after each helper update.

## Update

Chrome updates the extension. When Preferences says the helper needs an update, copy the command it shows and run it again.

## Uninstall

1. To delete your data too, press **Delete all data** in Preferences first. See [Your data](settings.md#your-data).
2. If you have the helper, [remove it](helper.md#remove-the-helper).
3. Remove the extension on `chrome://extensions`.
