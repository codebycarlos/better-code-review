# Store listing

Paste each part into the dashboard.

## Name

Better Code Review

## Short description

The store takes this from `description` in `extension/manifest.json` (up to 132 characters). Change it there.

## Long description

```text
Better Code Review adds code review tools to GitHub pull requests, mostly around review comments for now.

Mark where each comment stands and see what is left before you submit. The helper and agents are optional.

WHAT YOU GET WHEN YOU INSTALL IT
• Mark each pending comment Draft, Needs rewording or Ready, with a warning before you submit
• Annotate your own pending comment to say what should change, and copy it as a prompt
• See how many comments are ready, and step through them when the page shows them all
• Open the changes since your review or a comment in one click, and spot new replies
• Copy a prompt that asks your coding tool to address a comment, or those on the open page
• Mark a conversation Addressed (private to you), separate from GitHub's Resolved
• Change every prompt, including what each agent button asks
• See your unfinished pull requests and GitHub inbox in the side panel
• Hide GitHub Copilot buttons (on by default)

IF YOU ADD THE HELPER
• Step through the comments left to address
• Jump between every file you haven't viewed, including ones changed since you viewed them
• Open files in your editor
• Let the agent you work in read your comments and notes, and rewrite pending ones
The helper is a small free program that reads GitHub for the extension and keeps a copy of your statuses, notes and drafts in a file. Add it from Preferences. It runs on Mac and Linux and needs the GitHub command line tool (gh).

IF YOU ALSO CONNECT YOUR AGENT
• Reword a comment
• Run an agent review with your own setup, and get its findings as pending comments to check
• Address comments, draft replies, and check if a comment was addressed
• Review only new commits
HOW TO USE AI REVIEW
1. The extension sends your review request to your agent through a downloadable helper. You can change its wording in Preferences.
2. Your agent reads the pull request, using your own plugins and skills.
3. Its findings are added as pending comments. You edit or delete them, then submit the review yourself.

Agent features need the helper. It comes ready for Claude Code. Your AI coding tool can write an adapter for any other agent.
The agent runs on your own subscription or API account, so its limits, prices and privacy terms apply.

YOUR DATA
The extension has no server, analytics or adverts. It reads nothing on GitHub until you agree. When you press an agent button, the text goes to the agent you connected. When you open a pull request, your provider is also asked for its saved reviews, with the pull request's address. Nothing is posted, edited or deleted on GitHub unless you press a button for it, except that an agent you connect can resolve or reopen a conversation, or rewrite your own pending comments.

TERMS
This is an independent project, not made or endorsed by GitHub. It is also not affiliated with or endorsed by Anthropic. It comes with no guarantees, and you use it at your own risk.
Full terms: https://github.com/codebycarlos/better-code-review/blob/main/TERMS.md
```

Before you submit, check that the install command in Preferences works. It needs a release with the helper download.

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
| Screenshots, in this order | `screenshot-1-progress.png`, `screenshot-4-side-panel.png`, `screenshot-3-copy-prompt.png`, `screenshot-5-what-you-need.png`, `screenshot-2-how-it-works.png` |
| Small promo tile | `promo-tile-440x280.png` |

`npm run pictures` retakes these with every other picture; `npm run store:images` retakes only these, from the built extension. Screenshots 2 and 5 come from the SVGs in `docs/images/`.
