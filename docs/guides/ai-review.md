# AI review

**Run AI review** asks your own AI to review the pull request, then adds what it finds to your **pending** review. Nobody else sees the comments until you submit.

You need the [helper](getting-started.md#install-the-helper) and an AI adapter connected under **Your AI adapter** in Preferences.

## How to use it

1. The extension sends your [review request](#write-your-review-prompt) to your AI through a downloadable helper. You can change its wording in Preferences.
2. Your AI reads the pull request, using your own plugins and skills.
3. Its findings are added as pending comments. You edit or delete them, then submit the review yourself.

## How your AI reviews

Your AI runs as you set it up, including your models and permission settings. It isn't told where your local copy of the repository is: it finds the code as your setup lets it. How the review is done is up to your setup. Better Code Review only turns the findings into pending comments, and the default request asks your AI not to post anything itself. It does not limit your AI's tools, so what it can do is what your settings allow.

## Let your AI read the pull request

The review runs with nobody there to approve a permission prompt, so anything your settings don't already allow is refused.

With Claude Code, allow it to read pull requests. For example, add `"Bash(gh pr view:*)"` and `"Bash(gh pr diff:*)"` to `permissions.allow` in `~/.claude/settings.json`.

## Start a review

Under **Reviewers** on the pull request, press **Run AI review**, then confirm. With no AI connected, press **Connect an AI adapter** there to go to **Your AI adapter** in Preferences.

After the author pushes again, you can [review only the new commits](coming-back.md#review-only-the-new-commits).

A review stops after 45 minutes.

## Follow the progress

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/review-running-dark.png">
  <img src="../images/review-running-light.png" width="800" alt="The AI review row while a review runs, with a Stop button.">
</picture>

**Still running** means there has been no update for 10 minutes. Wait, or press **Stop**.

## Read the result

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/review-row-dark.png">
  <img src="../images/review-row-light.png" width="800" alt="The AI review row after a review, with 2 pending comments.">
</picture>

The comments are in **Files changed**, where the arrows at the top [move between them](checking-comments.md#move-between-your-comments).

## Write your review prompt

In **Preferences**, under **AI prompts**, open **AI review request**. The default is:

```
Please do a PR review of {{pr_url}}

Return each finding with its file and line, and a short summary. Do not post or submit anything on GitHub: your findings are added to my pending review for me.
```

Keep `{{pr_url}}`, which becomes the link to the pull request. Change the rest as you like, for example to name the skill or plugin to use, or to add "Look hardest at the tests." Nothing else is added to it.

A review of [only the new commits](coming-back.md#review-only-the-new-commits) uses the **AI review of new commits** prompt, which holds your review request and one more line. You can change that too.

## When something goes wrong

**Copy comments not added** is in the row's **AI review options** menu.

| The row says | What to do |
|---|---|
| The review failed, or The AI review failed | Read the line under it, then press **Try again** |
| Reviewed, but not every check ran, or Reviewed, but a check did not run | Read the line under it. Press **Try again** if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then choose **Copy comments not added** |
| Stopped | Press **Try again** |
| No AI reviewer is set up. See Preferences. | [Connect an AI adapter](getting-started.md#connect-an-ai-adapter) |
