# Getting started

You need:

- macOS or Linux
- Google Chrome
- Python 3
- the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`

It works on github.com, not GitHub Enterprise.

An AI is optional. You can add one later. Until you connect one under **Your AI** in Preferences, GitHub's pages show nothing about AI, apart from AI reviews already saved and the helper's own AI commands, if you set them up.

## Install

There are two routes. If you added the extension from the Chrome Web Store, take [the store route](#install-from-the-chrome-web-store). Otherwise take [the unpacked route](#install-unpacked).

### Install from the Chrome Web Store

The extension works without anything else for statuses, private notes and Copy prompt. AI reviews, replies and walkthroughs also need the **helper**, a small program that talks to GitHub and runs your AI. It works on macOS and Linux, not yet on Windows.

1. Agree and turn on, on the page that opens.
2. Open Preferences. Under **Helper**, press **Allow the helper** and allow what Chrome asks.
3. Press **Download the helper**. You get `better-code-review-helper.sh` from the release that matches your extension.
4. Run the command Preferences shows, in a terminal:

   ```sh
   sh ~/Downloads/better-code-review-helper.sh
   ```

   For a copy of the extension with another ID, the command shown ends with `--extension-id` and that ID.

The script downloads the helper's files from the same release, checks them against the SHA-256 written in it, installs the helper and removes what it downloaded. Preferences notices when the helper answers. There is nothing to load on `chrome://extensions`, and you do not need Git or Node.

### Install unpacked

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

The installer puts the extension in that folder. It also installs a small **helper** program, which talks to GitHub and runs your AI, and adds the `ai-pr-review` command to `~/.local/bin`.

To use another folder, set `AI_PR_REVIEW_EXTENSION_DIR` before you install.

## Try it

1. On a pull request, open **Files changed**.
2. Write a comment and choose **Start a review**.
3. At the end of the thread, beside **Resolve conversation**, find **Copy prompt** and **Set status**. Each thread has one set. The three dots have **Add private note**.
4. Submit your review with GitHub's own button.

Next, read [Checking comments](checking-comments.md). If the pull request is yours, read [Replying](replying.md).

## Add an AI reviewer

For Improve with AI, Ask AI, reply drafts, Check changes with AI and walkthroughs, connect an AI under **Your AI** in Preferences. For Claude, follow the
[Claude sample](../../providers/claude/README.md).

Reply drafts, Check changes with AI and walkthroughs also need the installer. AI reviews use the AI you connect in
Preferences, or your own [reviewer command](connect-your-own-reviewer.md).

## Update

Chrome updates the extension from the store by itself. When the helper needs to catch up, Preferences says so under **Helper**. Delete the old download, press **Download the helper** and run the command again.

For an unpacked extension:

1. Get the new version and install it:

   ```sh
   git pull
   ./install
   ```

2. On `chrome://extensions`, press **Reload** on Better Code Review. Do not press Remove: that deletes your notes and statuses.
3. Reload any GitHub pages you have open.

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

Both remove the helper and the earlier copies kept for going back. Your AI reviews, comments and backups stay in `~/.local/share/ai-pr-review`, and your reviewer command in `~/.config/ai-pr-review`. Then remove the extension on `chrome://extensions`. Your notes and statuses go with it, so [export them](settings.md#your-data) first if you want them.
