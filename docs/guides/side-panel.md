# Side panel

Shows two lists: your unfinished work, then your GitHub inbox. It needs no helper.

Select the extension icon in the toolbar, or press Alt+Shift+R. Select the icon again to close it. On Chrome 141 or later, press Alt+Shift+R again to close it.

## Top and foot of the panel

The switch turns the extension off, and GitHub goes back to normal. The panel still works. The gear button beside it opens [Preferences](settings.md).

A warning appears when something needs putting right: the helper is a different version, or GitHub is signed out on this computer. Under the two lists, one line offers **Set up the helper (optional)**, or **Connect your AI (optional)** once you have the helper. Dismiss it and neither comes back.

At the foot are **Give feedback**, **Report a bug**, **Terms of use** and the keyboard shortcut.

## Tour

A tour with made-up data starts when you first turn the extension on. It shows what the extension adds to a pull request and how to use it. Each step holds a working example with made-up data that you can try, and **Reset** puts it back. Nothing is saved or sent, though **Copy prompt** puts an example prompt on your clipboard. To see it again, open Preferences and press **Replay tour**.

<img src="../images/tour.png" width="360" alt="A step of the tour in the side panel, showing an example comment.">

## Not submitted yet

The pull requests you have something unfinished on, newest first:

- Pending comments you have not submitted, with how many are marked Needs work or Ready
- Private notes
- Replies you have written and not sent
- An AI review from the AI you connected: while it runs, and once it ends until you open the pull request. A card listed for something else keeps showing how it ended. Reviews by your own `review` command are not listed

<img src="../images/side-panel.png" width="360" alt="The side panel with one unfinished pull request above an inbox of pull requests that need you.">

The list comes from the pull requests you have opened in this browser, under the GitHub account you used last. A pull request you have not opened here is not on it.

A count goes down or away when a page shows it for certain: GitHub's own number of pending comments, or a complete Conversation tab with no pending review. After you submit or delete a review somewhere else, open the pull request to update the list.

Select a card to open the pull request, on **Files changed** when it has pending comments. The list shows five cards, then **Show all**. The **×** icon takes a card off the list and keeps your notes and replies. Select **Undo** to put it back. It comes back when you open the pull request again.

## Inbox

The pull requests GitHub says need you:

| Section | What is in it |
|---|---|
| **Needs your review** | Someone is waiting for your review |
| **Needs action** | Your own pull request is stuck, for example on merge conflicts |
| **Ready to merge** | Your own pull request can be merged |

It is the same list as [GitHub's inbox](https://github.com/pulls/inbox), read with the GitHub sign-in of this browser. It leaves out requests for your teams, drafts, and anything waiting on someone else. Like GitHub's page, it shows pull requests updated in the last month. A reply to your comment on someone else's pull request has no section here. To find those, see [Coming back to a review](coming-back.md#see-which-conversations-need-another-look).

A section with more than 10 shows 10, then **Show all**. A long section is read up to 100 pull requests. When GitHub counts more than the Inbox could read, the section says so.

A pull request is listed once. If you have unfinished work on it, it stays in the first list and says which section it is in, and why.

Before you have turned the extension on, the panel shows one button, **Read and turn on**, in place of the Inbox.

If you are signed out, **Sign in to GitHub** opens in a new tab. Opening a pull request that is already in your tab leaves the page where it is, unless the card goes to **Files changed** and you are on another of its tabs.

It reads GitHub when you open the panel, when you come back to it after 2 minutes and when you press **Refresh**. A read that failed is tried again the next time, without the 2 minute wait. Nothing is read while the panel is closed. If GitHub asks it to slow down, it waits 10 minutes before reading by itself again.

GitHub does not document how to read this list, so it can stop working without warning. The Inbox then says it cannot read it, with **Try again**. When it cannot reach GitHub, or GitHub asks it to slow down, it says which, and how old the list is. If your company uses single sign-on and yours has run out, some pull requests may be missing without a message. Check GitHub's inbox when it matters.

After you switch GitHub account, the two lists can differ until you open a GitHub page.
