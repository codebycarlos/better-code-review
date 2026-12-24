# AI review

An AI review reads a pull request and adds comments to your **pending** review. Nobody else sees them until you submit.

You need two things first:

- [an AI reviewer](connect-your-own-reviewer.md)
- a clone of the repository, with its folder set under [Repository folders](settings.md#repository-folders)

## Start a review

Under **Reviewers** on the pull request, press **Run AI review**. It is also in **Actions**.

![The Actions menu with Delete all AI comments and Run AI review again.](../images/actions-menu.png)

You can run three reviews at once, one for each pull request. A review stops after 45 minutes.

## Follow the progress

![The AI review row saying Reviewing, Checking the conventions, 3 of 12, with a Stop button.](../images/review-running.png)

**Still running** means there has been no update for 10 minutes. It may still finish, or you can press **Stop**.

## Read the result

![The AI review row after a review, with 2 pending comments and Checked 12 conventions.](../images/review-row.png)

The comments are in **Files changed**. A new review does not repeat a comment that is already there.

If GitHub refused some comments, the row says how many. **Copy comments not added** is in the row's **Actions**.

On a merged or closed pull request, no comments are added. The findings are on the **Checks** tab.

## See what was checked

The **Checks** tab lists what the review checked, what it did not check, and why. Problems come first.

![The AI review table on the Checks tab, with a row for each check.](../images/checks-list.png)

## Write your review prompt

In **Preferences**, open **AI review prompt**. The default is:

```
Please do a PR review of {{pr_url}}
```

Keep `{{pr_url}}`, which becomes the link to the pull request. Add your own words, for example "Look hardest at the tests."

## When something goes wrong

| The row says | What to do |
|---|---|
| The AI review failed | Read the reason under it, then press **Try again** |
| Reviewed, but not every check ran | See the Checks tab for what is missing |
| The AI review finished, but saved no review | Press **Read the answer** to see what the reviewer wrote. The prompt may not have asked for a review |
