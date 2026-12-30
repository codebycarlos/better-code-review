# Agent review

**Run agent review** asks your own agent to review the pull request. Its findings become **pending** comments, which only you see until you submit your review.

You need the [helper](getting-started.md#install-the-helper) and an [agent adapter](getting-started.md#connect-an-agent-adapter).

## Start a review

Under **Reviewers** on the **Conversation** tab, press **Run agent review**, then confirm. If no agent is connected, the same button offers to connect one.

After the author pushes again, you can [review only the new commits](coming-back.md#review-only-the-new-commits).

## What your agent can do

Your agent runs with your own models, plugins, skills and permissions. Better Code Review does not limit its tools. It isn't told where your local copy of the repository is.

Nobody is there to approve a permission prompt, so a command your agent isn't allowed to run is refused. Claude Code runs in auto permission mode, which can still refuse some commands. If it can't read the pull request, add `"Bash(gh pr view:*)"` and `"Bash(gh pr diff:*)"` to `permissions.allow` in `~/.claude/settings.json`.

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

Select **2 pending comments** to go to them in **Files changed**, where the arrows [move between them](checking-comments.md#move-between-your-comments). To run the review again, press the **Re-run agent review** icon.

## Conventions

Your agent checks conventions. Better Code Review shows what it reports. When a finding rests on a convention, it shows in a box under the comment, which only you can see. Open it for the explanation and source, if your agent gave them. [The adapter interface](../../interface/INTERFACE.md#reviews) says how an adapter reports one.

## Write your review prompt

In **Preferences**, under **Prompts**, open **Agent review**. The default is:

```
Please do a PR review of {{pr_url}}

Write the way a person talks to a colleague: friendly, plain words, short sentences and no filler, praise or stock phrases.
```

Keep `{{pr_url}}`, which becomes the link to the pull request. Change the rest as you like, for example to name a skill to use. See [Prompts](settings.md#prompts) for what is added to every prompt.

## When something goes wrong

| The row says | What to do |
|---|---|
| The review failed, or The agent review failed | Read the line under it, then press **Try again** |
| Reviewed, but a check did not run, or Reviewed, but this check did not run | Read the line under it. Press **Try again** if you need the missing check |
| 1 of 2 comments were added | Read the reason under it, then open **Agent review options** and choose **Copy comments not added** |
| Stopped | Press **Try again** |
| No agent reviewer is set up | [Connect an agent adapter](getting-started.md#connect-an-agent-adapter) |
| Agent review is unavailable here: `gh` is signed in as another account | Run `gh auth login` and sign in as the account you use on GitHub |
