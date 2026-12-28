# Getting started

You need Google Chrome. It works on github.com, not GitHub Enterprise.

Two things are optional, and you can add them later:

![What you get with only the extension, with the helper, with your own AI, and with both. The table below says the same.](../images/what-you-need.svg)

| Add | To get |
|---|---|
| Nothing | Statuses, private notes, Copy prompt, the side panel, and progress through your pending comments |
| The [helper](#install-the-helper) | Counts of comments to address, conversations that need another look, and every file in the progress bar |
| [An AI](#connect-an-ai) | Improve with AI, Ask AI and basic AI reviews |
| The helper and an AI | Everything, including reply drafts and Check changes with AI |

The [feature matrix](../feature-matrix.md) has the full list.

Until you connect an AI, GitHub's pages show nothing about AI, apart from **AI is not connected** under **Review tools** while you have a pending comment, AI reviews already saved and the helper's own AI commands, if you set them up.

## Install

1. Install Better Code Review from the [Chrome Web Store](../../README.md#quick-start).
2. On the page that opens, read what the extension reads and press **Agree and turn on**. Until then it does nothing on GitHub. If you closed the page, press **Read and turn on** in the side panel.

## Install the helper

The Better Code Review Helper is a small program on your computer. It reads GitHub for the extension, and passes AI requests to the AI you choose.

The helper is optional. It needs macOS or Linux, Python 3 and the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

Chrome does not let an extension install programs, so you run one command yourself:

1. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.
2. Choose your AI: Claude Code, Codex, another AI or none. Then press **Download the helper**.
3. Copy the command Preferences shows and run it in a terminal. It looks like this:

   ```sh
   sh ~/Downloads/better-code-review-helper.sh
   ```

   It installs the helper. Claude Code and Codex are both included.

4. If you chose an AI, press the link Preferences then shows, and connect it under **Your AI**.

The script checks the files it downloads against the SHA-256 written in it. Preferences notices when the helper answers.

The first release is still a draft, which means there is no download yet. Until it is published, Preferences shows one command that installs from the code with Git instead, with your extension's ID filled in. It also needs [Node](https://nodejs.org) 22.13 or newer:

```sh
git clone https://github.com/codebycarlos/better-code-review.git
cd better-code-review
./install --extension-id YOUR_EXTENSION_ID
```

## Try it

1. On a pull request, open **Files changed**.
2. Write a comment and choose **Start a review**.
3. At the end of the thread, find the **Copy prompt** icon and **Set status**. The three dots have **Add private note**.
4. In the row at the top, use the arrows to move between your comments.
5. Submit your review with GitHub's own button.

Next, read [Checking comments](checking-comments.md). If the pull request is yours, read [Replying](replying.md).

## Connect an AI

Open Preferences, then **Your AI**.

If you chose Claude Code or Codex when you installed the helper, choose it here and press **Connect**. Otherwise:

- **Claude Code:** choose it and press **Connect**. See [Claude Code](../../helper/adapters/claude/README.md).
- **Codex:** choose it and press **Connect**. See [Codex](../../helper/adapters/codex/README.md). Nobody has tried it with real Codex yet.
- **Any other AI:** choose **Other** and press **Copy prompt**. Paste it into your AI coding tool, which writes the connection, tests it and tells you the name to type. The code runs on your computer, so read it first.

For AI reviews alone, you can use [your own reviewer command](connect-your-own-reviewer.md) instead.

## Update

The Chrome Web Store updates the extension by itself. Preferences says under **Helper** when the helper needs to catch up. To catch up, delete the old download, press **Download the helper** and run the command again.

The command does not ask about your AI again.

If you installed the helper from a clone, run `git pull`, then the command Preferences shows.

To go back to the helper you had before, run `./install --rollback` in a clone.

## Uninstall

If you installed with the download:

```sh
sh ~/Downloads/better-code-review-helper.sh --uninstall
```

If you installed from a clone:

```sh
./install --uninstall
```

Both remove the helper and the earlier copies kept for going back. The download also removes the AI connection it set up. Your AI reviews, comments and backups stay in `~/.local/share/ai-pr-review`, and your reviewer command in `~/.config/ai-pr-review`. Then remove the extension on `chrome://extensions`. Your notes and statuses go with it, so [export them](settings.md#your-data) first if you want them.
