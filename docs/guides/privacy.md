# Privacy

Last updated 30 December 2026.

Better Code Review has no server, analytics or adverts. We do not receive your data. The helper and agents are optional.

Until you press **Agree and turn on** after install, it reads no comments or code.

## What it reads

On pull requests you open: comments, usernames, code and your own username. On every github.com page: button labels, to hide Copilot. The extension does not read passwords, tokens or cookies. The helper asks `gh` for its token only to check that you are signed in, and does not keep it.

## What stays on your computer

| What | Where | How long |
|---|---|---|
| Statuses, annotations, settings and prompts, the latest comment you had seen when you marked a thread **Addressed** or **To reply**, and what you agreed to, and when | Chrome's storage for this extension | Until you remove the extension or delete all data |
| For each pull request with something unfinished: its repository, number, title, your pending comments' count and ids, and your GitHub login, for the [side panel](side-panel.md) | Chrome's storage for this extension | Until a visit finds nothing unfinished, or you delete all data. Removing a card only hides it |
| Your inbox: each pull request's repository, number, title, author and why it is listed | Chrome's memory for this extension | Until you close Chrome or reload the extension |
| The last read of your 10 latest pull requests, if you use the helper: comments, their authors and files | Chrome's memory for this extension | Until you close Chrome or reload the extension |
| The layout of the Files changed bar | Chrome's storage for github.com | Until you clear github.com's site data |

Only if you add the helper or an agent:

| What | Where | How long |
|---|---|---|
| Explanations and the answers from **Check changes** | Chrome's storage for this extension | Until you dismiss or delete them |
| Recent agent answers | Chrome's memory for this extension | Until you close Chrome or reload the extension |
| Your statuses, annotations and [comment numbers](comment-numbers.md); what your agent changed, with the old text; your pending comments and checks as last read; what each **Address** and agent review run was asked, and each **Address** result; where your copies of a repository are | `~/.local/share/better-code-review/helper.db` | Until you delete them |
| Logs of Claude Code runs | `~/.local/share/better-code-review/claude/` | Until you delete them |
| Agent reviews | `~/.local/share/better-code-review/reviews/`, or the reviews folder you set | Until you delete them |
| The [helper's log](helper.md#the-log): requests, errors and your adapter's error messages. The helper does not add comment text, prompts, code or tokens | `~/.local/state/ai-pr-review/helper.log` | Starts again at 1 MB, keeping one older file |
| The [extension's log](helper.md#the-log): what you clicked in the extension, what it then did, and errors. The extension does not add comment text, prompts, code or tokens | `~/.local/state/ai-pr-review/extension.log` | Starts again at 1 MB, keeping one older file |

## What goes to GitHub

- The side panel asks `github.com/pulls/inbox` for the pull requests that need you, with your browser's GitHub sign-in: when you open it, come back to it after two minutes or press **Refresh**.
- A comment changes only when you press a button for it, or when an agent you connected rewrites one of your pending comments. **Edit** and **Draft reply** save to GitHub as pending as soon as your agent answers. An agent review adds pending comments. **Address** changes code in your copy of the repository, then commits and pushes it. Your agent runs with your own permissions and settings, which decide what else it reads and sends.
- Choosing **Resolved** as a status presses GitHub's own **Resolve conversation** button, and everyone can see it. Choosing **To address** or **Addressed** on a resolved thread unresolves it. Other statuses are not sent to GitHub.
- Agent review comments can end with a hidden mark that holds ids, visible only in the comment's source.
- **Report a bug** opens a GitHub form filled in with the extension version, Chrome version, operating system and the names of failed checks. Nothing is posted until you submit it.

### If you add the helper

- **Open in editor** looks, when you press it, at the names and git remotes of the folders in your home folder. That stays on your computer.
- If the helper is missing or out of date, opening Preferences asks GitHub whether this version has a download, without your sign-in.
- When you open a pull request, the helper asks GitHub for its comments, facts, and files with your Viewed marks, using your `gh` sign-in, without a press. The side panel also asks `gh` whether you are signed in.
- Installing the helper also adds it to Claude Code, if you have it. Claude Code, or any agent you add it to, can then read a pull request's comments with your statuses and annotations, and change them, without a press in the extension. It can also resolve or reopen a conversation. What it reads goes to its AI company.

## What goes to your agent

The agent buttons send nothing until you connect an adapter and press one. The text then goes to your agent, which may send it to an AI company under that company's terms and prices. Other people wrote some of it, so check that you may share it.

Without a press, a connected adapter is asked what it can do and, if it runs agent reviews, for its saved ones when you open a pull request. That request holds the pull request's address.

| Button | What it sends |
|---|---|
| Run agent review | Your review prompt, the pull request's address and, for a later review, the last reviewed commit |
| Edit, Explain, Draft reply, Check changes, Address | The pull request's address and latest commit, the [prompt](settings.md#prompts) for the job, and the comment with its thread, usernames, file, lines, the changed lines around it and your annotations |

You can disconnect your agent under **Your agent adapter**.

## Deleting your data

Removing the extension on `chrome://extensions` deletes what Chrome holds for it. **Delete all data** in Preferences also deletes what the helper keeps, including its log, and the reviews in the default reviews folder. A reviews folder you set yourself is left alone. Neither clears the bar layout kept for github.com.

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
