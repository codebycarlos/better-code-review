# Coming back to a review

For when you reviewed a pull request and the author has pushed again.

## See the changes since your review

On the **Conversation** tab of an open pull request, press **View changes since my review**, beside GitHub's **View reviewed changes** on your newest review. It opens GitHub's own page for the commits added since, where you can comment. It needs no helper and sends nothing.

There is no link when nothing is new, or when the branch was rewritten (rebase, amend or squash) after your review. If the author only merged the main branch in, GitHub's page can say "Nothing to show". There is no link on the Overview preview.

## See the changes since a comment

On the **Conversation** tab, open the three-dot menu of a comment you posted and choose **View changes since this comment**. It opens the commits added since the review that comment was sent with, at its file. Replies have no such item, and neither does anything after the branch was rewritten.

## Check if a comment was addressed

Press **Check with AI** under a comment you posted. The button appears once there is a newer commit or reply, and needs an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

![A posted comment with an AI answer saying it looks addressed.](../images/looks-addressed.png)

The answer is one of: looks addressed, partly addressed, not addressed yet, could not tell. Nothing is posted and the thread stays open.

To check every comment, open **Actions** and choose **Check with AI what was addressed**.

## Mark a comment as addressed

Press **Set status**, then **Addressed**. **Clear status** removes it.

## Review only the new commits

Open **Actions** and choose **Review new commits with AI**. It reviews what changed since the last review you submitted.

![The Actions menu after new commits, with Run AI review again and Review new commits with AI.](../images/coming-back.png)

Your review command has to accept `{since}` for this to appear. See [the reviewer contract](../reviewer-contract.md).

After a force push, the whole pull request is reviewed again.
