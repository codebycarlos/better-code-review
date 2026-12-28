# Coming back to a review

For when you reviewed a pull request and the author has pushed again.

## See the changes since your review

On the **Conversation** tab of an open pull request, press **View changes since my review**, beside GitHub's **View reviewed changes** on your newest review. It opens GitHub's own page for the commits added since, where you can comment. It needs no helper and sends nothing.

There is no link when nothing is new, or when the branch was rewritten (rebase, amend or squash) after your review. If the author only merged the main branch in, GitHub's page can say "Nothing to show". There is no link on the Overview preview.

## See the changes since a comment

On the **Conversation** tab, open the three-dot menu of a comment you posted and choose **View changes since this comment**. It opens the commits added since the review that comment was sent with, at its file. Replies have no such item, and neither does anything after the branch was rewritten.

## Set the status

| Status | Meaning |
|---|---|
| Open | Not dealt with yet |
| Addressed | You are happy with it. Private to you |
| Resolved | Resolved on GitHub, for everyone |

Replying never changes the status. If someone replies after you choose **Addressed**, it stays Addressed with a **New reply** tag, and the conversation is back on the list.

**Resolved** presses GitHub's own **Resolve conversation** button. If GitHub does not offer you that button, there is no such choice. To unresolve, choose **Open** or **Addressed**.

## See which conversations need another look

This needs the [helper](getting-started.md#install-the-helper).

Once your review is submitted, the comment side of the bar in **Files changed** tracks the conversations you started where:

- someone else spoke last, or
- the code under your comment changed and nobody has replied

The arrows go through them in the order the page shows them. A conversation leaves the list when you reply, or set its status to **Addressed** or **Resolved**.

An author can also address a comment by changing a different line. The bar cannot see that, but **Check changes with AI** can look for it.

## Check if a comment was addressed

Press **Check changes with AI** at the end of a thread you started. The button appears once there is a newer commit or reply. It needs the [helper](getting-started.md#install-the-helper), and an AI connected under **Your AI** in Preferences.

![A posted comment with an AI answer saying it looks addressed.](../images/looks-addressed.png)

The answer is one of: looks addressed, partly addressed, not addressed yet, could not tell. Nothing is posted and the thread stays open.

To check every comment, open **Review tools** and choose **Check changes with AI**.

## Review only the new commits

This needs the [helper](getting-started.md#install-the-helper) and an AI, or your own review command. When there are commits since your last submitted review, open **Review tools** and choose **Review new commits with AI**. It asks first, then reviews what changed since that review.

![The Review tools menu after new commits, with Check changes with AI, Run AI review and Review new commits.](../images/coming-back.png)

After a force push, it reviews the whole pull request again.

For the item to appear, your own review command has to accept `{since}`. If you have no command, your [connected AI](../../interface/INTERFACE.md) has to offer `review_since`. See [the reviewer contract](../reviewer-contract.md).
