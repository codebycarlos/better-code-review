# Privacy

## What stays on your computer

| What | Where |
|---|---|
| Statuses, private notes and other work on comments | `~/.local/share/ai-pr-review/` |
| AI reviews | `~/.local/share/ai-pr-review/reviews/` |
| Walkthroughs | `~/.local/share/ai-pr-review/` |
| Backups made by `./install`. It keeps the newest two | `~/.local/share/ai-pr-review/` |
| Your settings, such as the review prompt | Chrome's storage for this extension |
| How to start your AI | `~/.config/ai-pr-review/commands.json` |

AI suggestions for a comment are kept for 24 hours, and reply drafts saved from a session for 7 days. When a comment is gone from GitHub, your note and status for it are deleted after 30 days.

These files can hold private code and names. Look before you share them.

## Nothing is measured

The extension has no analytics and sends no usage reports.

## What goes to GitHub

The extension reads pull requests and comments with your own GitHub sign-in, through `gh`.

It changes your comments only when you press a button, such as **Update comment**, **Reply** or **Delete**. An AI reviewer that you start can add comments to your pending review. Nothing submits your review for you. The extension never adds, restores or removes a comment by itself.

A comment added by an AI reviewer can end with a hidden mark. GitHub does not show it, but anyone who reads the source of a posted comment can see it. It holds ids, not your notes.

## What goes to an AI

Nothing, until you use a button that needs AI. Then the extension starts the command **you** set up, and gives it the text it needs. The extension does not choose the AI. Where the text goes, how long it is kept and what you pay depend on that command. Read its privacy terms.

- An AI review runs your reviewer in your clone, so it can read the code there.
- **Ask AI** adds code from your clone to the question.
- **Improve with AI** and reply drafts send [How your comments should sound](settings.md#how-your-comments-should-sound).
- **Create walkthrough with AI** sends the title, the description, the commit titles and the changed code. It also sends the ticket points, if an AI review reported them.

The command uses whatever account is signed in to that program. The extension never chooses, shows or stores one. You can [turn each feature off](settings.md#ai-features).

**Copy prompt** sends nothing. It puts text on your clipboard, including your private note for that comment.

## The page and your computer

A GitHub page cannot make the helper run a command of its choosing. The commands come from your own file, not from the page.
