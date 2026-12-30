# Replying

For when people, or a review bot, left comments on your pull request.

## Address the comments first

1. At the top of the pull request, open the agent button and choose **Marked comments**. With no agent connected, this copies a prompt to paste into your coding tool.
2. Your agent checks each comment against the code, then changes the code or tells you why not.
3. A connected agent marks what it changed as **Addressed**. Otherwise, [set the status](#mark-what-you-have-addressed) yourself.
4. Reply yourself, or [draft a reply](#draft-a-reply). If a connected agent changes no code, it may save a pending reply for you to check.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/copy-prompt-dark.png">
  <img src="../images/copy-prompt-light.png" width="800" alt="The menu at the top of a pull request, with Marked comments and Check changes.">
</picture>

For one comment, choose **Address** from the button beside its emoji button.

A connected agent commits and pushes its changes. If you press **Stop** after it has committed, you can revert the commit.

## Mark what you have addressed

At the end of each thread, choose a status:

| Status | Meaning |
|---|---|
| To address | Still to do |
| To reply | On someone else's comment: you still owe a reply |
| Addressed | You have dealt with it. Private to you |
| Resolved | Resolved on GitHub, for everyone |

To unresolve, choose any other status.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/status-submitted-dark.png">
  <img src="../images/status-submitted-light.png" width="800" alt="The status menu on a submitted conversation, with To address, Addressed and Resolved.">
</picture>

Replying does not change the status. If someone replies after you choose **Addressed**, the thread gets a **New reply** tag and the bar counts it as not done.

## Points inside a summary

Some review bots fold extra points inside one long summary. The extension lists them, each with its own status and button.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/summary-points-dark.png">
  <img src="../images/summary-points-light.png" width="800" alt="Further points from a review summary, each with a status and a button.">
</picture>

## See how many are left

This needs the [helper](getting-started.md#install-the-helper).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/submitted-progress-bar-dark.png">
  <img src="../images/submitted-progress-bar-light.png" width="800" alt="The progress bar of submitted conversations, showing which are still open, addressed or resolved.">
</picture>

The bar in **Files changed** also counts submitted conversations: purple for Addressed, green for Resolved. The arrows go to the next one still to address.

The bar leaves out general comments, which cannot be resolved. **Marked comments** includes them.

## Draft a reply

This needs the [helper](getting-started.md#install-the-helper) and an [agent adapter](getting-started.md#connect-an-agent-adapter).

On someone else's comment, press the agent button, then **Draft reply**. The draft is saved as a pending reply, which only you can see. Edit it if you need to, then submit your review to send it.

A draft your agent saved for you, for example [over MCP](work-with-your-agent.md), appears under the comment. Press **Reply** to send it. If you have a pending review, it joins that instead.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/reply-draft-dark.png">
  <img src="../images/reply-draft-light.png" width="800" alt="A saved draft under a comment, with Reply and Draft again buttons.">
</picture>

To draft several, mark them **To reply**, then choose **Marked comments** at the top.

**Explain**, on the same button, shows an explanation that only you can see.
