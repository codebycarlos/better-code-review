# AI review

An AI review reads a pull request and can add comments to your **pending** review. Nobody else sees them until you submit. You check, change or delete them first.

The extension does not review code itself. It starts your AI reviewer and shows what the reviewer saved. First, [connect a reviewer](connect-your-own-reviewer.md), then connect your AI under **Your AI** in Preferences. Until then, the **AI review** row and the AI menu items are not drawn. A pull request with a saved AI review still shows it.

## Start a review

Open the pull request. Under **Reviewers**, find the AI review row and press **Run AI review**. A box asks you to confirm. Press **Run AI review** there too.

- You need a clone of the repository on your computer. Tell the extension where it is, under [Repository folders](settings.md#repository-folders).
- Only one review of a pull request can run at a time. At most three reviews run at once.
- An AI review never submits your review.
- On a merged or closed pull request, the review adds no comments. The **Checks** tab shows what it checked.

You can also start one from **Actions**, with **Run AI review** or **Run AI review again**. The row has its own **Actions** button too, with what you can do with the last review.

![The Actions menu with Delete all AI comments and Run AI review again.](../images/actions-menu.png)

## Write your review prompt

The prompt is what your reviewer is asked to do. Open **Preferences**, then **AI review prompt**. The default is:

```
Please do a PR review of {{pr_url}}
```

`{{pr_url}}` becomes the link to the pull request. **What is sent** shows the result before you save. **Insert PR link** adds the placeholder, and **Reset to default** goes back.

You can add your own words, for example "Look hardest at the tests." What your reviewer does with them depends on the reviewer.

The prompt must include `{{pr_url}}`. It can be 4,000 characters long, and it cannot start with `/`. If something is wrong, a message says why, and you cannot save yet.

A review that is already running keeps the old prompt.

## Follow the progress

![The AI review row saying Reviewing, Checking the conventions, 3 of 12, with a Stop button.](../images/review-running.png)

| The row says | Meaning |
|---|---|
| Not reviewed | No AI review of this pull request yet |
| Reviewing | The review is running. The words after it come from your reviewer |
| Still running | No update for 10 minutes. It may still finish. Press **Stop** if you do not want to wait |
| Reviewed at a commit | The review of that commit is done |
| New commits since the review | The author pushed again. See [Coming back to a review](coming-back.md) |

A review that runs for 45 minutes is stopped.

## Read the result

![The AI review row after a review, with 2 pending comments and Checked 12 conventions.](../images/review-row.png)

Pending comments are in **Files changed**. The **Checks** tab names each finding. If GitHub refused some comments, the row says how many, and its **Actions** button has **Copy comments not added**.

A new review does not add a comment that is already on the pull request.

## See what was checked

Open the **Checks** tab. Your reviewer says what it checked, what it did not check, and why. Lines that failed come first. The **Conventions** line opens to show each convention, broken ones first. A finding links to its comment. If the checks could not be read, press **Try again**.

![The AI review table on the Checks tab, with a row for each check.](../images/checks-list.png)

## When something goes wrong

| The row says | What to do |
|---|---|
| The review failed, or The AI review failed | Read the line under it. It comes from your reviewer or the helper. Then press **Try again** |
| Reviewed, but not every check ran | Read the Checks tab. Run the review again if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then choose **Copy comments not added** |
| The AI review finished, but saved no review | Press **Read the answer** to see what the reviewer printed. Press **Edit prompt** if the prompt did not ask for a review |
| Stopped, or Review cancelled | Press **Try again** |
| Set the folder of this repository in Preferences, under Repository folders. | Add it under [Repository folders](settings.md#repository-folders) |
| Three reviews are already running. Wait for one to finish. | Wait |
| Your AI is not answering. See Your AI in Preferences. | Open Preferences and connect it again |
| No AI reviewer is set up. See Preferences. | [Connect a reviewer](connect-your-own-reviewer.md) |
