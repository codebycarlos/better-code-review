# Replying

For when people, or a review bot, left comments on your pull request.

## Address the comments first

1. At the top of the pull request, press **Copy prompt**, then **Prompt to address N comments**. Paste it into your coding tool.
2. The tool checks each comment against the code, then changes the code or tells you why not. It asks before it pushes.
3. [Set the status](#mark-what-you-have-addressed) of each comment you have dealt with.
4. Reply to each comment yourself, use **Prompt to draft N replies** in the same menu, or [draft replies with AI](#draft-a-reply-with-ai).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/copy-prompt-dark.png">
  <img src="../images/copy-prompt-light.png" width="800" alt="The Copy prompt menu with Prompt to address 3 comments and Prompt to draft 3 replies.">
</picture>

For one thread, use the copy button beside the emoji button on its comment.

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

Some review bots fold extra points inside one long summary. The extension lists them, each with its own **Copy prompt**, to address the point or to ask about it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/summary-points-dark.png">
  <img src="../images/summary-points-light.png" width="800" alt="A list of further points in a review summary, each with a Copy prompt button.">
</picture>

## See how many are left

This needs the [helper](getting-started.md#install-the-helper).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/submitted-progress-bar-dark.png">
  <img src="../images/submitted-progress-bar-light.png" width="800" alt="The progress bar of submitted conversations, showing which are still open, addressed or resolved.">
</picture>

On your own pull request, the bar in **Files changed** shows how many comments are Addressed (purple) or Resolved (green). The arrows go to the next one still to address.

The bar leaves out general comments, which cannot be resolved. They have their own item in the **Copy prompt** menu.

## Draft a reply with AI

This needs the [helper](getting-started.md#install-the-helper) and an AI adapter connected under **Your AI adapter** in Preferences.

1. On the comment, press the AI button beside the emoji button, then **Draft reply**.
2. Write any notes for the AI in the box, then press **Draft with AI**. The draft replaces your notes.
3. Edit the draft, or press **Improve with AI** to reword it.
4. Press **Reply** to send it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/reply-draft-dark.png">
  <img src="../images/reply-draft-light.png" width="800" alt="A draft reply under a comment, with its Reply button.">
</picture>

## Draft every reply

This also needs the helper and an AI. After you push, open the **Copy prompt** menu at the top and choose **Draft replies with AI**. Each draft waits under its own comment, for you to check and send.

## Messages when you reply

| Message | What to do |
|---|---|
| Added to your pending review. Others see it when you submit. | Submit your review when you are ready |
| You already have a pending reply here. | Edit or submit the pending reply |
| GitHub did not answer. | Check the thread before you send it again |
| We could not confirm it was sent. | Check the thread before you try again |
| GitHub refused the reply, so nothing was sent. | Check that you can comment on this pull request |
