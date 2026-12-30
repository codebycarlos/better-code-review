# Troubleshooting

## On a pull request

| Problem | What to do |
|---|---|
| Could not read your comments from GitHub | Press **Try again**. If it still fails, run `gh auth login` |
| The progress bar shows no comments to address | Install the [helper](getting-started.md#install-the-helper) and show all commits. Merged and closed pull requests have no count |
| The file button is missing from the progress bar | Without the [helper](getting-started.md#install-the-helper), it shows only when the page holds every file |
| **Resolved** is missing or does nothing | A pending comment has no **Resolved**: submit your review first. Otherwise use GitHub's own button |
| The agent button only copies, or there is no **Edit with agent** in the three-dot menu | Install the [helper](getting-started.md#install-the-helper), then [connect an agent adapter](getting-started.md#connect-an-agent-adapter) |
| This review was saved by a newer version. | [Update](getting-started.md#update) the extension |

For messages on the agent review row, see [When something goes wrong](ai-review.md#when-something-goes-wrong).

## The helper

| Message | What to do |
|---|---|
| This needs the helper, an optional extra. | [Install it](getting-started.md#install-the-helper) |
| The helper did not answer. | Reload the page. If it happens again, run the install command again, then [read the log](helper.md#the-log) |
| The helper is set up for a different copy of this extension. | Open Preferences, then **Helper**, and run the command shown |
| This needs a newer helper. | [Update the helper](getting-started.md#update) |
| A review is running, or An agent review is running. Wait for it to finish, or stop it. | Press **Stop** on the agent review row, or wait. Then try again |

## When an agent helps with a comment

| Message | What to do |
|---|---|
| The comment changed, so nothing was saved. | Run it again |
| Your review was submitted. Nothing was written. | Edit the posted comment yourself |
| Your review was submitted at the same moment, so this edit is public. | Check the comment on GitHub |

## Still stuck?

Select **Report a bug** at the foot of the side panel.
