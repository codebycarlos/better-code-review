# Notes for the reviewer

Paste the block into **Test instructions** in the dashboard.

```text
You need only a GitHub account.

Without any extra software:
1. Install. A tab opens: press "Agree and turn on".
2. Open a pull request you can comment on, ideally in your own test repository, then the "Files changed" tab.
3. Add a line comment and press "Start a review". The comment stays pending.
4. Under the comment, press "Set status" and choose "Ready". The progress bar above the files counts it, and the arrows beside the bar move between comments.
5. Press the "Copy prompt" icon. It puts text on the clipboard.
6. Submit the review with GitHub's own button. The status menu then has "Open", "Addressed" and "Resolved". "Addressed" stays in the browser. "Resolved" presses GitHub's own "Resolve conversation" button.
7. Click the toolbar icon to open the side panel: unfinished reviews and your inbox.

Some features need a helper that you install yourself: counting the comments to address on your own pull request, jumping to any file you haven't viewed, reply drafts and checking changes with AI. When a pull request opens, it reads comments, which conversations are resolved, and the changed files with your "Viewed" marks, using your GitHub command line sign-in. It changes something on GitHub only when you press a button for it, such as "Reply", or when an AI agent you connected resolves or reopens a conversation, or rewrites one of your pending comments.
It runs on macOS or Linux, with Python 3 and the GitHub command line tool. This route also needs Git and Node 22.13 or later:
1. Run "gh auth login".
2. In the extension's Preferences, under "Helper", press "Allow the helper".
3. Copy the command shown there and run it in a terminal.
No AI account is needed to test the AI buttons: interface/example/README.md connects a sample adapter that gives made-up answers.
```

Once the release for the submitted version is published, Preferences shows one `curl` command instead of the `git clone` one.
Replace step 3's extra requirements with that: it needs no Git or Node.
