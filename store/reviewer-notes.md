# Notes for the reviewer

Paste the block into **Test instructions** in the dashboard.

```text
No account with us is needed. You need a GitHub account.

Without any extra software:
1. Install. A tab opens: press "Agree and turn on".
2. Open a pull request you can comment on (one in a test repository of your own is best), then the "Files changed" tab.
3. Add a line comment and press "Start a review". The comment stays pending.
4. A progress bar counts pending comments. Use "Set status" on the comment, then the three dots, "Add private note".
5. Use "Copy prompt". It only puts text on the clipboard.
6. Click the toolbar icon to open the side panel: unfinished reviews and your inbox.

The AI features and some GitHub data need a helper, on macOS or Linux only, with Google Chrome, Python 3, Node 22.13 or later and the GitHub command line tool:
1. Run "gh auth login".
2. git clone https://github.com/codebycarlos/better-code-review && cd better-code-review && ./install
   Use the store copy of the extension. You do not need to load the copy that ./install writes.
3. In the extension's Preferences, under "Helper", press "Allow the helper".
No AI account is needed to test the AI buttons: providers/example/README.md connects a sample program that gives made-up answers.
```
