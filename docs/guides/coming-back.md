# Coming back to a review

For when the author has pushed again after your review.

## See the changes since your review

On the **Conversation** tab of an open pull request, press **View changes since my review**, beside GitHub's **View reviewed changes** on your newest review. It opens the commits added since on GitHub, where you can comment.

There is no link when nothing is new, or when the branch was rewritten (rebase, amend or squash) after your review.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/changes-since-dark.png">
  <img src="../images/changes-since-light.png" width="800" alt="The View changes since my review link on your newest review.">
</picture>

## See the changes since a comment

On the **Conversation** tab, open the three-dot menu of a comment you posted and choose **View changes since this comment**. Replies do not have it, and the same limits apply.

## Set the status

| Status | Meaning |
|---|---|
| Open | Not dealt with yet |
| Addressed | You are happy with it. Private to you |
| Resolved | Resolved on GitHub, for everyone |

If someone replies after you choose **Addressed**, a **New reply** tag appears and the bar counts the conversation as not done.

To unresolve, choose **Open** or **Addressed**.

## Check if a comment was addressed

This needs the [helper](getting-started.md#install-the-helper) and an AI adapter connected under **Your AI adapter** in Preferences.

Once there is a newer commit or reply, press the AI button beside the emoji button on a comment in a thread you started, then **Check changes**. To check every comment, choose it from the **Copy prompt** menu.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/looks-addressed-dark.png">
  <img src="../images/looks-addressed-light.png" width="800" alt="A posted comment with an AI answer saying it looks addressed.">
</picture>

The answer is one of: looks addressed, partly addressed, not addressed yet, could not tell. Only you see it.

## Review only the new commits

This needs the [helper](getting-started.md#install-the-helper) and an AI. When there are commits since your last submitted review, press **Review new commits with AI** under **Reviewers**.

After a force push, it reviews the whole pull request again.

If the button is missing, your connected AI has to offer [`review_since`](../../interface/INTERFACE.md).
