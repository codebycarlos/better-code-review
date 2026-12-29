# AI review

**Run AI review** asks your own Claude Code or Codex to review the pull request, then adds what it finds to your **pending** review. Nobody else sees the comments until you submit.

You need the [helper](getting-started.md#install-the-helper) and one of these:

- an AI connected under **Your AI** in Preferences
- your own [`review` command](connect-your-own-reviewer.md), which is used first if you have both

## How your AI reviews

Claude Code or Codex gets your [review request](#write-your-review-prompt) and runs as you set it up, with your plugins, skills, models and permission settings. It runs in your local copy of the repository if you set its [folder](settings.md#repository-folders). How the review is done is up to your setup. Better Code Review only turns the findings into pending comments, and asks your AI not to post anything itself. It does not limit your AI's tools, so what it can do is what your settings allow.

## Let your AI read the pull request

The review runs with nobody there to approve a permission prompt, so anything your settings don't already allow is refused.

- **Claude Code:** allow it to read pull requests. For example, add `"Bash(gh pr view:*)"` and `"Bash(gh pr diff:*)"` to `permissions.allow` in `~/.claude/settings.json`.
- **Codex:** its settings must let it run `gh` with network access. See the [Codex adapter](../../helper/adapters/codex/README.md#reviews).

## Start a review

Under **Reviewers** on the pull request, press **Run AI review**, then confirm. With no AI connected and no `review` command, press **Connect an AI** there to go to **Your AI** in Preferences.

After the author pushes again, you can [review only the new commits](coming-back.md#review-only-the-new-commits).

You can run three reviews at once, one for each pull request. A review stops after 45 minutes.

## Follow the progress

![The AI review row while a review runs, with a Stop button.](../images/review-running.png)

**Still running** means there has been no update for 10 minutes. Wait, or press **Stop**.

## Read the result

![The AI review row after a review, with 2 pending comments.](../images/review-row.png)

The comments are in **Files changed**, where the arrows at the top [move between them](checking-comments.md#move-between-your-comments).

## Write your review prompt

In **Preferences**, under **Prompts**, open **AI review request**. The default is:

```
Please do a PR review of {{pr_url}}
```

Keep `{{pr_url}}`, which becomes the link to the pull request. Add your own words, for example "Look hardest at the tests."

## When something goes wrong

**Copy comments not added**, **Read the answer** and **Edit prompt** are in the row's **AI review options** menu.

| The row says | What to do |
|---|---|
| The review failed, or The AI review failed | Read the line under it, then press **Try again** |
| Reviewed, but not every check ran, or Reviewed, but a check did not run | Read the line under it. Press **Try again** if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then choose **Copy comments not added** |
| The AI ran but did not save a review | Choose **Read the answer** to see what the reviewer printed. Choose **Edit prompt** if the prompt did not ask for a review |
| Stopped, or Review cancelled | Press **Try again** |
| Set the folder of this repository in Preferences, under Repository folders. | Add it under [Repository folders](settings.md#repository-folders) |
| Three reviews are already running. Wait for one to finish. | Wait |
| No AI reviewer is set up. See Preferences. | Connect an AI, or [your own reviewer](connect-your-own-reviewer.md) |
