# Feature matrix

- **Helper**: the program that reads GitHub for the extension. [Install it](guides/getting-started.md), then press **Allow the helper** in Preferences.
- **Agent**: the one you connect under **Your agent adapter** in Preferences, such as [Claude Code](../helper/adapters/claude/README.md). It needs the helper.

## When you review

| Feature | Without the helper | With the helper | Uses your agent |
|---|---|---|---|
| Mark pending comments Draft, Needs rewording or Ready | Yes | Yes | No |
| Annotations on any comment | Yes | Yes | No |
| The agent you work in rewrites a pending comment | No | Yes | An agent |
| Step through your pending comments | When the page shows them all | Yes | No |
| Step through files you haven't viewed | When the page holds every file | Yes | No |
| Finish your review | Yes | Yes | No |
| Warning if comments aren't Ready | Yes | Yes | No |
| View changes since your review or a comment | Yes | Yes | No |
| Copy prompt to address or reword pending comments | Those on the open page | All | No |
| Reword, one or all marked | No | Yes | Yes |
| Check changes, one or all | No | Yes | Yes |
| Run or re-run agent review | No | Yes | Yes |
| Review new commits | No | Yes | Yes |
| From agent review label and Convention box | No | Yes | A saved agent review |

## When you respond to a review

| Feature | Without the helper | With the helper | Uses your agent |
|---|---|---|---|
| Step through comments to address | No | Yes | No |
| Copy prompt for one comment | Yes | Yes | No |
| Copy prompt for every open comment | Those on the open page | All | No |
| Copy prompt for a point in a review bot's summary | Yes | Yes | No |
| Explain or address a comment or summary point | No | Yes | Yes |
| Stop, or revert what it committed | No | Yes | No |
| Draft reply, one or all | No | Yes | Yes |
| Show a reply draft your agent saved | No | Yes | No |

## Both

| Feature | Without the helper | With the helper | Uses your agent |
|---|---|---|---|
| Mark a conversation To address or Addressed (private to you) | Where GitHub shows its Resolve button | Yes | No |
| Mark a conversation Resolved (everyone sees it) | Where GitHub shows its Resolve button | Where GitHub shows its Resolve button | No |
| New reply tag on an Addressed conversation | For replies on the open page | Yes | No |
| Open in your editor | No | Yes | No |
| Side panel | Yes | Yes | No |
| [Change every prompt](guides/settings.md#prompts), including what each agent button asks | Yes | Yes | No |
| Hide GitHub Copilot | Yes | Yes | No |
| Whether a failed check also fails on the base branch | No | Yes | No |
| Delete your data | Yes | Yes | No |
| Tools for the agent you work in | No | Yes | An agent |
| [A number and a link to copy on every comment](guides/comment-numbers.md), to point your agent at it | No | Yes | No |
