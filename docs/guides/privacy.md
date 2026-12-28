# Privacy

Last updated 28 December 2026.

Better Code Review has no server of its own, no analytics and no adverts. We do not receive your data.

The helper and AI are optional. Without them, the extension uses only Chrome and GitHub, and nothing is sent to an AI.

Nothing is read on GitHub until you press **Agree and turn on** on the page that opens after install.

## What it reads

On the github.com pull requests you open, it reads comments, usernames, code and your own username. It uses them to show your progress and tools on the page. It does not read passwords, tokens or cookies.

## What stays on your computer

| What | Where | How long |
|---|---|---|
| Statuses, the number of the latest comment you had seen when you marked a thread **Addressed**, private notes, unsent drafts, whether the progress bar tracks files or comments, and settings, including the folders of your repositories | Chrome's storage for this extension | Until you remove it |
| For each pull request with something unfinished: its repository, number, title, your pending comment count and your GitHub login, for the [side panel](side-panel.md) | Chrome's storage for this extension | Until you remove it |
| What you agreed to, and when | Chrome's storage for this extension | Until you remove it |
| Your inbox, for each pull request its repository, number, title, author and why it is listed | Chrome's memory for this extension | Until you close Chrome |
| The last read of each pull request you opened: its comments, their authors and files, so a revisit draws at once | Chrome's memory for this extension | Until you close Chrome or reload the extension |

Only if you add the helper or an AI:

| What | Where | How long |
|---|---|---|
| The answer and reason from **Check changes with AI** | Chrome's storage for this extension | Until you remove it |
| AI reviews | `~/.local/share/ai-pr-review/reviews/` | Until you delete them |
| AI suggestions for comments, and two backups made by `./install` | `~/.local/share/ai-pr-review/` | See below |
| Your preferences, including the folders of your repositories, when you use the helper | `~/.config/ai-pr-review/settings.json` | Until you delete it |
| How to start your AI | `~/.config/ai-pr-review/commands.json` | Until you delete it |

An AI suggestion older than 24 hours is deleted the next time an AI job starts or is read. If you stop using AI, the old files stay until you delete them.

**Export data** writes your statuses, notes, drafts and settings, including folder paths, to a file that is not encrypted.

## What goes to GitHub

- The inbox in the [side panel](side-panel.md) asks `github.com/pulls/inbox` for the pull requests that need you, with your browser's GitHub sign-in. It asks when you open the panel, when you come back to it after two minutes and when you press **Refresh**. The answer goes nowhere else.
- A comment changes only when you press a button such as **Update comment**, **Reply** or **Delete**. An AI review adds comments to your pending review. Only you can submit it.
- Choosing **Resolved** as a status presses GitHub's own **Resolve conversation** button, and everyone can see it. Choosing **Open** or **Addressed** on a resolved thread unresolves it. Other statuses are not sent to GitHub.
- Comments added by an AI review can end with a hidden mark that holds ids. GitHub does not show it, but it is in the comment's source.
- **Report a bug** opens a GitHub form with the extension version, Chrome version, operating system and the names of failed checks already filled in. Nothing is posted until you submit it.

### If you add the helper

- If the helper is missing or out of date, opening Preferences asks GitHub whether this version has a download, without your sign-in.
- If you set up the helper: when you open a pull request, it asks GitHub for its comments, facts, and files with your Viewed marks, using your `gh` sign-in. This happens without a press. The side panel also asks `gh` whether you are signed in.
- If you set up the helper, your statuses, notes and drafts are also copied to `~/.local/share/ai-pr-review/shared/` on your computer, where an AI agent you connect to the helper can read and change them. What that agent reads goes to its AI company.
- An AI agent you connect can also resolve or reopen a conversation itself.

## What goes to an AI

No text from your comments or code, until you connect a program and press an AI button. The text then goes to the program you chose, which may send it to an AI company. That company's privacy terms and prices apply. Other people wrote some of this text, so check that you are allowed to share it.

A program you connected is also contacted without a press. It is asked what it can do. If it makes AI reviews, it is asked for its saved ones when you open a pull request. That request holds the pull request's address, and the folder of your clone if you set one.

![When you press Improve with AI, the extension sends your comment to the helper, which starts your AI on your account. The suggestion comes back and you decide whether to use it.](../images/improve-with-ai.svg)

| Button | What it sends |
|---|---|
| Run AI review | Your prompt, the pull request's address and the folder of your clone. Only your own review command runs in your clone and can read the code there. The Claude Code and Codex adapters do not: they read the title, description and changed code with `gh` |
| Ask AI | The comment and its replies with usernames, your question, the file path, the changes and code around the line as GitHub has them, and the comment's convention |
| Improve with AI | The comment, what you type in the request box and [how your comments should sound](settings.md#how-your-comments-should-sound) |
| Draft reply with AI, Check changes with AI | The thread with usernames and the pull request's address. The Claude adapter then reads the changes and commits with `gh`. Draft reply also sends the notes you typed in the reply box and how your comments should sound. With the helper's AI command, both send the code and commit messages too |

You can [turn off](settings.md#ai-features) every one except AI review, and disconnect your AI under **Your AI**.

**Copy prompt** only copies text. It includes your private note on that comment.

## Deleting your data

Removing the extension on `chrome://extensions` deletes what Chrome holds for it. To delete what the helper saved, delete `~/.local/share/ai-pr-review/` and `~/.config/ai-pr-review/`.

## Who receives data

GitHub, the program you connect and whatever AI company that program uses. Nobody else.

## Limited Use

Better Code Review's use of information follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the [Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use).

- Your data goes only to GitHub and the AI program you choose, which may send it to its AI company.
- It is not sold or transferred to advertisers or data brokers.
- It is not used for adverts, to decide creditworthiness or for lending.
- It is used only for the review features described here. We do not read it.

## Contact

Open an issue on [GitHub](https://github.com/codebycarlos/better-code-review/issues). Do not put private code in it.

Better Code Review is an independent project. It is not made or endorsed by GitHub. GitHub is a trademark of GitHub, Inc.
