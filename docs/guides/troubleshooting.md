# Troubleshooting

## On a pull request

| Problem | What to do |
|---|---|
| Could not read your comments from GitHub | Press **Try again**. Check `gh auth status` |
| The progress bar shows no comments to address | Your pending comments are counted without the helper. To count comments to address, install the [helper](getting-started.md#install-the-helper) and look at all commits, not just some. Merged and closed pull requests have no count |
| The file button is missing from the progress bar | The full list of files is not known. Install the [helper](getting-started.md#install-the-helper) |
| There is no **Resolved** in the status menu | GitHub shows no **Resolve conversation** button there, often because you do not have permission |
| You chose **Resolved** and the status did not change | GitHub did not confirm it. Use GitHub's own button, which is back on the thread |
| Set the folder of this repository in Preferences | Add it under [Repository folders](settings.md#repository-folders) |
| That file is not in your local clone. | Check out the pull request's branch and try again |
| There is no **Improve with AI**, **Ask AI**, **Draft reply with AI** or **Check changes with AI** | These are optional. Install the [helper](getting-started.md#install-the-helper), then connect an AI under **Your AI** in Preferences |
| One AI button is missing | Its switch may be off. See [AI features](settings.md#ai-features) |
| The AI reviewer has moved or was removed. Install it again. | `commands.json` names a program that is not there. Correct the path |
| This review was saved by a newer version. | [Update](getting-started.md#update) the extension |
| Reload this page to finish the update. | Reload the page |
| Better Code Review is switched off. | Switch it on from the toolbar icon |

## When you install

| Problem | What to do |
|---|---|
| "An AI review is running. Wait for it to finish, or stop it." | Press **Stop** on the AI review row, or wait. Then run `./install` again |
| **Download the helper** leads to a page that is not found | Your version has no release yet. [Install the helper from the code](getting-started.md#install-the-helper) |
| The new version does not work for you | Run `./install --rollback`, then press **Reload** on `chrome://extensions` |

## The helper and AI (optional)

The extension works without these. Read this only if you want to add them.

| Message | What to do |
|---|---|
| The helper is not installed. | Open Preferences, then **Helper**, and follow the steps there. From a clone, run `./install`. Then restart Chrome |
| The helper is set up for a different copy of this extension. | Open Preferences, then **Helper**, and run the command shown. It names this copy |
| This needs a newer helper. | Open Preferences, then **Helper**, and follow the steps there. From a clone, run `git pull && ./install` and press **Reload** on `chrome://extensions` |
| Your helper is newer than this extension. | Restart Chrome to update the extension, then reload the page |
| Your AI is not answering. See Your AI in Preferences. | Open Preferences and connect it again under **Your AI** |
| Nothing about AI shows on a pull request | This is normal until you connect an AI. If you want one, install the helper, then connect it under **Your AI** in Preferences |
| No AI reviewer is set up. See Preferences. | See [Connect your own reviewer](connect-your-own-reviewer.md) |

For messages on the AI review row, see [When something goes wrong](ai-review.md#when-something-goes-wrong).

## When AI helps with a comment

| Message | What to do |
|---|---|
| The AI is not signed in. | Open a terminal and sign in to your AI command |
| Your comment changed after this suggestion. Nothing was written. | Ask for a new suggestion |
| Your review was submitted. Nothing was written. | Copy the suggestion, and edit the posted comment |
| Your review was submitted at the same moment, so this edit is public. | Read the comment on GitHub, and edit it if you need to |

For reply messages, see [Replying](replying.md#messages-when-you-reply).

## Still stuck?

Select **Report a bug** at the foot of the side panel. It fills in your versions.

## Your own reviewer

If your reviewer's file does not appear, check it from the top of this repo:

```sh
python3 format/check_review.py ~/.local/share/ai-pr-review/reviews/my-review.json
```
