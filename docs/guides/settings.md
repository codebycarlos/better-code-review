# Settings

Select the extension's icon in Chrome to open the side panel.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/panel-dark.png">
  <img src="../images/panel-light.png" width="360" alt="The side panel with the name, the Preferences button and the reviews not yet submitted.">
</picture>

Every setting is in **Preferences**, the gear button at the top.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/preferences-dark.png">
  <img src="../images/preferences-light.png" width="800" alt="Choose your editor and what shows on GitHub.">
</picture>

## Editor

The editor that **Open in editor** uses: VS Code, Cursor, Zed or JetBrains. For another editor, write a link pattern with `{path}` and `{line}`, such as `myeditor://open?file={path}&line={line}`, then press **Save**.

**Open in editor** needs the [helper](getting-started.md#install-the-helper). It finds your copy of the repository. If you have several, you choose one.

## GitHub buttons

**Hide GitHub Copilot** hides Copilot's buttons, menu items, chat panel and banners. It is on by default.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/hide-copilot-dark.png">
  <img src="../images/hide-copilot-light.png" width="800" alt="The GitHub buttons setting in Preferences, with Hide GitHub Copilot.">
</picture>

## Helper

Shows whether the helper works, its version, folder and log, with **Open logs**. If it is not installed, [the steps](getting-started.md#install-the-helper) are here.

Under **Reviews folder** you can keep agent reviews in a folder of your own: type a full path, or one starting with `~/`, and press **Save**. **Use default** goes back. Your existing reviews stay where they are.

## Your agent adapter

Choose your agent and press **Connect**. See [Connect an agent adapter](getting-started.md#connect-an-agent-adapter). Your agent's own settings choose the model.

## Prompts

You can change the prompt for every action. **Copy prompt** and your agent use the same ones. Edit a prompt, then press **Save**. To go back, press **Reset to default**, then **Save**.

Every prompt starts with a fixed line that you cannot edit. It tells your agent to follow your own code review instructions first, to use your annotations, and where to find the [guide for agents](../agent-guide.md). A copied prompt also says where to save a code review.

The placeholders are `{{pr_url}}`, `{{repo}}` and `{{pr_number}}`, filled in when the prompt is used. Agent review needs `{{pr_url}}`. Write `\{{pr_url}}` to keep the braces as text.

## Tour

**Take the tour** shows the [tour](side-panel.md#tour) again.

## Your data

Your preferences, statuses, annotations and unsent drafts are kept in this browser. Removing the extension deletes them. If you use the helper, it keeps a copy of your statuses, annotations and drafts, which stays.

**Delete all data** clears this browser and what the helper keeps, including its log and the default reviews folder. It leaves a reviews folder you set yourself.
