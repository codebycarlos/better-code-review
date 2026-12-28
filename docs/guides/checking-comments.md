# Checking comments

For when you have pending comments and want to check them before you submit.

![A pending comment with the From AI review label, a Convention box, Copy prompt and Status: Ready.](../images/comment.png)

**From AI review** marks a comment that an AI review added. The **Convention** box shows the [team convention](conventions.md) behind it.

## Copy prompt

**Copy prompt** copies a prompt to paste into your AI coding tool. With one choice, the button copies at once.

On a comment:

| Choice | What it asks for |
|---|---|
| Prompt to address this comment | Change the code if the comment is right. If not, say why |
| Prompt to draft a reply | Draft a reply to someone else's comment |
| Prompt to reword this comment | Clearer text for your own pending comment, checked against the code |

The prompt includes the comment, its thread, its convention and your private note. You can change the wording in Preferences, under [**Prompts**](settings.md#prompts).

For many comments at once, use the **Copy prompt** beside **Review tools**. It covers your pending comments not marked Ready and, on your own open pull request, the comments still to address.

On **Files changed** and under a comment, **Copy prompt** and **Improve with AI** are icons. Hover over one to see its name.

## Set status

Each thread has one status, at the end of its bottom row.

| Your comment is | Choose from |
|---|---|
| Pending | **Needs work**: you want better wording. **Ready**: you are happy to submit it |
| Submitted | **Open**, **Addressed** or **Resolved** |

Statuses are optional. All are private except **Resolved**, which resolves the conversation on GitHub for everyone. See [Address the comments](replying.md#mark-what-you-have-addressed) and [Coming back to a review](coming-back.md).

## Move between your comments

**Files changed** has a progress bar in GitHub's own row at the top. It stays there as you scroll.

- **The bar** has a cell for each comment: green for Ready, yellow for Needs work. Hover over a cell, or move to it with the keyboard, to see the comment. Press it to go there. With many comments, one cell stands for several.
- **The arrows** go to the previous and next comment, in the order the page shows them, opening closed files on the way.
- **The file and comment buttons** choose what the bar tracks. Your choice is remembered.

With files chosen, the bar shows how many you have viewed. The arrows go to files you have not viewed, or through all of them once you have. A file that changed since you viewed it counts as not viewed.

What the comment side tracks depends on the pull request:

| Pull request | Comments tracked |
|---|---|
| Any, while you have pending comments | Your pending comments |
| Yours, with comments to address | [The comments to address](replying.md#mark-what-you-have-addressed), before any pending ones |
| Someone else's, after you submit | [Conversations you started that need another look](coming-back.md#see-which-conversations-need-another-look) |

To track others, such as every conversation on someone else's pull request, choose them under **Review tools**, **Comments to track**. This needs the helper, and lasts until you leave the pull request.

If a comment is on an older version of the code, a message links to it on **Conversation**.

In a narrow window, GitHub's view controls move into a gear, and **Review tools** becomes an icon.

### Without the helper

The bar shows only what the page can prove. Pending comments and files are counted when GitHub's own number matches. Submitted conversations are not counted, because some may not be on the page.

## Comments you haven't submitted

While you have pending comments, **Finish your review** stands beside **Review tools** on **Conversation** and takes you to **Files changed**. It submits nothing. Pending comments are not posted until you submit them.

The side panel lists the pull requests with comments you haven't submitted. The list comes from what this browser last saw, so it can be out of date. Open the pull request to bring it up to date, or select **x** on its card.

## Private notes

Select the three dots on a comment, then **Add private note**. It is saved in your browser, not on GitHub.

![A private note on a comment.](../images/private-note.png)

The same menu can open the file in your [editor](settings.md#editor).

![The three dots menu on a comment.](../images/comment-menu.png)

## Improve with AI

With AI connected, every pending comment of yours offers **Improve with AI**. When AI is off or not connected, **Review tools** says so and links to Preferences.

This and **Ask AI** need an AI connected under **Your AI** in Preferences, such as the [Claude sample](../../providers/claude/README.md).

1. Select the three dots, then **Improve with AI**.
2. Say what to change, for example "friendlier", or leave it empty.
3. Read the suggestion, and edit it if you want.
4. Press **Put in comment box**, then **Update comment** or **Save** under GitHub's box.

![An AI suggestion under a comment, with Put in comment box.](../images/improve.png)

Your comment on GitHub changes only when you save it, and it stays pending. **Undo** puts the old words back.

To improve several at once, mark each one **Needs work**. Then open **Review tools** and choose **Improve comments with AI**.

## Ask AI about a comment

Select the three dots, then **Ask AI about this comment**. The AI also gets the code around it from your clone. The answer is not shown on GitHub.

![A question to the AI about a comment, with its answer.](../images/ask-ai.png)

It can be wrong, so check the code.

## Delete AI comments

Open **Review tools** and choose **Delete all AI comments**. You cannot undo this.

![A box asking Delete 17 AI comments.](../images/delete-ai-comments.png)

It deletes only pending comments that an AI review added. Comments you wrote or edited stay.

## Submit your review

Use GitHub's own **Submit review**.

![The Finish your review box with Insert AI summary.](../images/submit-check.png)

**Insert AI summary** puts the AI review's summary in the box, and you can edit it. A line tells you if any pending comments aren't marked Ready, and how many need work. You can still submit.
