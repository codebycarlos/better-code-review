# Store listing

Paste each part into the dashboard.

## Name

Better Code Review

## Short description

The store takes this from `description` in `extension/manifest.json`, so change it there, not in the dashboard. It can be
up to 132 characters. Today it reads:

> Keep track of GitHub review comments: mark where each one stands, add private notes and copy prompts for your AI tool.

## Long description

```text
Better Code Review adds code review tools to GitHub pull requests.

GitHub holds your review comments until you submit them. This extension helps you check them first, then keep track of the feedback on your own pull requests.

When you review
• Mark each pending comment Needs work or Ready, with a warning before you submit
• See how many comments are ready, and step through them
• See what changed since your review
• With the helper: track every file you have viewed, and the conversations that need another look
• With an AI: run an AI review, or improve the wording of a comment

When you respond to a review
• Copy a prompt that asks your coding tool to address one comment, or all of them
• Mark a conversation Addressed, which is private to you, or Resolved, which everyone sees on GitHub
• With the helper: see how many comments are left to address, and step through them
• With the helper and an AI: draft replies for you to check and send

Both
• Keep private notes that stay in your browser
• See your unfinished pull requests and your GitHub inbox in the side panel
• Hide GitHub Copilot buttons (on by default, you can switch it off)
• With an AI: ask about a comment

The helper is optional
Unless a line above says otherwise, you only need the extension. The helper is a small free program that reads GitHub for the extension. You install it yourself with one command in a terminal. It needs macOS or Linux, Python 3 and the GitHub command line tool (gh).

AI is optional
Nothing uses AI until you connect a program on your own computer, such as Claude Code or Codex. Your own AI plan pays for it.

Your data
The extension has no server, no analytics and no adverts. It reads nothing until you agree. It never presses GitHub's save, send or submit buttons for you. It resolves a conversation only when you choose Resolved.

This is an independent project, not made or endorsed by GitHub.
```

The helper lines are only true once a release has the helper download. Check that **Download the helper** in Preferences
works before you submit.

## Other fields

| Field | Value |
|---|---|
| Category | Developer Tools |
| Language | English (United Kingdom) |
| Mature content | No |
| Homepage URL | https://github.com/codebycarlos/better-code-review |
| Support URL | https://github.com/codebycarlos/better-code-review/issues |

## Single purpose

```text
Helps people do code review on GitHub pull requests: keep track of their review comments, check and annotate them before submitting, and answer feedback.
```

## Images

| Dashboard field | File in `images/` |
|---|---|
| Store icon | `icon-128.png` |
| Screenshots, in this order | `screenshot-1-progress.png`, `screenshot-2-copy-prompt.png`, `screenshot-3-side-panel.png`, `screenshot-4-preferences.png` |
| Small promo tile | `promo-tile-440x280.png` |

`npm run store:images` retakes the screenshots and the tile from the built extension, headless, on made-up pull requests.
Screenshot 3 puts two captures side by side: the page and the side panel. Chrome's side panel cannot be captured with
the page in headless mode.
