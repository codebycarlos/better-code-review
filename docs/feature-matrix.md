# Feature matrix

What each feature needs, by what you are doing. Most features need nothing but the extension.

- **Helper**: the program that reads GitHub for the extension. See [Getting started](guides/getting-started.md). Chrome also has to allow it: press **Allow the helper** in Preferences.
- **AI**: the one you connect under **Your AI** in Preferences, such as [Claude Code](../helper/adapters/claude/README.md). The extension reaches it through the helper, so every AI feature needs the helper.

## When you review

| Feature | Without the helper | With the helper | Needs an AI |
|---|---|---|---|
| Set status on a pending comment: Needs work, Ready, Clear status | Yes | Yes | No |
| Track your pending comments, and step through them | Yes, when the page shows as many as GitHub counts | Yes | No |
| Track the conversations you started that need another look | No | Yes | No |
| Choose which comments the bar tracks, under Review tools | No | Yes | No |
| Track the files you have viewed, and step through the rest | Only when the page holds every file | Yes, every file | No |
| Finish your review, on Conversation | Yes | Yes | No |
| Warning before you submit when comments aren't marked Ready | Yes | Yes | No |
| View changes since my review, View changes since this comment | Yes | Yes | No |
| Copy prompt for your pending comments: Prompt to address these comments, Prompt to reword these comments | Yes, for comments on the open page | Yes, for all of them | No |
| Improve with AI, on one pending comment or all marked Needs work (Improve comments with AI) | No | Yes | Yes |
| Check changes with AI, and Show AI check | No | Yes | Yes |
| Run AI review, from the row under Reviewers | No | Yes | Yes, or your own `review` command, which needs the helper |
| Run AI review, in Review tools, Re-run AI review beside the AI review row, and Run AI review again on the Checks page | No | Yes | Yes, or your own `review` command |
| Review new commits with AI, in Review tools | No | Yes | Yes, one that offers `review_since`, or a command that accepts `{since}` |
| Findings and what was checked, on the Checks tab | No | Yes, also for reviews saved by your own command | A saved AI review |
| Insert AI summary, when you submit | No | Yes, also for reviews saved by your own command | A saved AI review |
| From AI review label and Convention box | No | Yes | A saved AI review |

Your own `review` command follows [the reviewer contract](reviewer-contract.md).

## When you respond to a review

| Feature | Without the helper | With the helper | Needs an AI |
|---|---|---|---|
| Track the comments to address on your pull request, and step through them | No | Yes | No |
| Copy prompt for one comment: Prompt to address this comment, Prompt to draft a reply | Yes | Yes | No |
| Copy prompt for every open comment on your pull request | Yes, for comments on the open page | Yes, for all of them | No |
| Copy prompt for points folded inside a review bot's summary: Prompt to address this point | Yes | Yes | No |
| Draft reply with AI, Draft N replies with AI (Draft replies with AI) | No | Yes | Yes |
| Show reply draft and Reply, for a draft your agent saved | No | Yes | No |
| Improve with AI on a reply draft | No | Yes | Yes |

## Both

| Feature | Without the helper | With the helper | Needs an AI |
|---|---|---|---|
| Set status on a submitted conversation: Open, Addressed | Where GitHub shows its Resolve button | Yes | No |
| Set status to Resolved, which presses GitHub's own button | Where GitHub shows its Resolve button | Where GitHub shows its Resolve button | No |
| New reply tag on an Addressed conversation | Yes, for replies on the open page | Yes | No |
| Add private note, Open in your editor | Yes | Yes | No |
| Ask AI about this comment | No | Yes | Yes |
| Side panel: unfinished pull requests, your GitHub inbox and the tour | Yes | Yes | No |
| Review tools: Review in codespace, where GitHub offers it | Yes | Yes | No |
| Review tools: Open Preferences | Yes | Yes | No |
| Prompts in Preferences: change the wording of every prompt | Yes | Yes | No |
| Hide GitHub Copilot | Yes | Yes | No |
| Whether a failed check also fails on the base branch, on the Checks tab | No | Yes | No |
| Export, import and Delete all data, in Preferences | Yes | Yes | No |
| Settings file you can edit | No | Yes | No |
| Agent tools: read comments, notes and drafts, set a status, write a note or draft, resolve or reopen | No | Yes | No, but you need an agent |
| **Changed by agent** label on what your agent changed | No | Yes | No, but you need an agent |

Addressed is private to you. Resolved is GitHub's own, so everyone sees it.

Improve with AI, Ask AI, Draft reply with AI and Check changes with AI each have a switch in Preferences, on by default. A feature you turn off is hidden and never runs.
