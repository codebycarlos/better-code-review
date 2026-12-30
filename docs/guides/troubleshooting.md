# Troubleshooting

## On a pull request

| Problem | What to do |
|---|---|
| Could not read your comments from GitHub | Press **Try again**. Check `gh auth status` |
| The progress bar shows no comments to address | Install the [helper](getting-started.md#install-the-helper) and look at all commits. Merged and closed pull requests have no count |
| The file button is missing from the progress bar | Install the [helper](getting-started.md#install-the-helper) |
| There is no **Resolved** in the status menu | The comment is still pending. Use GitHub's own button, or submit your review first |
| You chose **Resolved** and the status did not change | Use GitHub's own button on the thread |
| There is no **Improve with AI**, **Draft reply with AI** or **Check changes with AI** | Install the [helper](getting-started.md#install-the-helper), then connect an AI adapter under **Your AI adapter** in Preferences |
| This review was saved by a newer version. | [Update](getting-started.md#update) the extension |

## When you install

| Problem | What to do |
|---|---|
| "An AI review is running. Wait for it to finish, or stop it." | Press **Stop** on the AI review row, or wait. Then run `./install` again |
| The install command ends with a 404 error | Your version has no release yet. [Install the helper from the code](getting-started.md#install-the-helper) |

## The helper and AI adapter (optional)

| Message | What to do |
|---|---|
| The helper is not installed. | Open Preferences, then **Helper**, and follow the steps. From a clone, run `./install`, then restart Chrome |
| The helper is set up for a different copy of this extension. | Open Preferences, then **Helper**, and run the command shown |
| This needs a newer helper. | Open Preferences, then **Helper**, and follow the steps. From a clone, run `git pull && ./install` and press **Reload** on `chrome://extensions` |
| No AI reviewer is set up. See Preferences. | [Connect an AI adapter](getting-started.md#connect-an-ai-adapter) |

For messages on the AI review row, see [When something goes wrong](ai-review.md#when-something-goes-wrong).

## When AI helps with a comment

| Message | What to do |
|---|---|
| The AI is not signed in. | Open a terminal and sign in to your AI command |
| Your comment changed after this suggestion. Nothing was written. | Ask for a new suggestion |
| Your review was submitted. Nothing was written. | Copy the suggestion and edit the posted comment |
| Your review was submitted at the same moment, so this edit is public. | Check the comment on GitHub |

For reply messages, see [Replying](replying.md#messages-when-you-reply).

## Still stuck?

Select **Report a bug** at the foot of the side panel.
