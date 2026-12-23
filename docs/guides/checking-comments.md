# Checking comments

Use this guide when you have pending comments and want to be sure of them before you submit. It works for comments you typed and comments from an AI review.

![A pending comment with the AI review label, a convention, Copy prompt and Set status.](../images/comment.png)

- **Pending** is GitHub's label. Only you see the comment until you submit.
- **AI review** means that an AI review added the comment.
- The **Convention** box shows the team convention behind the comment. Not every AI comment has one. See [Conventions](conventions.md).

## Copy prompt

**Copy prompt** puts a ready prompt on your clipboard. Paste it into your coding session, in any AI tool. Copying sends nothing.

| Choice | What it asks for |
|---|---|
| Check this comment | Read the code, try to prove the comment wrong, and answer right, wrong or not sure |
| Improve this comment | Suggest better wording, and check that it is true in the code |

The prompt includes the comment, its thread, its convention and your private note. On your own pull request, the choices are about [addressing and replying](replying.md).

## Set status

A status is your own mark on a comment. Nobody else sees it.

| Status | Meaning |
|---|---|
| Improve | You want better wording |
| Ready | You are happy to post it |
| Clear status | Removes your mark |

You never have to set one, and it does not stop you from submitting.

## Next comment

While you have pending comments, a strip in **Files changed** counts them. When you use statuses, it says how many are marked, how many to improve and how many are ready. **Next comment** moves you to the next one.

![The progress strip with a Next comment button.](../images/progress.png)

## Private notes

Select the three dots on a comment, then **Add private note**. Press **Save note**.

![A private note on a comment, marked Only you see this.](../images/private-note.png)

The note is saved on your computer, not on GitHub. **Copy prompt** on that comment includes it.

The same menu has **Open in** followed by your [editor](settings.md#editor). It opens the file in your local clone.

![The three dots menu on a comment.](../images/comment-menu.png)

## Improve with AI

This needs an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

1. Select the three dots, then **Improve with AI**.
2. If you want, say what to change, for example "friendlier". Press **Improve with AI**.
3. Read the suggestion. You can edit it, copy it, press **Try again** or **Dismiss** it.
4. Press **Update comment** to use it.

![An AI suggestion under a comment, with Update comment.](../images/improve.png)

Your comment on GitHub changes only when you press **Update comment**. It stays pending, and its status becomes Ready. Press **Undo** to go back. Reload the page to see the new text on GitHub.

You can carry on while the AI writes. A suggestion is kept for 24 hours.

To improve several comments, mark each one **Improve**. Then open **Actions** and choose **Improve N comments with AI**. Each suggestion waits under its own comment.

## Ask AI about a comment

Select the three dots, then **Ask AI about this comment**. The helper adds code from your local clone to the question. You can ask a further question. Only you see the answer, and your comment does not change.

![A question to the AI about a comment, with its answer.](../images/ask-ai.png)

An AI answer can be wrong. Read the code before you rely on it.

## Delete AI comments

To delete one comment, use GitHub's own **Delete**. To delete them together, open **Actions** and choose **Delete all AI comments**.

![A box asking Delete 17 AI comments.](../images/delete-ai-comments.png)

- Only your own **pending** AI comments are deleted.
- Comments you wrote stay. AI comments you edited stay.
- You cannot undo this.

If some cannot be deleted, the message says how many. Press **Try again**.

## Submit your review

Use GitHub's own **Submit review**.

![The Finish your review box with Insert AI summary.](../images/submit-check.png)

- **Insert AI summary** puts the AI review's summary in the box. Edit it before you submit. If your reviewer wrote no summary, there is no button.
- If some comments are still marked Improve, a line tells you. It does not stop you.
- On your own pull request, GitHub only allows **Comment**.
