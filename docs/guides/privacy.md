# Privacy

Last updated 30 December 2026.

Better Code Review has no server, analytics or adverts. We do not receive your data. The helper and agents are optional.

Nothing is read on GitHub until you press **Agree and turn on** after install.

## What it reads

On the github.com pull requests you open: comments, usernames, code and your own username, to show your progress and tools. It does not read passwords, tokens or cookies.

## What stays on your computer

| What | Where | How long |
|---|---|---|
| Statuses, the number of the latest comment you had seen when you marked a thread **Addressed**, unsent drafts, annotations, the statuses of summary points, whether the progress bar shows files or comments, and settings, including your prompts | Chrome's storage for this extension | Until you remove it |
| For each pull request with something unfinished: its repository, number, title, your pending comments' count and ids, and your GitHub login, for the [side panel](side-panel.md) | Chrome's storage for this extension | Until you remove it |
| What you agreed to, and when | Chrome's storage for this extension | Until you remove it |
| Your inbox: each pull request's repository, number, title, author and why it is listed | Chrome's memory for this extension | Until you close Chrome or reload the extension |
| The last read of your 10 latest pull requests, if you use the helper: comments, their authors and files | Chrome's memory for this extension | Until you close Chrome or reload the extension |

Only if you add the helper or an agent:

| What | Where | How long |
|---|---|---|
| Explanations and the answers from **Check changes** | Chrome's storage for this extension, and `~/.local/share/better-code-review/helper.db` | Until you dismiss or delete them |
| A copy of your statuses, drafts and annotations, [comment numbers](comment-numbers.md), and a log of what your agent changed, with the old text | `~/.local/share/better-code-review/helper.db` | Until you delete them |
| What each **Address** and agent review run was asked and what came of it, and where your copies of a repository are | `~/.local/share/better-code-review/helper.db` | Until you delete them |
| Agent reviews | `~/.local/share/better-code-review/reviews/`, or the reviews folder you set | Until you delete them |
| The [helper's log](helper.md#the-log): requests and errors, never comment text, prompts, code or tokens | `~/.local/state/ai-pr-review/helper.log` | Starts again at 1 MB, keeping one older file |

## What goes to GitHub

- The side panel asks `github.com/pulls/inbox` for the pull requests that need you, with your browser's GitHub sign-in: when you open it, come back to it after two minutes or press **Refresh**.
- A comment changes only when you press a button such as **Update comment**, **Reply** or **Delete**, or an agent button, or when an agent you connected rewrites one of your pending comments. **Reword** saves the new text to your pending comment, and **Draft reply** saves a pending reply, as soon as your agent answers. An agent review adds comments to your pending review. **Address** changes code in your copy of the repository, commits it and pushes it. Your agent runs with your own permissions.
- Choosing **Resolved** as a status presses GitHub's own **Resolve conversation** button, and everyone can see it. Choosing **To address** or **Addressed** on a resolved thread unresolves it. Other statuses are not sent to GitHub.
- Comments added by an agent review can end with a mark that holds ids. It shows only in the comment's source.
- **Report a bug** opens a GitHub form filled in with the extension version, Chrome version, operating system and the names of failed checks. Nothing is posted until you submit it.

### If you add the helper

- **Open in editor** looks at the names and git remotes of the folders in your home folder. That stays on your computer.
- If the helper is missing or out of date, opening Preferences asks GitHub whether this version has a download, without your sign-in.
- When you open a pull request, the helper asks GitHub for its comments, facts, and files with your Viewed marks, using your `gh` sign-in, without a press. The side panel also asks `gh` whether you are signed in.
- Your statuses, drafts and annotations are copied to the helper on your computer, where an agent you connect to it can read and change them. What the agent reads goes to its AI company.
- An agent you connect can also resolve or reopen a conversation itself.

## What goes to your agent

Nothing from your comments or code, until you connect an agent and press an agent button. The text then goes to your agent, which may send it to an AI company, under that company's privacy terms and prices. Other people wrote some of this text, so check that you may share it.

Without a press, a connected adapter is asked what it can do and, if it runs agent reviews, for its saved ones when you open a pull request. That request holds the pull request's address.

![When you press Reword, the extension sends your comment to the helper, which starts your agent on your account. The new wording is saved to your pending comment, and you can undo it.](../images/improve-with-ai.svg)

| Button | What it sends |
|---|---|
| Run agent review | Your review prompt and the pull request's address |
| Reword, Explain, Draft reply, Check changes, Address | The pull request's address, the [prompt](settings.md#prompts) for the job, and the comment with its thread, usernames, file, lines, the changed lines around it and your annotations |

Your agent runs as you set it up, so what else it reads and sends depends on your settings.

You can disconnect your agent under **Your agent adapter**.

**Copy prompt** only copies text.

## Deleting your data

Removing the extension on `chrome://extensions` deletes what Chrome holds for it. **Delete all data** in Preferences also deletes what the helper keeps, including its log, and the reviews in the default reviews folder. A reviews folder you set yourself is left alone.

To delete everything by hand, delete `~/.local/share/ai-pr-review/`, `~/.local/state/ai-pr-review/`, `~/.config/better-code-review/`, `~/.config/ai-pr-review/` (where earlier versions kept your preferences), your own reviews folder if you set one and, once the helper is uninstalled, `~/.local/share/better-code-review/`.

## Who receives data

GitHub, the agent you connect and whatever AI company it uses. Nobody else.

## Limited Use

Better Code Review's use of information follows the [Chrome Web Store User Data Policy](https://developer.chrome.com/docs/webstore/program-policies/user-data-faq), including the [Limited Use requirements](https://developer.chrome.com/docs/webstore/program-policies/limited-use).

- It is not sold or transferred to advertisers or data brokers.
- It is not used for adverts, to decide creditworthiness or for lending.
- It is used only for the review features described here. We do not read it.

## Contact

Open an issue on [GitHub](https://github.com/codebycarlos/better-code-review/issues). Do not put private code in it.
