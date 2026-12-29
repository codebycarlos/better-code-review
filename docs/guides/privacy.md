# Privacy

Last updated 28 December 2026.

Better Code Review has no server, analytics or adverts. We do not receive your data. The helper and AI are optional.

Nothing is read on GitHub until you press **Agree and turn on** after install.

## What it reads

On the github.com pull requests you open: comments, usernames, code and your own username, to show your progress and tools. It does not read passwords, tokens or cookies.

## What stays on your computer

| What | Where | How long |
|---|---|---|
| Statuses, the number of the latest comment you had seen when you marked a thread **Addressed**, unsent drafts, **What should change?** notes, whether the progress bar shows files or comments, and settings, including the folders of your repositories | Chrome's storage for this extension | Until you remove it |
| For each pull request with something unfinished: its repository, number, title, your pending comments' count and ids, and your GitHub login, for the [side panel](side-panel.md) | Chrome's storage for this extension | Until you remove it |
| What you agreed to, and when | Chrome's storage for this extension | Until you remove it |
| Your inbox: each pull request's repository, number, title, author and why it is listed | Chrome's memory for this extension | Until you close Chrome or reload the extension |
| The last read of your 10 latest pull requests, if you use the helper: comments, their authors and files | Chrome's memory for this extension | Until you close Chrome or reload the extension |

Only if you add the helper or an AI:

| What | Where | How long |
|---|---|---|
| The answer and reason from **Check changes with AI** | Chrome's storage for this extension | Until you remove it |
| AI reviews | `~/.local/share/ai-pr-review/reviews/`, or `~/.local/share/better-code-review/` for the Claude Code and Codex adapters | Until you delete them |
| AI suggestions for comments, and two backups made by `./install` | `~/.local/share/ai-pr-review/` | See below |
| Your preferences, including the folders of your repositories, when you use the helper | `~/.config/ai-pr-review/settings.json` | Until you delete it |
| Records of AI review runs and of replies you sent | `~/.local/state/ai-pr-review/` | Until you delete them. Reply records older than 7 days go when you next reply |
| How to start your AI | `~/.config/ai-pr-review/commands.json` | Until you delete it |

An AI suggestion older than 24 hours is deleted the next time an AI job starts or is read. If you stop using AI, old files stay until you delete them.

The helper also keeps [comment numbers](comment-numbers.md) in `~/.local/share/ai-pr-review/shared/`, in one file for each pull request, until you delete them. The file's name holds the repository and pull request number, and the file holds only comment ids and their numbers.

## What goes to GitHub

- The side panel asks `github.com/pulls/inbox` for the pull requests that need you, with your browser's GitHub sign-in: when you open it, come back to it after two minutes or press **Refresh**.
- A comment changes only when you press a button such as **Update comment**, **Reply** or **Delete**, or when an agent you connected rewrites one of your pending comments. An AI review adds comments to your pending review.
- Choosing **Resolved** as a status presses GitHub's own **Resolve conversation** button, and everyone can see it. Choosing **Open** or **Addressed** on a resolved thread unresolves it. Other statuses are not sent to GitHub.
- Comments added by an AI review can end with a mark that holds ids. It shows only in the comment's source.
- **Report a bug** opens a GitHub form filled in with the extension version, Chrome version, operating system and the names of failed checks. Nothing is posted until you submit it.

### If you add the helper

- If the helper is missing or out of date, opening Preferences asks GitHub whether this version has a download, without your sign-in.
- When you open a pull request, the helper asks GitHub for its comments, facts, and files with your Viewed marks, using your `gh` sign-in, without a press. The side panel also asks `gh` whether you are signed in.
- Your statuses, drafts and **What should change?** notes are copied to `~/.local/share/ai-pr-review/shared/` on your computer, where an AI agent you connect to the helper can read and change them. A log there keeps what the agent changed, with the old text. What the agent reads goes to its AI company.
- An AI agent you connect can also resolve or reopen a conversation itself.

## What goes to an AI

Nothing from your comments or code, until you connect a program and press an AI button. The text then goes to that program, which may send it to an AI company, under that company's privacy terms and prices. Other people wrote some of this text, so check that you may share it.

Without a press, a connected program is asked what it can do and, if it makes AI reviews, for its saved ones when you open a pull request. That request holds the pull request's address, and the folder of your clone if you set one.

![When you press Improve with AI, the extension sends your comment to the helper, which starts your AI on your account. The suggestion comes back and you decide whether to use it. An agent you connect edits pending comments directly.](../images/improve-with-ai.svg)

| Button | What it sends |
|---|---|
| Run AI review | Your prompt, the pull request's address and the folder of your clone. Only your own review command runs in your clone and can read the code there. The Claude Code and Codex adapters do not: they read the title, description and changed code with `gh`, and send the AI your deleted findings from earlier reviews too |
| Ask AI | The comment and its replies with usernames, your question, the file path, the changes and code around the line as GitHub has them, and the comment's convention |
| Improve with AI | The comment, your **What should change?** note, what you type in the request box and [how your comments should sound](settings.md#how-your-comments-should-sound) |
| Draft reply with AI, Check changes with AI | The thread with usernames and the pull request's address. The Claude adapter then reads the changes and commits with `gh`. Draft reply also sends the notes you typed in the reply box and how your comments should sound. With the helper's AI command, both send the code and commit messages too |

You can [turn off](settings.md#ai-features) every one except AI review, and disconnect your AI under **Your AI**.

**Copy prompt** only copies text.

## Deleting your data

Removing the extension on `chrome://extensions` deletes what Chrome holds for it. To delete what the helper and adapters saved, delete `~/.local/share/ai-pr-review/`, `~/.local/state/ai-pr-review/`, `~/.config/ai-pr-review/` and, once the helper is uninstalled, `~/.local/share/better-code-review/`.

## Who receives data

GitHub, the program you connect and whatever AI company that program uses. Nobody else.

## Limited Use

Better Code Review's use of information follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the [Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use).

- It is not sold or transferred to advertisers or data brokers.
- It is not used for adverts, to decide creditworthiness or for lending.
- It is used only for the review features described here. We do not read it.

## Contact

Open an issue on [GitHub](https://github.com/codebycarlos/better-code-review/issues). Do not put private code in it.
