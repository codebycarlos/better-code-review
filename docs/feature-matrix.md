# Feature matrix

- **Helper**: the program that reads GitHub for the extension. [Install it](guides/getting-started.md), then press **Allow the helper** in Preferences.
- **AI**: the one you connect under **Your AI** in Preferences, such as [Claude Code](../helper/adapters/claude/README.md). It needs the helper.

## When you review

| Feature | Without the helper | With the helper | Uses your AI |
|---|---|---|---|
| Mark pending comments Needs work or Ready | Yes | Yes | No |
| What should change? note on your pending comments | Yes | Yes | No |
| Your agent rewrites a pending comment | No | Yes | An agent |
| Step through your pending comments | When the page shows them all | Yes | No |
| Step through files you haven't viewed | When the page holds every file | Yes | No |
| Finish your review | Yes | Yes | No |
| Warning if comments aren't Ready | Yes | Yes | No |
| View changes since your review or a comment | Yes | Yes | No |
| Copy prompt to address or reword pending comments | Those on the open page | All | No |
| Improve with AI | No | Yes | Yes |
| Check changes with AI | No | Yes | Yes |
| Run or re-run AI review | No | Yes | Yes, or your own `review` command |
| Review new commits with AI | No | Yes | Yes, with `review_since`, or a command that accepts `{since}` |
| From AI review label and Convention box | No | Yes | A saved AI review |

Your own `review` command follows [the reviewer contract](reviewer-contract.md). Its saved reviews count as AI reviews.

## When you respond to a review

| Feature | Without the helper | With the helper | Uses your AI |
|---|---|---|---|
| Step through comments to address | No | Yes | No |
| Copy prompt for one comment | Yes | Yes | No |
| Copy prompt to ask follow-up questions about a comment or point | Yes | Yes | No |
| Copy prompt for every open comment | Those on the open page | All | No |
| Copy prompt for a point in a review bot's summary | Yes | Yes | No |
| Draft reply with AI, for one or all | No | Yes | Yes |
| Show a reply draft your agent saved | No | Yes | No |
| Improve a reply draft with AI | No | Yes | Yes |

## Both

| Feature | Without the helper | With the helper | Uses your AI |
|---|---|---|---|
| Mark a conversation Open or Addressed (private to you) | Where GitHub shows its Resolve button | Yes | No |
| Mark a conversation Resolved (everyone sees it) | Where GitHub shows its Resolve button | Where GitHub shows its Resolve button | No |
| New reply tag on an Addressed conversation | For replies on the open page | Yes | No |
| Open in your editor | Yes | Yes | No |
| Side panel | Yes | Yes | No |
| Change the wording of prompts | Yes | Yes | No |
| Hide GitHub Copilot | Yes | Yes | No |
| Whether a failed check also fails on the base branch | No | Yes | No |
| Delete your data | Yes | Yes | No |
| Settings file | No | Yes | No |
| Tools for your AI agent | No | Yes | An agent |
| [A number and a copy link button on every comment](guides/comment-numbers.md), to point your agent at it | No | Yes | No |

You can switch off Improve with AI, Draft reply with AI and Check changes with AI in Preferences.
