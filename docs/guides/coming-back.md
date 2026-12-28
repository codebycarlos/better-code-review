# Coming back to a review

For when the author has pushed again after your review.

## See the changes since your review

On the **Conversation** tab of an open pull request, press **View changes since my review**, beside GitHub's **View reviewed changes** on your newest review. It opens the commits added since on GitHub, where you can comment.

There is no link when nothing is new, or when the branch was rewritten (rebase, amend or squash) after your review.

## See the changes since a comment

On the **Conversation** tab, open the three-dot menu of a comment you posted and choose **View changes since this comment**. Replies do not have it, and the same limits apply.

## Set the status

| Status | Meaning |
|---|---|
| Open | Not dealt with yet |
| Addressed | You are happy with it. Private to you |
| Resolved | Resolved on GitHub, for everyone |

If someone replies after you choose **Addressed**, a **New reply** tag appears and the conversation is back on the list below.

To unresolve, choose **Open** or **Addressed**.

## See which conversations need another look

This needs the [helper](getting-started.md#install-the-helper).

Once your review is submitted, the comment side of the bar in **Files changed** tracks the conversations you started where:

- someone else spoke last, or
- the code under your comment changed and nobody has replied

A conversation leaves the list when you reply, or set it to **Addressed** or **Resolved**.

The bar cannot see a fix made on a different line. **Check changes with AI** can look for one.

## Check if a comment was addressed

This needs the [helper](getting-started.md#install-the-helper) and an AI connected under **Your AI** in Preferences.

Once there is a newer commit or reply, press **Check changes with AI** at the end of a thread you started. To check every comment, choose it from the **Copy prompt** menu.

![A posted comment with an AI answer saying it looks addressed.](../images/looks-addressed.png)

The answer is one of: looks addressed, partly addressed, not addressed yet, could not tell. Only you see it.

## Review only the new commits

This needs the [helper](getting-started.md#install-the-helper) and an AI, or your own review command. When there are commits since your last submitted review, press **Review new commits with AI** under **Reviewers**.

After a force push, it reviews the whole pull request again.

If the button is missing, your review command has to accept [`{since}`](../reviewer-contract.md), or your connected AI has to offer [`review_since`](../../interface/INTERFACE.md).
