# Notes for the reviewer

Paste the block into **Test instructions** in the dashboard.

```text
No account with us is needed. You need a GitHub account.

Without any extra software:
1. Install. A tab opens: press "Agree and turn on".
2. Open a pull request you can comment on (one in a test repository of your own is best), then the "Files changed" tab.
3. Add a line comment and press "Start a review". The comment stays pending.
4. Under the comment, press "Set status" and choose "Ready". The progress bar above the files counts it, and the arrows beside the bar move between comments.
5. Open the comment's three dots and choose "Add private note". The note stays in the browser.
6. Press the "Copy prompt" icon. It only puts text on the clipboard.
7. Submit the review with GitHub's own button. The status menu then has "Open", "Addressed" and "Resolved". "Addressed" stays in the browser. "Resolved" presses GitHub's own "Resolve conversation" button, and happens only when you choose it.
8. Click the toolbar icon to open the side panel: unfinished reviews and your inbox.

Some features need a helper that you install yourself: counting the comments to address on your own pull request, the full list of viewed files, reply drafts and checking changes with AI. When a pull request opens, it reads comments, which conversations are resolved, and the changed files with your "Viewed" marks, using your GitHub command line sign-in. It changes something on GitHub only when you press a button for it, such as "Reply".
It runs on macOS or Linux, with Python 3 and the GitHub command line tool. This route also needs Git and Node 22.13 or later:
1. Run "gh auth login".
2. git clone https://github.com/codebycarlos/better-code-review && cd better-code-review && ./install
   Use the store copy of the extension. You do not need to load the copy that ./install writes.
3. In the extension's Preferences, under "Helper", press "Allow the helper".
No AI account is needed to test the AI buttons: providers/example/README.md connects a sample program that gives made-up answers.
```

Once a release has the helper download, replace the `git clone` step with **Download the helper** in Preferences and the
command it shows. That route needs no Git or Node.
