# Coming back to a review

For when the author has pushed again after your review.

## See the changes since your review

On the **Conversation** tab of an open pull request, press **View changes since my review** on your newest review. It opens the new commits on GitHub, where you can comment.

There is no link when nothing is new, when the branch was rewritten (rebase, amend or squash), or while GitHub hides later items behind **Load more**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/changes-since-dark.png">
  <img src="../images/changes-since-light.png" width="800" alt="The View changes since my review link on your newest review.">
</picture>

## See the changes since a comment

On the **Conversation** tab, open the three-dot menu of a comment you posted and choose **View changes since this comment**. Replies don't have it, and the same limits apply.

## Check if a comment was addressed

This needs the [helper](getting-started.md#install-the-helper) and an [agent adapter](getting-started.md#connect-an-agent-adapter).

Press the agent button on a posted comment, then **Check changes**. To check all of them, choose it from the button at the top.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/coming-back-dark.png">
  <img src="../images/coming-back-light.png" width="800" alt="The menu at the top of a pull request, with Marked comments and Check changes.">
</picture>

The answer is **Looks addressed**, **Partly addressed**, **Not addressed yet** or **Unsure**. Only you see it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/looks-addressed-dark.png">
  <img src="../images/looks-addressed-light.png" width="800" alt="A posted comment with an Agent check box that says Looks addressed and names the commit.">
</picture>

Then [set its status](replying.md#mark-what-you-have-addressed).

## Review only the new commits

This needs the helper and an agent adapter. If you have run an agent review before and there are commits since your last submitted review, press **Review new commits** under **Reviewers**.

After a force push, it reviews the whole pull request again.
