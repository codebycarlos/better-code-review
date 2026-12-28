# Replying

For when other people, or a review bot, left comments on your pull request.

## Address the comments first

1. Press **Copy prompt**, then **Prompt to address N comments**. Paste it into your coding tool.
2. It checks each comment against the code. If the comment is right, it changes the code and runs the tests. If not, it tells you why.
3. On your own pull request, it commits the changes and asks before it pushes.
4. [Set the status](#mark-what-you-have-addressed) of each comment you have dealt with.
5. Reply to each comment yourself, use **Prompt to draft N replies** in the same menu, or [draft replies with AI](#draft-a-reply-with-ai).

![The Copy prompt menu with Prompt to address 3 comments and Prompt to draft 3 replies.](../images/copy-prompt.png)

The prompt leaves out comments marked **Addressed** or **Resolved**. For one thread, use the **Copy prompt** at the end of it. With replies, it is about the latest comment.

## Mark what you have addressed

At the end of each thread, choose a status:

| Status | Meaning |
|---|---|
| Open | Still to do |
| Addressed | You have dealt with it. Private to you |
| Resolved | Resolved on GitHub, for everyone |

**Resolved** presses GitHub's own **Resolve conversation** button, and shows only once GitHub confirms it. To unresolve, choose **Open** or **Addressed**. If GitHub does not offer you the button, there is no **Resolved** choice.

Replying does not change the status, so "will do" does not count as done. If someone replies after you choose **Addressed**, it stays Addressed with a **New reply** tag.

While your own reply is pending, the same menu also has **Needs work** and **Ready** for the reply.

## Points inside a summary

Some review bots put extra points inside one long summary. The extension lists them as points folded inside the summary, each with **Copy prompt**.

![A list of further points in a review summary, each with a Copy prompt button.](../images/summary-points.png)

## See how many are left

This needs the [helper](getting-started.md#install-the-helper).

On your own pull request, the bar in **Files changed** shows how many comments are addressed. Addressed and Resolved both count. Addressed is purple and Resolved is green. The arrows go to the next comment still to address, in the order the page shows them, or through all of them once none is left.

Review summaries and general comments cannot be resolved, so the bar leaves them out. **Copy prompt** includes the general comments waiting for you, so its number can be higher. Its menu says how many.

If you also have pending comments, the bar moves on to them once every other comment is addressed. To see them sooner, choose them under **Review tools**, **Comments to track**. See [Move between your comments](checking-comments.md#move-between-your-comments).

## Draft a reply with AI

This needs the [helper](getting-started.md#install-the-helper) and an AI connected under **Your AI** in Preferences.

1. Press **Draft reply with AI** at the end of the thread. A box opens: write any notes for the AI in it.
2. Press **Draft with AI**. With text in the box the button reads **(replaces text)**, and what you wrote goes to the AI as notes.
3. Edit the draft. **Improve with AI** rewrites what is in the box, and **Undo** puts it back.
4. Press **Reply** to send it.

**Close draft**, the X, hides the box and keeps your draft. **Delete draft** removes it, with **Undo** to bring it back.

![A draft reply under a comment, with its Reply button.](../images/reply-draft.png)

## Draft every reply

This also needs the helper and an AI. After you push, choose **Draft N replies with AI**. It is at the top of the **Conversation** tab, and inside **Review tools** on **Files changed**. Each draft waits under its own comment, for you to check and send. Comments marked **Addressed** are included, as the reviewer cannot see that mark.

## Messages when you reply

| Message | What to do |
|---|---|
| You have a pending review, so nothing was sent. | Submit or discard your review first |
| GitHub did not answer, and the reply is not in the thread. | Choose **See the thread**, or press **Check and send**, which looks before it posts, so you do not reply twice |
| We could not confirm it was sent. | Choose **See the thread**, or press **Check and send**. The text cannot change until the answer is known |
| GitHub refused the reply, so nothing was sent. | Check that you can comment on this pull request |
