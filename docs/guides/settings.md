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

Where **Open in editor** sends a file: VS Code, Cursor, Zed, a JetBrains editor, or a link pattern of your own. The first time you open a file, the extension asks. The link opens the app on your computer, so it needs no helper.

A pattern of your own uses `{path}` and `{line}`, and cannot start with `javascript:`, `data:` or `file:`.

## Repository folders

The folder of each repository on your computer, such as `/home/you/code/widgets`. The extension asks the first time it needs one. An AI review runs in this folder.

## Your data

Statuses, private notes and unsent drafts are kept in this browser. **Export data** saves them and these preferences in one JSON file. **Import data** adds a file's contents to what is here, and replaces nothing newer. Removing the extension removes the data, so export first.

## Helper

Says if the helper works. **Check again** asks it once more.

## What is not here

The extension has no account setting and does not know how your reviewer works. The commands that start your AI are in `~/.config/ai-pr-review/commands.json`. Change the reviewer there, or in its own settings.
