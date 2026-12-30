# Replying

For when people, or a review bot, left comments on your pull request.

## Address the comments first

1. At the top of the pull request, open the agent button and choose **Marked comments**. With no agent connected, this copies a prompt to paste into your AI coding tool.
2. Your agent checks each comment against the code, then changes the code or tells you why not.
3. [Set the status](#mark-what-you-have-addressed) of each comment you have dealt with.
4. Reply to each comment yourself, or [draft a reply](#draft-a-reply).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/copy-prompt-dark.png">
  <img src="../images/copy-prompt-light.png" width="800" alt="The menu at the top of a pull request.">
</picture>

For one thread, choose **Address** from the button beside the emoji button on its comment.

A connected agent commits and pushes what it changes. Press **Stop** to stop it. If it had already committed, you are asked whether to revert the commit.

## Mark what you have addressed

At the end of each thread, choose a status:

| Status | Meaning |
|---|---|
| To address | Still to do |
| To reply | On someone else's comment: you still owe a reply |
| Addressed | You have dealt with it. Private to you |
| Resolved | Resolved on GitHub, for everyone |

To unresolve, choose **To address** or **Addressed**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/status-submitted-dark.png">
  <img src="../images/status-submitted-light.png" width="800" alt="The status menu on a submitted conversation, with To address, Addressed and Resolved.">
</picture>

Replying does not change the status. If someone replies after you choose **Addressed**, the thread gets a **New reply** tag.

## Points inside a summary

Some review bots fold extra points inside one long summary. The extension lists them, each with its own button to explain it, address it or check the changes.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/summary-points-dark.png">
  <img src="../images/summary-points-light.png" width="800" alt="A list of further points in a review summary, each with its own button.">
</picture>

## See how many are left

This needs the [helper](getting-started.md#install-the-helper).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/submitted-progress-bar-dark.png">
  <img src="../images/submitted-progress-bar-light.png" width="800" alt="The progress bar of submitted conversations, showing which are still open, addressed or resolved.">
</picture>

On your own pull request, the bar in **Files changed** shows how many comments are Addressed (purple) or Resolved (green). The arrows go to the next one still to address.

The bar leaves out general comments, which cannot be resolved. **Marked comments** includes them.

## Draft a reply

This needs the [helper](getting-started.md#install-the-helper) and an [agent adapter](getting-started.md#connect-an-agent-adapter).

On someone else's comment, press the agent button, then **Draft reply**. The draft is saved as a pending reply, which only you can see. Edit it if you need to, then submit your review to send it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/reply-draft-dark.png">
  <img src="../images/reply-draft-light.png" width="800" alt="A draft reply under a comment.">
</picture>

To draft several at once, mark them **To reply**, then choose **Marked comments** from the button at the top.

**Explain**, on the same button, shows an explanation that only you can see.

## Messages when you reply

| Message | What to do |
|---|---|
| Added to your pending review. Others see it when you submit. | Submit your review when you are ready |
| You already have a pending reply here. | Edit or submit the pending reply |
| GitHub did not answer, so nothing was added. | Try again |
| GitHub did not confirm the reply. | Look at the thread before you try again |
