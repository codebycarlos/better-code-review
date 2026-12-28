# AI review

An AI review reads a pull request and adds comments to your **pending** review. Nobody else sees them until you submit.

The extension does not review code itself. It starts your AI reviewer and shows what the reviewer saved. The reviewer is one of:

- your own `review` command, if you have [set one up](connect-your-own-reviewer.md)
- otherwise the AI you connect under **Your AI** in Preferences

Your connected AI can review without the [helper](getting-started.md#install-the-helper). The helper adds the **From AI review** label, conventions, the items in **Review tools** and reviewing only new commits. Your own `review` command always needs it.

Without a reviewer, the **AI review** row is not drawn, unless the pull request has a saved AI review.

## Start a review

Under **Reviewers** on the pull request, press **Run AI review**. With the helper, it is also in **Review tools**.

![The Review tools menu with Run AI review and Delete all AI comments.](../images/actions-menu.png)

After the author pushes again, you can [review only the new commits](coming-back.md#review-only-the-new-commits).

You can run three reviews at once, one for each pull request. A review stops after 45 minutes.

Each review uses your own AI account. Large pull requests may use more.

## Follow the progress

![The AI review row saying Reviewing, Checking the conventions, 3 of 12, with a Stop button.](../images/review-running.png)

**Still running** means there has been no update for 10 minutes. It may still finish, or you can press **Stop**.

## Read the result

![The AI review row after a review, with 2 pending comments and Checked 12 conventions.](../images/review-row.png)

The comments are in **Files changed**, where the arrows at the top [move between them](checking-comments.md#move-between-your-comments). A new review does not repeat a comment that is already there.

If GitHub refused some comments, the row says how many. **Copy comments not added** is in the row's **Actions**.

On a merged or closed pull request, no comments are added. The findings are on the **Checks** tab.

## See what was checked

The **Checks** tab lists what the review checked, what it did not check, and why. Problems come first.

![The AI review table on the Checks tab, with a row for each check.](../images/checks-list.png)

## Write your review prompt

In **Preferences**, under **Prompts**, open **AI review request**. The default is:

```
Please do a PR review of {{pr_url}}
```

Keep `{{pr_url}}`, which becomes the link to the pull request. Add your own words, for example "Look hardest at the tests."

## When something goes wrong

| The row says | What to do |
|---|---|
| The review failed, or The AI review failed | Read the line under it. It comes from your reviewer or the helper. Then press **Try again** |
| Reviewed, but not every check ran, or Reviewed, but a check did not run | Read the Checks tab. Run the review again if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then choose **Copy comments not added** |
| The AI review finished, but saved no review | Press **Read the answer** to see what the reviewer printed. Press **Edit prompt** if the prompt did not ask for a review |
| Stopped, or Review cancelled | Press **Try again** |
| Set the folder of this repository in Preferences, under Repository folders. | Add it under [Repository folders](settings.md#repository-folders) |
| Three reviews are already running. Wait for one to finish. | Wait |
| Your AI is not answering. See Your AI in Preferences. | Open Preferences and connect it again |
| No AI reviewer is set up. See Preferences. | [Connect a reviewer](connect-your-own-reviewer.md) |
