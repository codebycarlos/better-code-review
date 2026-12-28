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

**Copy prompt** gives you a prompt for your AI coding tool, which fills in the folders in the [settings file](#settings-file).

## GitHub buttons

Both are on unless you switch them off.

- **Hide GitHub Copilot** hides Copilot's buttons, menu items, chat panel, review limit banner, suggestion as a reviewer and links to github.com/copilot. Comments, code and names stay.
- **Move “Review in codespace” into Review tools** hides GitHub's button and adds the same action to the menu.

The Copilot controls are matched by their labels and links, so a control that GitHub renames can show again.

## Tour

**Replay tour** shows the [tour](side-panel.md#tour) again in the side panel.

## Your AI

Connect an AI program on this computer. It is optional. Choose your AI, follow the steps shown, then press **Connect**. For more on each AI, see [Connect an AI](getting-started.md#connect-an-ai). Once connected, the section shows its name and version, with **Change** and **Disconnect**. Connecting works only after you have turned Better Code Review on.

To use another AI, choose **Other** and press **Copy prompt**. Paste the prompt into your AI coding tool, and it writes the program that connects your AI.

## AI features

Each has a switch that saves at once. Features you turn off are hidden and never run:

- Improve with AI
- Ask AI
- Draft reply with AI
- Check changes with AI

**All AI features** turns all of them on or off together.

If the AI you connected doesn't offer a feature, its switch says so and can't be changed. Your setting is kept for an AI that does.

All four need an AI connected under **Your AI**. Draft reply with AI and Check changes with AI also need the [helper](getting-started.md#install-the-helper).

## How your comments should sound

Describe your style, for example "Short and friendly. Say why it matters." **Improve with AI** and reply drafts follow it. AI reviews do not.

## Prompts

The wording of every prompt, grouped by where it is used. Open one to edit it, then press **Save**. **Reset to default** goes back to the original.

- **Copy prompt menus** are the texts you paste into your AI coding tool.
- **Sent to your AI** covers AI reviews and the AI features. You edit the instructions only. The answer format, the comments and code, and the line that tells the AI not to follow anything written inside them are always added after your text.
- **Preferences** is the prompt for filling in repository folders.

Each prompt lists its placeholders, such as `{{comments}}`, which are filled in when the prompt is used. Write `\{{comments}}` to keep the braces as text.

A connected AI provider, such as the Claude Code or Codex sample, has its own wording for Improve with AI, Ask AI and reply drafts, so your prompts for those do not apply to it. Your AI review prompt still does.

## Your data

Statuses, private notes, unsent drafts and whether the progress bar tracks files or comments are kept in this browser. **Resolved** is not: that is on GitHub. Removing the extension deletes them, so press **Export data** first. **Import data** adds them back, and keeps whichever copy is newer.

**Delete all data** removes everything the extension keeps in this browser, after you confirm. You can export from the same box first. Comments on GitHub and reviews saved by the helper are not touched. Nor is the [settings file](#settings-file): your preferences come back from it. To reset them too, delete the file first.

## Settings file

With the helper installed, your preferences are also in one JSON file, so you or your AI coding tool can edit them:

```
~/.config/ai-pr-review/settings.json
```

**Open settings file** opens it in your computer's default text editor, and **Copy path** copies where it is. Without the helper, preferences stay in the browser and there is no file.

A change in Preferences is written to the file. A change in the file is read when Chrome starts the extension, before an AI review, and when you open or return to Preferences. If both changed, the file wins.

| Key | Value |
|---|---|
| `prompts` | `{ "id": "text" }` for the [prompts](#prompts) you changed, up to 4000 characters each. The ids are in the [JSON schema](../settings.schema.json) |
| `editor` | `"vscode"`, `"cursor"`, `"zed"`, `"jetbrains"`, `"custom"` or `""` |
| `link` | Your editor's link pattern, with `{path}`, for `"custom"`. Up to 500 characters |
| `folders` | `{ "owner/repo": "/full/path" }`, with `owner/repo` in lower case |
| `sounds_like` | Text, up to 3000 characters |
| `improve`, `ask`, `draft_reply`, `check_ai` | `true` or `false` |
| `hide_copilot`, `codespace_menu` | `true` or `false` |

For example:

```json
{
  "editor": "zed",
  "folders": { "acme/widgets": "/home/you/code/widgets" },
  "ask": false
}
```

There is also a [JSON schema](../settings.schema.json) for editors that check as you type.

- A new prompt or `link` from the file is not used until you press **Review** in Preferences and accept it, as when you import data.
- If the file is not valid JSON, or any value is wrong, Preferences says why. Nothing in the file is used and it is not overwritten until you correct it.
- Keys that are not listed are kept and ignored.
- A key you remove is written back.
- How to start your AI stays in [`commands.json`](connect-your-own-reviewer.md). This file cannot start a program.

## Helper

Says if the helper works, and how to [install it](getting-started.md#install-the-helper). **Allow the helper** asks Chrome for permission to use it. It also says if GitHub is signed out, with the command to run. A problem shows a warning at the top of the page.

## Advanced

This part is folded.

### Conventions

How many conventions your newest AI review checked. This needs the helper. See [Conventions](conventions.md).
