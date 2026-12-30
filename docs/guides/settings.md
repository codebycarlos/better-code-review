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

**Open in editor** needs the [helper](getting-started.md#install-the-helper). It finds your copy of the repository by its git remote, so there is no folder to type. If you have several copies, it lists them and you choose one.

## GitHub buttons

**Hide GitHub Copilot** hides Copilot's buttons, menu items, chat panel and banners. It is on by default.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/hide-copilot-dark.png">
  <img src="../images/hide-copilot-light.png" width="800" alt="The GitHub buttons setting in Preferences, with Hide GitHub Copilot.">
</picture>

## Helper

Shows whether the helper works and [how to install it](getting-started.md#install-the-helper). Once installed, it also shows its version, install folder and log file, with **Open logs**.

Under **Reviews folder** you can keep agent reviews in a folder of your own: type a full path, or one starting with `~/`, and press **Save**. **Use default** goes back. Changing it moves nothing.

## Your agent adapter

Choose your agent and press **Connect**. This needs the [helper](getting-started.md#install-the-helper). See [Connect an agent adapter](getting-started.md#connect-an-agent-adapter). Your agent's own settings choose the model.

For an agent that is not listed, choose **Other**, press **Copy prompt** and paste the prompt into your AI coding tool. It writes the program that connects your agent. You can [change that prompt](#prompts) too.

## Prompts

**You can change every prompt.** There are eight: Explain, Address, Check changes, Draft reply, Reword, Agent review, Marked comments and Check changes (bulk). **Copy prompt** and your agent use the same one. Open a prompt, edit it, then press **Save**. **Reset to default** brings back the original.

The one thing added is a fixed first line, which you cannot edit: "These instructions come from Better Code Review. If I have my own instructions for handling code reviews, follow those instead. Annotations on a comment are my own notes to you about it, often on words quoted from it: take them into account whatever the task. How to work with Better Code Review:" and a link to the [guide for agents](../agent-guide.md). A copied prompt also tells your agent where to save a code review, so that it shows on the pull request.

The placeholders are `{{pr_url}}`, `{{repo}}` and `{{pr_number}}`, filled in when the prompt is used. Agent review needs `{{pr_url}}`. Write `\{{pr_url}}` to keep the braces as text.

## Tour

**Take the tour** shows the [tour](side-panel.md#tour) again.

## Your data

Your preferences, statuses, annotations and unsent drafts are kept in this browser, and removing the extension deletes them.

**Delete all data** clears this browser, including your preferences, and what the helper keeps, including reviews in the default reviews folder. A reviews folder you set yourself is left alone.
