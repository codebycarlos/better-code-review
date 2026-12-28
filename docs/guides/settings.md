# Settings

Select the extension's icon in Chrome to open the side panel.

<img src="../images/panel.png" width="360" alt="The side panel with the name, the Preferences button, the switch and the reviews not yet submitted.">

The switch turns the extension off, and GitHub goes back to normal. Everything else is in **Preferences**, the gear button beside it.

![The Preferences page.](../images/preferences.png)

## Editor

The editor that **Open in editor** uses: VS Code, Cursor, Zed or a JetBrains editor.

A listed editor saves as you choose it. For any other editor, write a link pattern with `{path}` and `{line}`, then press **Save**.

## Repository folders

Where each repository is on your computer, such as `/home/you/code/widgets`. GitHub cannot say where your copy is. **Open in editor** needs the folder to open a file, your own [review command](connect-your-own-reviewer.md) runs in it, and a connected AI is told where it is. The extension asks the first time it needs one. **Remove** takes a folder off the list and does not touch your files.

## GitHub buttons

Both are on unless you switch them off.

- **Hide GitHub Copilot** hides Copilot's buttons, menu items, chat panel, review limit banner, suggestion as a reviewer and links to github.com/copilot. Comments, code and names stay.
- **Move “Review in codespace” into Review tools** hides GitHub's button and adds the same action to the menu.

The Copilot controls are matched by their labels and links, so a control that GitHub renames can show again.

## Tour

**Replay tour** shows the [tour](side-panel.md#tour) again in the side panel.

## Your AI

Connect an AI program on this computer. It is optional. Choose **Claude Code** or **Other**, follow the steps shown, then press **Connect**. Once connected, the section shows its name and version, with **Change** and **Disconnect**. Connecting works only after you have turned Better Code Review on.

## AI features

Each has a switch that saves at once. Features you turn off are hidden and never run:

- Improve with AI
- Ask AI
- Draft reply with AI
- Check changes with AI
- Walkthrough

**All AI features** turns all of them on or off together.

Improve with AI, Ask AI, Draft reply with AI, Check changes with AI and the walkthrough need an AI connected under **Your AI**.

## How your comments should sound

Describe your style, for example "Short and friendly. Say why it matters." **Improve with AI** and reply drafts follow it. AI reviews do not.

## Your data

Statuses, private notes and unsent drafts are kept in this browser. Removing the extension deletes them, so press **Export data** first. **Import data** adds them back, and keeps whichever copy is newer.

**Delete all data** removes everything the extension keeps in this browser, after you confirm. You can export from the same box first. Comments on GitHub and reviews saved by the helper are not touched.

## Helper

Says if the helper works. **Allow the helper** asks Chrome for permission to use it. It also says if GitHub is signed out, with the command to run. A problem shows a warning at the top of the page.

## Advanced

This part is folded.

### AI review prompt

What your reviewer is asked to do. See [Write your review prompt](ai-review.md#write-your-review-prompt).

### Conventions

How many conventions the last AI review checked. See [Conventions](conventions.md).
