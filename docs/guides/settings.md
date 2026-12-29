# Settings

Select the extension's icon in Chrome to open the side panel.

<img src="../images/panel.png" width="360" alt="The side panel with the name, the Preferences button, the switch and the reviews not yet submitted.">

The switch turns the extension on or off. Everything else is in **Preferences**, the gear button beside it.

![Choose your editor and what shows on GitHub.](../images/preferences.png)

## Tour

**Take the tour** shows the [tour](side-panel.md#tour) again.

## Editor

The editor that **Open in editor** uses: VS Code, Cursor, Zed or JetBrains. For another editor, write a link pattern with `{path}` and `{line}`, such as `myeditor://open?file={path}&line={line}`, then press **Save**.

## Repository folders

The full path of each repository on your computer, such as `/home/you/code/widgets`. **Open in editor** and [your own review command](connect-your-own-reviewer.md) need it.

With the helper, you can press **Copy prompt** and have your AI coding tool fill in the folders.

## GitHub buttons

**Hide GitHub Copilot** hides Copilot's buttons, menu items, chat panel and banners. It is on by default.

![The GitHub buttons setting in Preferences, with Hide GitHub Copilot.](../images/hide-copilot.png)

## Customise copy prompts

The text each **Copy prompt** button copies. See [Prompts](#prompts).

## Your data

Your statuses, **What should change?** notes and unsent drafts are kept in this browser, and removing the extension deletes them.

**Delete all data** clears this browser, including your preferences. If you have a [settings file](#settings-file), your preferences come back from it, so delete that file first to reset them.

## Helper

Shows whether the helper works and [how to install it](getting-started.md#install-the-helper).

## Your AI

Choose your AI and press **Connect**. This needs the [helper](getting-started.md#install-the-helper). See [Connect an AI](getting-started.md#connect-an-ai). Once connected, it names the model and effort the AI runs. They come from the adapter, not your AI's own settings. To change them, see the [Claude](../../helper/adapters/claude/README.md#settings) or [Codex](../../helper/adapters/codex/README.md) adapter.

For an AI that is not listed, choose **Other**, press **Copy prompt** and paste the prompt into your AI coding tool. It writes the program that connects your AI.

## AI features

Turn each one on or off, or use **All AI features** for all of them:

- Improve with AI
- Ask AI
- Draft reply with AI
- Check changes with AI

You can't change a switch if your AI doesn't offer that feature.

## How your comments should sound

Describe your style, for example "Short and friendly. Say why it matters." **Improve with AI** and reply drafts follow it. AI reviews do not.

## Prompts

Open a prompt under **Customise copy prompts** or **AI prompts** to edit it, then press **Save**. **Reset to default** brings back the original.

Placeholders such as `{{comments}}` are filled in when the prompt is used. Write `\{{comments}}` to keep the braces as text.

## Settings file

With the helper installed, you or your AI coding tool can also edit your preferences in a file:

```
~/.config/ai-pr-review/settings.json
```

Preferences and the file update each other. If both changed, the file wins. To apply a change in the file at once, open Preferences.

| Key | Value |
|---|---|
| `prompts` | `{ "id": "text" }` for the [prompts](#prompts) you changed. The ids are in the [JSON schema](../settings.schema.json) |
| `editor` | `"vscode"`, `"cursor"`, `"zed"`, `"jetbrains"`, `"custom"` or `""` |
| `link` | Your link pattern for `"custom"`, with `{path}`. Up to 500 characters |
| `folders` | `{ "owner/repo": "/full/path" }`, with `owner/repo` in lower case |
| `sounds_like` | [How your comments should sound](#how-your-comments-should-sound) |
| `improve`, `ask`, `draft_reply`, `check_ai` | `true` or `false` |
| `hide_copilot` | `true` or `false` |

For example:

```json
{
  "editor": "zed",
  "folders": { "acme/widgets": "/home/you/code/widgets" },
  "ask": false
}
```

- To use a new prompt or `link` from the file, press **Review** in Preferences and accept it.
- If any value is wrong, the whole file is ignored until you correct it. Preferences says what is wrong.

## Advanced

Shows how many [conventions](conventions.md) your newest AI review checked. This needs the helper.
