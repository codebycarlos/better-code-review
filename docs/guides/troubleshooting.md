# Troubleshooting

Find the words you see on screen.

## Setting up

| Message | What to do |
|---|---|
| The helper is not installed. Run ./install in the extension folder. | Run `./install` in the folder where you cloned this repo. Then restart Chrome |
| The extension and its helper are different versions. | Run `./install`, then press **Reload** on `chrome://extensions` |
| Reload this page to finish the update. | Reload the page |
| Better Code Review is switched off. | Switch it on from the toolbar icon |
| Your AI is not answering. See Your AI in Preferences. | Open Preferences and connect it again under **Your AI** |
| Nothing about AI shows on a pull request | Connect an AI under **Your AI** in Preferences |
| No AI reviewer is set up. See Preferences. | See [Connect your own reviewer](connect-your-own-reviewer.md) |

## When you install

| Problem | What to do |
|---|---|
| "An AI review is running. Wait for it to finish, or stop it." | Press **Stop** on the AI review row, or wait. Then run `./install` again |
| The new version does not work for you | Run `./install --rollback`, then press **Reload** on `chrome://extensions` |

## On a pull request

| Problem | What to do |
|---|---|
| Could not read your comments from GitHub | Press **Try again**. Check `gh auth status` |
| Set the folder of this repository in Preferences | Add it under [Repository folders](settings.md#repository-folders) |
| That file is not in your local clone. | Check out the pull request's branch and try again |
| There are no AI buttons under comments | Add an `answer` command. See [Turn on the other AI buttons](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons) |
| One AI button is missing | Its switch may be off. See [AI features](settings.md#ai-features) |
| The AI reviewer has moved or was removed. Install it again. | `commands.json` names a program that is not there. Correct the path |
| This review was saved by a newer version. | [Update](getting-started.md#update) the extension |

For messages on the AI review row, see [When something goes wrong](ai-review.md#when-something-goes-wrong).

## When AI helps with a comment

| Message | What to do |
|---|---|
| The AI took too long. Your comment has not changed. | It had 3 minutes. Try again |
| The AI's answer could not be used. Your comment has not changed. | Try again |
| The AI is not signed in. | Open a terminal and sign in to your AI command |
| Your AI plan has run out for now. Your text is kept. | Look at your plan in the AI program you use |
| GitHub could not be reached. Your text is kept. | Check your connection, then try again |
| Your comment changed after this suggestion. Nothing was written. | Ask for a new suggestion |
| Your review was submitted. Nothing was written. | Copy the suggestion, and edit the posted comment |
| Your review was submitted at the same moment, so this edit is public. | Read the comment on GitHub, and edit it if you need to |
| This comment is no longer on GitHub. Your text is kept. | Copy the text if you still want it |

For reply messages, see [Replying](replying.md#messages-when-you-reply).

If **Copy prompt** says "Could not copy. Try again.", press it again.

## Your saved notes

If the file with your notes and statuses cannot be read, it is renamed, with `.broken-` and a number in its name. Nothing overwrites it.

## Your own reviewer

If your reviewer's file does not appear, check it from the top of this repo:

```sh
python3 format/check_review.py ~/.local/share/ai-pr-review/reviews/my-review.json
```
