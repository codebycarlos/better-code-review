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

The prompt includes the thread, its convention and your private note. You can change the wording in Preferences, under [**Prompts**](settings.md#prompts).

The **Copy prompt** at the top of the pull request covers all your pending comments not marked Ready. On your own pull request, it also covers the comments still to address.

## Set status

Each thread has an optional status, at the end of its bottom row.

| Your comment is | Choose from |
|---|---|
| Pending | **Needs work**: you want better wording. **Ready**: you are happy to submit it |
| Submitted | [**Open**, **Addressed** or **Resolved**](replying.md#mark-what-you-have-addressed) |

Only you see these, except **Resolved**, which resolves the conversation on GitHub for everyone.

## Move between your comments

**Files changed** has a progress bar at the top.

- **The bar** has a cell for each comment: green for Ready, yellow for Needs work. Hover over a cell to see the comment, or press it to go there.
- **The arrows** go to the previous and next comment.
- **The file and comment switch** chooses what the bar tracks. With files chosen, the arrows go to the files you have not viewed, including any that changed since you viewed them.

With the [helper](getting-started.md#install-the-helper), the bar also tracks:

| Pull request | Comments tracked |
|---|---|
| Yours | [Submitted conversations](replying.md#see-how-many-are-left), then your pending comments |
| Someone else's, after you submit | [Conversations you started that need another look](coming-back.md#see-which-conversations-need-another-look) |

To track others, choose them under **Comments to track**, the arrow by the counter.

## Comments you haven't submitted

On **Conversation**, **Finish your review** takes you to **Files changed** to submit your pending comments.

The side panel lists the pull requests where you have pending comments. If a card is out of date, open the pull request to update it, or select **x** to remove it.

## Private notes

Select the three dots on a comment, then **Add private note**. Notes are saved in your browser, not on GitHub.

![A private note on a comment.](../images/private-note.png)

The same menu can open the file in your [editor](settings.md#editor).

![The three dots menu on a comment.](../images/comment-menu.png)

## Submit your review

Use GitHub's own **Submit review**. If you use statuses, a line tells you how many pending comments aren't marked Ready.

After an [AI review](ai-review.md), **Insert AI summary** puts its summary in the box for you to edit.

![The Finish your review box with Insert AI summary.](../images/submit-check.png)

## Improve with AI

This and **Ask AI** need the [helper](getting-started.md#install-the-helper) and an AI connected under **Your AI** in Preferences.

1. On a pending comment, select the three dots, then **Improve with AI**.
2. Say what to change, for example "friendlier", or leave it empty.
3. Read the suggestion, and edit it if you want.
4. Press **Put in comment box**, then **Update comment** or **Save** under GitHub's box.

![An AI suggestion under a comment, with Put in comment box.](../images/improve.png)

To improve several at once, mark each one **Needs work**. Then open the **Copy prompt** menu at the top and choose **Improve comments with AI**.

## Ask AI about a comment

Select the three dots, then **Ask AI about this comment**. Only you see the answer. It can be wrong, so check the code.

![A question to the AI about a comment, with its answer.](../images/ask-ai.png)
