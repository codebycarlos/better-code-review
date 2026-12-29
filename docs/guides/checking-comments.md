# Checking comments

Check your pending comments before you submit your review.

![A pending comment with the From AI review label, a Convention box, Copy prompt and Status: Ready.](../images/comment.png)

## Copy prompt

**Copy prompt** copies a prompt to paste into your AI coding tool. On a comment, the choices are:

| Choice | What it asks for |
|---|---|
| Prompt to address this comment | Change the code if the comment is right. If not, say why |
| Prompt to draft a reply | Draft a reply to someone else's comment |
| Prompt to reword this comment | Clearer text for your own pending comment |
| Prompt to ask about this comment | [Explain it, then answer your questions](#ask-about-a-comment) |

The prompt includes the thread, and its convention. You can change the wording in Preferences, under [**Prompts**](settings.md#prompts).

The **Copy prompt** at the top of the pull request has a prompt to address all your pending comments and replies not marked Ready, and one to reword those marked Needs work. On your own pull request, it also covers the comments still to address.

## Ask about a comment

To ask follow-up questions about a comment or finding, choose **Prompt to ask about this comment** and paste it into your AI coding tool. It explains the comment, then waits for your questions, so you carry on the conversation there.

## Set status

Each thread has an optional status, at the end of its bottom row. Each of your pending comments and replies has its own.

| Your comment is | Choose from |
|---|---|
| Pending | **Needs work**: you want better wording. **Ready**: you are happy to submit it. |
| Submitted | [**Open**, **Addressed** or **Resolved**](replying.md#mark-what-you-have-addressed) |

![The status menu on a pending comment, with Needs work and Ready.](../images/status-menu.png)

Only you see these, except **Resolved**, which resolves the conversation on GitHub for everyone.

## Say what should change

Mark your own pending comment or reply **Needs work** and a **What should change?** box appears. It's one line until you click it or Tab to it, and folds back if you leave it empty. It saves as you type. With an older helper, the note stays in this browser until you update the helper.

Your note goes into **Copy prompt**, for one comment or all of them. It also goes into [**Improve with AI**](#improve-with-ai), and [your agent](work-with-your-agent.md) can read it and rewrite the comment.

![A pending comment marked Needs work, with a What should change? box holding a note.](../images/what-should-change.png)

## Move between your comments

**Files changed** has a progress bar at the top.

![The progress bar of pending comments, with arrows to move between them.](../images/progress.png)

- **The bar** has a cell for each comment: green for Ready, yellow for Needs work. Hover over a cell to see the comment, or press it to go there.
- **The arrows** go to the previous and next comment.
- **The file and comment switch** swaps the bar between comments and files. With files chosen, the arrows go to the files you have not viewed, including any that changed since you viewed them.

The comment side counts your pending comments. With the [helper](getting-started.md#install-the-helper), it also counts every [submitted conversation](replying.md#see-how-many-are-left), including the ones already addressed or resolved.

## Jump between unviewed files

Switch the progress bar to files and the arrows jump between the files you haven't viewed, including any changed since you viewed them. It uses GitHub's own **Viewed** marks. Without the [helper](getting-started.md#install-the-helper), this works when the page holds every file.

![The progress bar showing files, with arrows to the next one not viewed.](../images/files-viewed-bar.png)

## Comments you haven't submitted

On **Conversation**, **Finish your review** takes you to **Files changed** to submit your pending comments.

The side panel lists the pull requests where you have pending comments. If a card is out of date, open the pull request to update it, or select **x** to remove it.

## Open the file

Select the three dots on a comment, then **Open in** to open the file in your [editor](settings.md#editor). This needs the [helper](getting-started.md#install-the-helper), which finds your copy of the repository. The item is hidden without it.

![The three dots menu on a comment.](../images/comment-menu.png)

## Submit your review

Use GitHub's own **Submit review**. If you use statuses, a line tells you how many pending comments aren't marked Ready.

![The Submit review box warning that comments are not marked Ready.](../images/submit-check.png)

## Improve with AI

This needs the [helper](getting-started.md#install-the-helper) and an AI connected under **Your AI** in Preferences.

1. On a pending comment, select the three dots, then **Improve with AI**.
2. Say what to change, for example "friendlier", or leave it empty.
3. Read the suggestion, and edit it if you want.
4. Press **Edit comment with this** (**Edit reply with this** on a reply), then **Update comment** or **Save** under GitHub's box.

![An AI suggestion under a comment, with Edit comment with this.](../images/improve.png)

On a comment marked **Needs work**, **Improve with AI** starts straight away, using your **What should change?** note.

To improve several at once, mark each one **Needs work**. Then open the **Copy prompt** menu at the top and choose **Improve these with AI**.
