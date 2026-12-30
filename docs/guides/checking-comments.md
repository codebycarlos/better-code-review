# Checking comments

Check your pending comments before you submit your review.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-dark.png">
  <img src="../images/comment-light.png" width="800" alt="A pending comment with the From AI review label, a Convention box, the pencil and copy buttons, and Status: Ready.">
</picture>

## Copy prompt

**Copy prompt** copies a prompt to paste into your AI coding tool. On a comment, it is the button beside the emoji button. The choices are:

| Choice | What it asks for |
|---|---|
| **Address** | Change the code if the comment is right. If not, say why |
| **Reply** | Draft a reply to someone else's comment |
| **Reword** | Clearer text for your own pending comment |
| **Ask** | [Explain it, then answer your questions](#ask-about-a-comment) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-copy-prompt-dark.png">
  <img src="../images/comment-copy-prompt-light.png" width="800" alt="The Copy prompt choices open on a comment, with the react, annotate, copy prompt and AI buttons.">
</picture>

The prompt includes the thread, and its convention. You can change the wording in Preferences, under [**Prompts**](settings.md#prompts).

The **Copy prompt** at the top of the pull request has a prompt to address all your pending comments and replies not marked Ready, and one to reword those marked Needs rewording. On your own pull request, it also covers the comments still to address.

## Ask about a comment

To ask follow-up questions about a comment or finding, choose **Prompt to ask about this comment** and paste it into your AI coding tool. It explains the comment, then waits for your questions, so you carry on the conversation there.

## Set status

Each thread has a status, at the end of its bottom row. Each of your pending comments and replies has its own. A pending one starts as **Draft**, and its status can't be cleared. On a submitted thread the status is optional.

| Your comment is | Choose from |
|---|---|
| Pending | **Draft**: where it starts. **Needs rewording**: you want better wording. **Ready**: you are happy to submit it. |
| Submitted | [**Open**, **Addressed** or **Resolved**](replying.md#mark-what-you-have-addressed) |

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/status-menu-dark.png">
  <img src="../images/status-menu-light.png" width="800" alt="The status menu on a pending comment, with Draft, Needs rewording and Ready.">
</picture>

Only you see these, except **Resolved**, which resolves the conversation on GitHub for everyone.

## Say what should change

Add annotations to your own pending comment or reply to say what should change. Select words in the comment, press the pencil, type what you want, then press Enter. One selection makes one annotation, and the words stay highlighted while you type. The comment is set to **Needs rewording**. Select a highlight to edit or delete its annotation. Only you and your agent see annotations.

To annotate the whole comment, press the pencil beside its reactions. It replaces the annotations already there with one, and keeps what they say.

With the keyboard, Tab to the comment and press Enter to choose sentences with the arrow keys, or press Cmd+A (Ctrl+A on Windows and Linux) to annotate the whole comment.

Annotations go into **Copy prompt**, for one comment or all of them. They also go into [**Improve with AI**](#improve-with-ai), and [your agent](work-with-your-agent.md) can read them and rewrite the comment. After an AI suggestion, earlier annotations are still sent as feedback to keep following.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/annotations-dark.png">
  <img src="../images/annotations-light.png" width="800" alt="A pending comment with some of its words highlighted by an annotation.">
</picture>

## Move between your comments

**Files changed** has a progress bar at the top.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/progress-dark.png">
  <img src="../images/progress-light.png" width="800" alt="The progress bar of pending comments, with arrows to move between them.">
</picture>

- **The bar** has a cell for each comment: green for Ready, yellow for Needs rewording. Hover over a cell to see the comment, or press it to go there.
- **The arrows** go to the previous and next comment.
- **The file and comment switch** swaps the bar between comments and files. With files chosen, the arrows go to the files you have not viewed, including any that changed since you viewed them.

The comment side counts your pending comments. With the [helper](getting-started.md#install-the-helper), it also counts every [submitted conversation](replying.md#see-how-many-are-left), including the ones already addressed or resolved.

## Jump between unviewed files

Switch the progress bar to files and the arrows jump between the files you haven't viewed, including any changed since you viewed them. It uses GitHub's own **Viewed** marks. Without the [helper](getting-started.md#install-the-helper), this works when the page holds every file.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/files-viewed-bar-dark.png">
  <img src="../images/files-viewed-bar-light.png" width="800" alt="The progress bar showing files, with arrows to the next one not viewed.">
</picture>

## Comments you haven't submitted

On **Conversation**, **Finish your review** takes you to **Files changed** to submit your pending comments.

The side panel lists the pull requests where you have pending comments. If a card is out of date, open the pull request to update it, or select **x** to remove it.

## Open the file

Select the three dots on a comment, then **Open in** to open the file in your [editor](settings.md#editor). This needs the [helper](getting-started.md#install-the-helper), which finds your copy of the repository. The item is hidden without it.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-menu-dark.png">
  <img src="../images/comment-menu-light.png" width="800" alt="The three dots menu on a comment.">
</picture>

## Submit your review

Use GitHub's own **Submit review**. If you use statuses, a line tells you how many pending comments aren't marked Ready.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/submit-check-dark.png">
  <img src="../images/submit-check-light.png" width="800" alt="The Submit review box warning that comments are not marked Ready.">
</picture>

## Improve with AI

This needs the [helper](getting-started.md#install-the-helper) and an AI adapter connected under **Your AI adapter** in Preferences.

1. On a pending comment, select the three dots, then **Improve with AI**.
2. Say what to change, for example "friendlier", or leave it empty.
3. Read the suggestion, and edit it if you want.
4. Press **Edit comment with this** (**Edit reply with this** on a reply), then **Update comment** or **Save** under GitHub's box.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/improve-dark.png">
  <img src="../images/improve-light.png" width="800" alt="An AI suggestion under a comment, with Edit comment with this.">
</picture>

On a comment with annotations, press the AI button beside the copy button, then **Improve**. It starts straight away using them.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-ai-dark.png">
  <img src="../images/comment-ai-light.png" width="800" alt="The AI choices open on a comment, with the react, annotate, copy prompt and AI buttons.">
</picture>

To improve several at once, mark each one **Needs rewording**. Then open the **Copy prompt** menu at the top and choose **Improve these with AI**.
