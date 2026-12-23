# Settings

## The popup

Select the extension's icon in Chrome.

<img src="../images/popup.png" width="320" alt="The popup with a switch, Open side panel and Preferences.">

The switch turns the extension on or off. When it is off, GitHub looks as it does without the extension. **Preferences** has every other setting.

![The Preferences page.](../images/preferences.png)

## AI review prompt

What your reviewer is asked to do. See [Write your review prompt](ai-review.md#write-your-review-prompt).

## How your comments should sound

Describe your style in your own words, for example "Short and friendly. Say why it matters." It is sent with **Improve with AI** and reply drafts only. AI reviews do not read it.

## AI features

Each feature has its own switch. All are on at the start.

- Improve with AI
- Ask AI
- Draft reply with AI
- Check with AI what was addressed
- Walkthrough
- Picture in the walkthrough

A feature that is off draws nothing and starts no AI. These switches do not change AI reviews. The features also need an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

## Conventions

Shows what your reviewer last said about your team's conventions. You cannot edit them here. See [Conventions](conventions.md).

## Editor

The command that opens a file from a comment's three dots. The default is `zed`. It takes one command name and no arguments. These names are known: `zed`, `code`, `code-insiders`, `codium`, `cursor`, `subl`, `idea` and `nvim-qt`. Another command must be on your `PATH`.

## Code folder

Leave this empty. The helper finds your clone of a repository by itself, wherever it is in your home folder, because each clone names its GitHub address.

Set a folder in two cases:

- **A clone is not found.** The helper looks five folders deep. On macOS it also skips Desktop, Documents, Downloads and your media folders, because macOS asks your permission before a program reads them.
- **You have more than one clone of a repository.** The folder you set is checked first.

## Helper

Says if the helper works. **Check again** asks it once more.

## What is not here

The extension has no account setting and does not know how your reviewer works. The commands that start your AI are in `~/.config/ai-pr-review/commands.json`. Change the reviewer there, or in its own settings.
