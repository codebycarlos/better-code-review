# Coming back to a review

For when you reviewed a pull request and the author has pushed again.

## See the changes since your review

On the **Conversation** tab of an open pull request, press **View changes since my review**, beside GitHub's **View reviewed changes** on your newest review. It opens GitHub's own page for the commits added since, where you can comment. It needs no helper and sends nothing.

There is no link when nothing is new, or when the branch was rewritten (rebase, amend or squash) after your review. If the author only merged the main branch in, GitHub's page can say "Nothing to show". There is no link on the Overview preview.

## See the changes since a comment

On the **Conversation** tab, open the three-dot menu of a comment you posted and choose **View changes since this comment**. It opens the commits added since the review that comment was sent with, at its file. Replies have no such item, and neither does anything after the branch was rewritten.

## Check if a comment was addressed

Press **Check changes with AI** at the end of a thread you commented on. The button appears once there is a newer commit or reply, and needs an AI connected under **Your AI** in Preferences.

![A posted comment with an AI answer saying it looks addressed.](../images/looks-addressed.png)

The answer is one of: looks addressed, partly addressed, not addressed yet, could not tell. Nothing is posted and the thread stays open.

To check every comment, open **Review tools** and choose **Check changes with AI**.

## Mark a comment as addressed

On a comment you posted, press **Mark addressed**. The button then reads **Addressed**: press it again to clear it.

## Review only the new commits

When there are commits since your last submitted review, open **Review tools** and choose **Review new commits with AI**. It asks first, then reviews what changed since that review.

![The Review tools menu after new commits, with Check changes with AI, Run AI review and Review new commits with AI.](../images/coming-back.png)

After a force push, it reviews the whole pull request again.

For the item to appear, your own review command has to accept `{since}`. If you have no command, your [connected AI](../../interface/INTERFACE.md) has to offer `review_since`. See [the reviewer contract](../reviewer-contract.md).
