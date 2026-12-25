# Privacy

The extension has no analytics and sends no usage reports.

## What stays on your computer

| What | Where |
|---|---|
| Statuses, private notes, unsent drafts and settings | Chrome's storage for this extension |
| For each pull request with something unfinished: its repository, number, title, your pending comment count and your GitHub login, for the [side panel](side-panel.md) | Chrome's storage for this extension |
| Your [inbox](side-panel.md#inbox): for each pull request, its repository, number, title and author | Chrome's memory for this extension, until you close Chrome |
| AI reviews | `~/.local/share/ai-pr-review/reviews/` |
| Walkthroughs, and two backups made by `./install` | `~/.local/share/ai-pr-review/` |
| How to start your AI | `~/.config/ai-pr-review/commands.json` |

AI suggestions for a comment are deleted after 24 hours.

## What goes to GitHub

When you open the side panel, it asks GitHub for your inbox with your browser's sign-in. The list is kept until you close Chrome, and it goes nowhere else.

The extension reads other things about pull requests and comments with your own GitHub sign-in, through `gh`.

It changes a comment only when you press a button such as **Update comment**, **Reply** or **Delete**. An AI review adds comments to your pending review. Only you can submit it.

Comments added by an AI review can end with a hidden mark that holds ids. GitHub does not show it, but it is in the comment's source.

## What goes to an AI

Nothing, until you press an AI button. The text then goes to the command you set up, so its privacy terms and prices apply.

| Button | What it sends |
|---|---|
| Run AI review | Your prompt. The reviewer runs in your clone and can read the code there |
| Ask AI | The comment and its replies, your question and code from your clone |
| Improve with AI | The comment and [how your comments should sound](settings.md#how-your-comments-should-sound) |
| Draft reply with AI, Check with AI | The thread, the code it is about and the commits since |
| Create walkthrough with AI | The title, description, commit titles, changed code and ticket points |

You can [turn off](settings.md#ai-features) every one except AI review.

**Copy prompt** only copies text. It includes your private note on that comment.
