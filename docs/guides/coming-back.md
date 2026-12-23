# Coming back to a review

Use this guide when you reviewed a pull request and the author has pushed again.

## Check if a comment was addressed

This needs an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

Under a comment you posted, press **Check with AI**. The button appears when there is a newer commit or reply.

![A posted comment with an AI answer saying it looks addressed.](../images/looks-addressed.png)

The answer can be: looks addressed, partly addressed, not addressed yet, or could not tell. It is only for you. It does not post, resolve the thread or change your status.

If nothing near the comment changed, the AI is not asked. If commits are pushed after a check, the answer says so. Check again for a new one.

To check them all, open **Actions** and choose **Check with AI what was addressed**.

## Mark a comment as addressed

When you are happy with a change, press **Set status**, then **Addressed**. This is your own mark. **Clear status** removes it.

## Review only the new commits

Open **Actions**, or the **Actions** button on the AI review row, and choose **Review new commits with AI**. It asks for a review of what changed since your last submitted review.

![The Actions menu after new commits, with Run AI review again and Review new commits with AI.](../images/coming-back.png)

It appears when you have submitted a review, there are newer commits, and your review command takes `{since}`. See [the reviewer contract](../reviewer-contract.md). New comments are pending, as in any [AI review](ai-review.md).

If the author rewrote the history with a force push, you see "The history changed, so this reviews the whole pull request."

To read everything again, choose **Run AI review again**.
