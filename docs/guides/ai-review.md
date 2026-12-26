# AI review

An AI review reads a pull request and adds comments to your **pending** review. Nobody else sees them until you submit.

The extension does not review code itself. It asks the AI you connect under **Your AI** in Preferences and shows what that AI saved. Reviews saved before by your own reviewer command still show, but the command is no longer started. Also, Chrome must have allowed the helper: see step 5 of [Getting started](getting-started.md). Until then, the **AI review** row is not drawn. A pull request with a saved AI review still shows it.

## Start a review

Under **Reviewers** on the pull request, press **Run AI review**. It is also in **Actions**.

![The Actions menu with Delete all AI comments and Run AI review again.](../images/actions-menu.png)

You can run one review at a time for each pull request. The Claude sample stops a review after 45 minutes, reads only the change and reviews the whole pull request each time.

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
| The review failed, or The AI review failed | Read the line under it. It comes from your reviewer or the helper. Then press **Try again** |
| Reviewed, but not every check ran | Read the Checks tab. Run the review again if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then choose **Copy comments not added** |
| Stopped, or Review cancelled | Press **Try again** |
| Your AI is not answering. See Your AI in Preferences. | Open Preferences and connect it again |
| The connected AI does not do this. | Connect one that reviews under **Your AI** |
