# Checking comments

For when you have pending comments and want to check them before you submit.

![A pending comment with the AI review label, a convention, Copy prompt and Set status.](../images/comment.png)

**AI review** marks a comment that an AI review added. The **Convention** box shows the [team convention](conventions.md) behind it.

## Copy prompt

To work on all your pending comments not marked Ready, use the **Copy prompt** beside **Review tools** or in the row that stays at the top. It offers **Prompt to address these comments**, where your coding tool changes the code or says why it is not an issue, and **Prompt to improve the wording**, where it suggests better wording. Both prompts list each comment and include your private notes.

Copies a prompt to paste into your AI coding tool. With one choice, the button copies at once.

| Choice | What it asks for |
|---|---|
| Prompt to address this comment | Change the code if the comment is right. If not, say why |
| Prompt to draft a reply | Draft a reply to someone else's comment |
| Prompt to improve the wording | Better wording for your own pending comment, checked against the code |

The prompt includes the comment, its thread, its convention and your private note.

## Set status

| Status | Meaning |
|---|---|
| Needs work | You want better wording |
| Ready | You are happy to submit your review with it |

A thread has one status. **Copy prompt** and **Set status** stand at the right end of the thread, on the **Resolve conversation** line where GitHub shows one.

Statuses are optional and are not shown on GitHub.

## Move between your comments

A strip in **Files changed** goes through your pending comments. Once you mark one, a bar shows a segment for each comment: green for Ready, yellow stripes for Needs work.

![The progress strip with Previous comment and Next comment buttons.](../images/progress.png)

**Previous comment** and **Next comment** move through them in page order, opening closed files on the way. When you scroll down, a thin row under GitHub's bar at the top says which pending comment you're on, with the same two buttons.

With two or more unresolved conversations, the same buttons move through those too. A two-part switch then appears: **Pending comments** or **Unresolved conversations**, each with its count. In the row that stays at the top, the same choice is a menu. Nothing scrolls until you press **Next comment**. **Go to first comment**, then **Go to comment**, takes you to where you are.

Outdated conversations are skipped. The strip says how many there are, and **See the outdated conversation** opens it on **Conversation**, with a numbered link for each when there are several. Unresolved conversations need the helper. They are not offered on a merged or closed pull request, or while GitHub shows only some commits.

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
4. Press **Update comment**.

![An AI suggestion under a comment, with Update comment.](../images/improve.png)

Your comment on GitHub changes only at step 4, and it stays pending. **Undo** puts the old words back.

To improve several at once, mark each one **Needs work**. Then open **Review tools** and choose **Improve N comments with AI**.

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
