# Troubleshooting

## On a pull request

| Problem | What to do |
|---|---|
| Could not read your comments from GitHub | Press **Try again**. Check `gh auth status` |
| The progress bar shows no comments to address | Install the [helper](getting-started.md#install-the-helper) and look at all commits. Merged and closed pull requests have no count |
| The file button is missing from the progress bar | Install the [helper](getting-started.md#install-the-helper) |
| There is no **Resolved** in the status menu | The comment is still pending. Use GitHub's own button, or submit your review first |
| You chose **Resolved** and the status did not change | Use GitHub's own button on the thread |
| The agent button only copies, or there is no **Reword** in the three dots menu | Install the [helper](getting-started.md#install-the-helper), then [connect an agent adapter](getting-started.md#connect-an-agent-adapter) |
| This review was saved by a newer version. | [Update](getting-started.md#update) the extension |

## When you install

| Problem | What to do |
|---|---|
| "An agent review is running. Wait for it to finish, or stop it." | Press **Stop** on the agent review row, or wait. Then run the install command again |
| The install command ends with a 404 error | Your version has no release yet. Try again later |

## The helper and agent adapter (optional)

See also [The helper](helper.md).

| Message | What to do |
|---|---|
| The helper is not installed. | Open Preferences, then **Helper**, and follow the steps, then restart Chrome |
| The helper is set up for a different copy of this extension. | Open Preferences, then **Helper**, and run the command shown |
| This needs a newer helper. | Open Preferences, then **Helper**, and follow the steps |
| No agent reviewer is set up. See Preferences. | [Connect an agent adapter](getting-started.md#connect-an-agent-adapter) |

For messages on the agent review row, see [When something goes wrong](ai-review.md#when-something-goes-wrong).

## When an agent helps with a comment

| Message | What to do |
|---|---|
| Claude is signed out. | Run `claude` in a terminal and type `/login` |
| Claude was refused permission to run a command. | Allow it in your Claude settings, then try again |
| Your Claude usage limit is reached. | Try again later |
| GitHub is signed out. | Run `gh auth login` in a terminal |
| The agent did not answer in time. | Try again |
| The comment changed, so nothing was saved. | Run it again |
| Your review was submitted. Nothing was written. | Edit the posted comment yourself |
| Your review was submitted at the same moment, so this edit is public. | Check the comment on GitHub |

For reply messages, see [Replying](replying.md#messages-when-you-reply).

## Still stuck?

Select **Report a bug** at the foot of the side panel.
