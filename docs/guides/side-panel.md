# Side panel

Lists your unfinished work, then the pull requests GitHub says need you.

To open or close it, select the extension icon in the toolbar or press Alt+Shift+R. Before Chrome 141, the shortcut only opens it.

The gear button at the top opens [Preferences](settings.md).

## Tour

A tour with made-up data opens in its own tab when you first turn the extension on. It shows what you can do with an agent connected, and each step has one thing to try. To see it again, open Preferences and press **Take the tour**.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/tour-dark.png">
  <img src="../images/tour-light.png" width="800" alt="The first step of the tour: the Run agent review button.">
</picture>

## Not submitted yet

The pull requests you have something unfinished on, newest first:

- Pending comments, with how many are marked Needs rewording or Ready
- Replies you have written and not sent
- An agent review by your connected agent, until you open the pull request after it ends

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/side-panel-dark.png">
  <img src="../images/side-panel-light.png" width="360" alt="The side panel with one unfinished pull request above an inbox of pull requests that need you.">
</picture>

Only pull requests you have opened in this browser are listed. If you submit or delete a review somewhere else, open the pull request to update the list.

The **×** icon takes a card off the list and keeps your replies. It comes back when you select **Undo** or open the pull request again.

## Inbox

| Section | What is in it |
|---|---|
| **Needs your review** | Someone is waiting for your review |
| **Needs action** | Your own pull request is stuck, for example on merge conflicts |
| **Ready to merge** | Your own pull request can be merged |

This comes from [GitHub's inbox](https://github.com/pulls/inbox), using this browser's GitHub sign-in. It covers pull requests updated in the last month, without team requests or drafts. For replies to your comments on someone else's pull request, see [Coming back to a review](coming-back.md).

A pull request with unfinished work stays in the first list, labelled with its Inbox section.

The Inbox updates when you open the panel, or come back to it after 2 minutes. Press **Refresh** to update it sooner.

If your company's single sign-on has expired, some pull requests may be missing without a message. Check GitHub's inbox when it matters.
