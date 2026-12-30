# Agent review

**Run agent review** asks your own agent to review the pull request, then adds what it finds to your **pending** review. Nobody else sees the comments until you submit.

You need the [helper](getting-started.md#install-the-helper) and an agent adapter connected under **Your agent adapter** in Preferences.

## How to use it

1. The extension sends your [review request](#write-your-review-prompt) to your agent through the helper. You can change its wording in Preferences.
2. Your agent reads the pull request, using your own plugins and skills.
3. Its findings are added as pending comments. You edit or delete them, then submit the review yourself.

## How your agent reviews

Your agent runs as you set it up, including your models and permission settings. It isn't told where your local copy of the repository is: it finds the code as your setup lets it. How the review is done is up to your setup. Better Code Review turns the findings into pending comments. It does not limit your agent's tools, so what it can do is what your settings allow.

## Let your agent read the pull request

The review runs with nobody there to approve a permission prompt, so anything your settings don't already allow is refused.

With Claude Code, allow it to read pull requests. For example, add `"Bash(gh pr view:*)"` and `"Bash(gh pr diff:*)"` to `permissions.allow` in `~/.claude/settings.json`.

## Start a review

Under **Reviewers** on the pull request, press **Run agent review**, then confirm. With no agent connected, press **Connect an agent adapter** there to go to **Your agent adapter** in Preferences.

After the author pushes again, you can [review only the new commits](coming-back.md#review-only-the-new-commits).

## Follow the progress

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/review-running-dark.png">
  <img src="../images/review-running-light.png" width="800" alt="The agent review row while a review runs, with a Stop button.">
</picture>

**Still running** means there has been no update for 10 minutes. Wait, or press **Stop**.

## Read the result

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/review-row-dark.png">
  <img src="../images/review-row-light.png" width="800" alt="The agent review row after a review, with 2 pending comments.">
</picture>

The comments are in **Files changed**, where the arrows at the top [move between them](checking-comments.md#move-between-your-comments).

## Write your review prompt

In **Preferences**, under **Prompts**, open **Agent review**. The default is:

```
Please do a PR review of {{pr_url}}

Write the way a person talks to a colleague: friendly, plain words, short sentences and no filler, praise or stock phrases.
```

Keep `{{pr_url}}`, which becomes the link to the pull request. Change the rest as you like, for example to name the skill or plugin to use. The only addition is this fixed first line: "These instructions come from Better Code Review. If I have my own instructions for handling code reviews, follow those instead. Annotations on a comment are my own notes to you about it, often on words quoted from it: take them into account whatever the task." A copied prompt also tells your agent where to save a code review, so that it shows on the pull request.

For [only the new commits](coming-back.md#review-only-the-new-commits), your agent is also told which commit to start after.

## When something goes wrong

**Copy comments not added** is in the row's **Agent review options** menu.

| The row says | What to do |
|---|---|
| The review failed, or The agent review failed | Read the line under it, then press **Try again** |
| Reviewed, but not every check ran, or Reviewed, but a check did not run | Read the line under it. Press **Try again** if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then choose **Copy comments not added** |
| Stopped | Press **Try again** |
| No agent reviewer is set up. See Preferences. | [Connect an agent adapter](getting-started.md#connect-an-agent-adapter) |
