# Settings

## The popup

Select the extension's icon in Chrome.

<img src="../images/popup.png" width="320" alt="The popup with a switch, Open side panel and Preferences.">

The switch turns the extension on or off. When it is off, GitHub looks as it does without the extension. **Open side panel** opens the [side panel](side-panel.md). **Preferences** has every other setting. If something is wrong, for example the helper is not installed or GitHub is not signed in, the popup says so.

![The Preferences page.](../images/preferences.png)

Preferences is a list of sections. Each shows its current value, and you select it to open it. If no AI reviewer or `answer` command is set up, a box at the top says how to add one.

## AI review prompt

What your reviewer is asked to do. See [Write your review prompt](ai-review.md#write-your-review-prompt).

## Conventions

Says what your reviewer last reported about your team's conventions. You cannot edit them here. **How to set up conventions** opens the [guide](conventions.md) on GitHub.

## How your comments should sound

Describe your style in your own words, for example "Short and friendly. Say why it matters." It is saved on your computer and sent to your AI when it writes for you, such as with **Improve with AI** and reply drafts. AI reviews do not read it. It can be 3,000 characters long.

## AI features

Each feature has its own switch. All are on at the start.

- Improve with AI
- Ask AI
- Draft reply with AI
- Check with AI what was addressed
- Walkthrough
- Picture in the walkthrough

A feature that is off draws nothing and starts no AI. These switches do not change AI reviews. The features also need an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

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
