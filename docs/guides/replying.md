# Replying

Use this guide when other people, or a review bot, left comments on your pull request.

## See what waits for you

A comment waits for you when the thread is not resolved and the last message is from somebody else. A review bot counts as somebody else.

## Address first, then reply

A reply is easier to write, and easier to believe, when the change is already pushed.

1. Press **Copy prompt**, then **Address all N comments**. Paste it into your coding session.
2. Your session reads the code and says for each comment: address it, push back, or ask. Then it waits for you.
3. Tell it what you agree with. It makes only those changes, commits them, and asks before it pushes.
4. Push your changes.
5. Reply to each comment. Write it yourself, use **Reply to all N comments**, or [draft it with AI](#draft-a-reply-with-ai).

![The Copy prompt menu with Address all 3 comments and Reply to all 3 comments.](../images/copy-prompt.png)

The prompt treats each comment as a claim to check, not as an order. A reviewer can be wrong, and so can an AI.

For one comment, use **Copy prompt** beside it. It has **Address this comment** and **Reply to this comment**.

## Draft a reply with AI

This needs an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

Press **Draft reply with AI** under the comment.

![A draft reply under a comment, with Dismiss and Reply.](../images/reply-draft.png)

1. Read the line above the draft. It says if the AI agrees with the comment, and what changed.
2. Edit the draft. You can also ask for another one.
3. Press **Reply** to send it, or **Dismiss**.

Nobody sees the draft until you press **Reply**. An AI draft can be wrong, so read it first.

## Draft every reply

After you push, **Draft N replies with AI** appears at the top of the page. It is also in **Actions**. Each draft waits under its own comment. You check and send each one. No button sends them all.

## Points inside a summary

Some review bots put extra points inside one long summary. The extension lists them, each with **Copy prompt**. They have no thread, so you cannot reply to them one by one.

![A list of further points in a review summary, each with a Copy prompt button.](../images/summary-points.png)

## Save drafts from your coding session

Your coding session can save a draft for you. The prompts from **Copy prompt** ask for it:

```sh
echo "Done, the total is reset now." | ai-pr-review reply save COMMENT_ID
```

Add `--repo owner/repo` if you are not inside the clone. The draft appears under that comment on GitHub for you to check. The command posts nothing.

## Messages when you reply

| Message | What to do |
|---|---|
| You have a pending review, so nothing was sent. Submit or discard it, then press Reply. | Submit or discard your review |
| The thread changed since you read it. Nothing was sent. Read it again, then press Reply. | Read the new messages first |
| GitHub did not answer, and the reply is not in the thread. It may still arrive. Look at the thread before pressing Reply again. | Look first, so you do not reply twice |
| We could not confirm it was sent. Check the thread before you try again. | Look first |
| The reply went into your pending review, so others cannot see it until you submit. | Submit your review |
| GitHub refused the reply, so nothing was sent. | Check that you can comment on this pull request |
| GitHub could not be read, so nothing was sent. | Check your connection, then try again |
