# Store listing

Paste each part into the dashboard.

## Name

Better Code Review

## Short description

The store takes this from `description` in `extension/manifest.json`, so change it there, not in the dashboard. It can be
up to 132 characters. Today it reads:

> Keep track of GitHub review comments: mark where each one stands, add private notes and see what changed since your review.

## Long description

```text
Better Code Review adds code review tools to GitHub pull requests.

Mark where each comment stands, keep private notes, and see what is left before you submit. It works as soon as you install it, with no AI and nothing else to set up. You can add more later if you want it.

WHAT YOU GET WHEN YOU INSTALL IT
• Mark each pending comment Needs work or Ready, with a warning before you submit
• See how many comments are ready, and step through them when the page shows them all
• See what changed since your review or a comment, and spot new replies
• Copy a prompt that asks your coding tool to address a comment, or those on the open page
• Mark a conversation Addressed, which is private to you, or Resolved, which everyone sees on GitHub, where GitHub shows its button
• Keep private notes in your browser (the helper also saves a copy in a file)
• Open files in your editor, review in codespace, and export or import your data
• See your unfinished pull requests and your GitHub inbox in the side panel
• Hide GitHub Copilot buttons (on by default, you can switch it off)

IF YOU ADD THE HELPER
• See how many comments are left to address, and step through them
• Find the conversations that need another look
• Track every file you have viewed
• Choose what the progress bar tracks, keep settings in a file and give your AI agent tools for your notes
The helper is a small free program that reads GitHub for the extension. It has no AI of its own. Preferences shows you how to add it. It needs macOS or Linux, Python 3 and the GitHub command line tool (gh).

IF YOU ALSO CONNECT YOUR AI
• Improve the wording of a comment
• Ask about a comment
• Run an AI review, which adds pending comments for you to check
• Draft replies, and check if a comment was addressed
• Review only new commits, see what was checked and insert the summary
AI features need the helper. It works with Claude Code. Codex support is new and untested. You can write an adapter for another AI using our published interface.

WHO PAYS FOR THE AI
You do, through your own subscription or API account. Your AI company's limits, prices and privacy terms apply. We take no payment.

YOUR DATA
The extension has no server, no analytics and no adverts. It reads nothing on GitHub until you agree. When you press an AI button, the text goes to the AI you connected. We never receive it. When you open a pull request, your provider is also asked for its saved reviews, with the pull request's address. Nothing is posted, edited or deleted on GitHub unless you press a button for it, except that an AI agent you connect can resolve or reopen a conversation. Only you can submit a review.

TERMS
This is an independent project, not made or endorsed by GitHub. It comes with no guarantees, and you use it at your own risk. AI features are optional and run through your own AI, which may charge you.
Full terms: https://github.com/codebycarlos/better-code-review/blob/main/TERMS.md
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
| Screenshots, in this order | `screenshot-1-progress.png`, `screenshot-3-copy-prompt.png`, `screenshot-4-side-panel.png`, `screenshot-5-what-you-need.png`, `screenshot-2-how-it-works.png` |
| Small promo tile | `promo-tile-440x280.png` |

`npm run store:images` retakes the screenshots and the tile from the built extension, headless, on made-up pull requests.
Screenshots 2 and 5 are drawn from the SVGs in `docs/images/`. Screenshot 4 puts two captures side by side: the page and the side panel. Chrome's side panel cannot be captured with
the page in headless mode.
