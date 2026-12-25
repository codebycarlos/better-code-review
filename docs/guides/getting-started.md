# Getting started

## Before you start

You need:

- macOS or Linux. The installer does not run on Windows.
- Google Chrome. The installer also sets up Chromium, Edge and Brave if it finds them, and Arc on macOS.
- Python 3
- the [GitHub command line tool](https://cli.github.com), signed in. Run `gh auth login` once.
- pull requests on github.com. GitHub Enterprise addresses are not supported.

An AI is optional. You can add one later. Until you connect one under **Your AI** in Preferences, GitHub's pages show nothing about AI, apart from AI reviews already saved.

## Install

1. Get the code and run the installer:

   ```sh
   git clone https://github.com/codebycarlos/better-code-review.git
   cd better-code-review
   ./install
   ```

2. Open `chrome://extensions` and turn on **Developer mode**.
3. Press **Load unpacked** and choose `~/Downloads/pr-review-extension`. The installer put the extension there. To use another folder, set `AI_PR_REVIEW_EXTENSION_DIR` before you install.
4. Open a pull request on GitHub.

### What the installer does

The extension has two parts. One runs in Chrome. The other is a small **helper** on your computer, which talks to GitHub and runs your AI. Your notes and statuses stay in the browser and need no helper.

The installer:

- stops if an AI review is running
- backs up your saved reviews and comments, and keeps the newest two backups
- installs the helper, then checks that it answers
- puts the extension files in place
- adds the `ai-pr-review` command to `~/.local/bin`. It tells you if that folder is not on your `PATH`.

You can run it again at any time.

## Your first five minutes

1. On a pull request, open **Files changed**.
2. Write a comment and choose **Start a review**. The comment is now pending, so nobody else sees it.
3. Under your comment, find **Copy prompt** and **Set status**.
4. Select the three dots on the comment. You can add a private note there.
5. Submit your review with GitHub's own button when you are ready.

Next, read [Checking comments](checking-comments.md). If the pull request is yours, read [Replying](replying.md).

## Add an AI reviewer

The buttons that need AI appear only when you have connected an AI under **Your AI** and set up a command for them. Preferences shows how. See [Connect your own reviewer](connect-your-own-reviewer.md).

## Update

1. Get the new version and install it:

   ```sh
   git pull
   ./install
   ```

2. Open `chrome://extensions` and press **Reload** on Better Code Review. Do not press Remove.
3. Reload the GitHub pages you have open.

## Go back to the version before

```sh
./install --rollback
```

Then press **Reload** on `chrome://extensions`. This works only if an earlier version was installed.

## Uninstall

```sh
./install --uninstall
```

This removes the helper, the `ai-pr-review` command and the link between Chrome and the helper. It keeps your reviews and comments. Then remove the extension on `chrome://extensions`.

## If something is wrong

See [Troubleshooting](troubleshooting.md).
