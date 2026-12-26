# Replying

For when other people, or a review bot, left comments on your pull request.

## Address the comments first

1. Press **Copy prompt**, then **Address all N comments**. Paste it into your coding tool.
2. It checks each comment against the code. If the comment is right, it changes the code and runs the tests. If not, it tells you why.
3. On your own pull request, it commits the changes and asks before it pushes.
4. Reply to each comment yourself, use **Reply to all N comments**, or [draft replies with AI](#draft-a-reply-with-ai).

![The Copy prompt menu with Address all 3 comments and Reply to all 3 comments.](../images/copy-prompt.png)

For one comment, use the **Copy prompt** beside it.

## Draft a reply with AI

This needs an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

1. Press **Draft reply with AI** under the comment. A box opens: write any notes for the AI in it.
2. Press **Draft with AI**.
3. Edit the draft. **Improve with AI** rewrites what is in the box, and **Undo** puts it back.
4. Press **Reply** to send it.

The X hides the box and keeps your draft. **Delete draft** removes it, with **Undo** to bring it back.

![A draft reply under a comment, with its Reply button.](../images/reply-draft.png)

## Draft every reply

After you push, choose **Draft N replies with AI** at the top of the page. Each draft waits under its own comment, for you to check and send.

## Points inside a summary

Some review bots put extra points inside one long summary. The extension lists them, each with **Copy prompt**.

![A list of further points in a review summary, each with a Copy prompt button.](../images/summary-points.png)

## Messages when you reply

| Message | What to do |
|---|---|
| You have a pending review, so nothing was sent. | Submit or discard your review first |
| GitHub did not answer, and the reply is not in the thread. | Look at the thread before you press Reply again, so you do not reply twice |
| We could not confirm it was sent. | Look at the thread first |
| GitHub refused the reply, so nothing was sent. | Check that you can comment on this pull request |
