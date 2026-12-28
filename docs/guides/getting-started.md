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

There is no Chrome Web Store listing yet, so for now you install from the code. This installs the helper too. You need macOS or Linux, Python 3, [Node](https://nodejs.org) 22.13 or newer, and the [GitHub command line tool](https://cli.github.com) signed in with `gh auth login`.

1. Get the code and run the installer:

   ```sh
   git clone https://github.com/codebycarlos/better-code-review.git
   cd better-code-review
   ./install
   ```

2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose `~/Downloads/pr-review-extension`.
4. On the page that opens, read what the extension reads and press **Agree and turn on**. Until then it does nothing on GitHub. If you closed the page, press **Read and turn on** in the side panel.
5. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.

To use another folder, set `AI_PR_REVIEW_EXTENSION_DIR` before you install. To go without the helper, or on Windows, see the [Quick start](../../README.md#without-the-helper).

## Install the helper

The helper is a small program on your computer that reads GitHub for the extension. It has no AI of its own. Your AI connects separately, through a [provider](../../interface/README.md). `./install` already includes it, so this part is for an extension you got another way. It does not work on Windows yet.

**The download needs a release, and there is none yet.** Until there is, Preferences shows one command that installs from the code with Git instead, with your extension's ID and the AI you chose filled in. Without the AI, it is:

```sh
git clone https://github.com/codebycarlos/better-code-review.git
cd better-code-review
./install --extension-id YOUR_EXTENSION_ID
```

Once there is a release, you need macOS or Linux, Python 3 and the GitHub command line tool, signed in. Chrome does not let an extension install programs, so you run one command yourself:

1. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.
2. Choose your AI: Claude Code, Codex, another AI or none. Then press **Download the helper**.
3. Copy the command Preferences shows and run it in a terminal. It looks like this:

   ```sh
   sh ~/Downloads/better-code-review-helper.sh --ai claude
   ```

   It installs the helper and sets up that AI. Without `--ai`, it asks which one the first time.

4. If you chose an AI, press the link Preferences then shows, and connect it under **Your AI**.

The script checks the files it downloads against the SHA-256 written in it. Preferences notices when the helper answers.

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

- **Claude Code:** choose it, follow the steps shown and press **Connect**. See the [Claude sample](../../providers/claude/README.md).
- **Codex:** choose it, follow the steps shown and press **Connect**. See the [Codex sample](../../providers/codex/README.md). Nobody has tried it with real Codex yet.
- **Any other AI:** choose **Other** and press **Copy prompt**. Paste it into your AI coding tool, which writes the connection, tests it and tells you the name to type. The code runs on your computer, so read it first.

For AI reviews alone, you can use [your own reviewer command](connect-your-own-reviewer.md) instead.

## Update

1. Get the new version and install it:

   ```sh
   git pull
   ./install
   ```

2. On `chrome://extensions`, press **Reload** on Better Code Review. Do not press Remove: that deletes your notes and statuses.
3. Reload any GitHub pages you have open.

If you used the download, Preferences says under **Helper** when the helper needs to catch up. Delete the old download, press **Download the helper** and run the command again. It does not ask about your AI again.

To go back to the version before, run `./install --rollback` and press **Reload** again.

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
