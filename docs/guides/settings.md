# Settings

Select the extension's icon in Chrome to open the side panel.

<img src="../images/panel.png" width="360" alt="The side panel with the name, the Preferences button, the switch and the reviews not yet submitted.">

The switch turns the extension on or off. Everything else is in **Preferences**, the gear button beside it.

![Choose your editor and what shows on GitHub.](../images/preferences.png)

## Tour

**Take the tour** shows the [tour](side-panel.md#tour) again.

## Editor

The editor that **Open in editor** uses: VS Code, Cursor, Zed or JetBrains. For another editor, write a link pattern with `{path}` and `{line}`, such as `myeditor://open?file={path}&line={line}`, then press **Save**.

**Open in editor** needs the [helper](getting-started.md#install-the-helper). It finds your copy of the repository by its git remote, so there is no folder to type. If you have several copies, it lists them and you choose one.

## GitHub buttons

**Hide GitHub Copilot** hides Copilot's buttons, menu items, chat panel and banners. It is on by default.

![The GitHub buttons setting in Preferences, with Hide GitHub Copilot.](../images/hide-copilot.png)

## Customise copy prompts

The text each **Copy prompt** button copies. See [Prompts](#prompts).

## Helper

Shows whether the helper works and [how to install it](getting-started.md#install-the-helper).

## Your AI

Choose your AI and press **Connect**. This needs the [helper](getting-started.md#install-the-helper). See [Connect an AI](getting-started.md#connect-an-ai). Your AI's own settings choose the model.

For an AI that is not listed, choose **Other**, press **Copy prompt** and paste the prompt into your AI coding tool. It writes the program that connects your AI. You can [change that prompt](#prompts) too.

## AI features

Turn each one on or off, or use **All AI features** for all of them:

- Improve with AI
- Draft reply with AI
- Check changes with AI

You can't change a switch if your AI doesn't offer that feature.

## How your comments should sound

Describe your style, for example "Short and friendly. Say why it matters." **Improve with AI** and reply drafts follow it. AI reviews do not.

## Prompts

**You can change every prompt.** That covers what each **Copy prompt** button copies, what each AI button asks your AI to do, the AI review request and the prompt that writes an adapter for another AI. The helper adds no wording of its own, so what you read here is all your AI is asked.

Open a prompt under **Customise copy prompts** or **AI prompts** to edit it, then press **Save**. **Reset to default** brings back the original.

Placeholders such as `{{comments}}` are filled in when the prompt is used. Write `\{{comments}}` to keep the braces as text.

## Your data

Your preferences, statuses, **What should change?** notes and unsent drafts are kept in this browser, and removing the extension deletes them.

**Delete all data** clears this browser, including your preferences.
