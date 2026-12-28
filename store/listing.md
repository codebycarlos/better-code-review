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

GitHub holds your review comments until you submit them. This extension helps you check them first, keep track of the pull requests you have not finished, and reply to feedback on your own.

What you can do
• See how many comments are pending, and step through them
• Mark each comment Ready or Needs work, with a warning before you submit
• Keep private notes that stay in your browser
• Copy a prompt about a comment, to use in your own tool
• See unfinished reviews and your GitHub inbox in the side panel
• Hide GitHub Copilot buttons (on by default, you can switch it off)

AI is optional
You do not need AI to use the extension. If you connect a program on your own computer, you can ask it to improve a comment, draft a reply or review a pull request. This needs a free helper that runs on macOS or Linux with Python 3 and the GitHub command line tool (gh).

Your data
The extension has no server, no analytics and no adverts. It reads nothing until you agree. It never presses GitHub's save, send or submit buttons for you.

This is an independent project, not made or endorsed by GitHub.
```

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
