# Checking comments

Check your pending comments before you submit your review.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-dark.png">
  <img src="../images/comment-light.png" width="800" alt="A pending comment with the emoji, highlighter and copy buttons, and Status: Ready.">
</picture>

## Run or copy a prompt

Each comment has one button beside the highlighter. With an [agent connected](getting-started.md#connect-an-agent-adapter), press a row to run it, or its copy icon to copy the prompt. With no agent, press a row to copy its prompt, then paste it into your coding tool.

| On | Choices |
|---|---|
| Your pending comment | **Edit**: clearer text |
| Your posted comment | **Explain**, **Address** (change the code if the comment is right, or say why not), **Check changes** |
| Someone else's comment | **Explain**, **Address**, **Check changes**, **Draft reply** |

**Explain** shows an explanation that only you can see.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-copy-prompt-dark.png">
  <img src="../images/comment-copy-prompt-light.png" width="800" alt="The agent button open on a pending comment, with Edit and a copy icon.">
</picture>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-ai-dark.png">
  <img src="../images/comment-ai-light.png" width="800" alt="The choices on someone else's comment: Explain, Address, Check changes and Draft reply.">
</picture>

The prompt includes the thread, its convention and your annotations. You can [change the wording](settings.md#prompts).

The button at the top of the pull request has two rows:

- **Marked comments:** edits those marked **Needs editing**, drafts replies to those marked **To reply**, and addresses those marked **To address**.
- **Check changes:** every posted comment.

## Set status

The status is at the end of a thread's bottom row. Each pending comment and reply has its own.

| Your comment is | Choose from |
|---|---|
| Pending | **Draft**: where it starts. **Needs editing**: you want to change it. **Ready**: you are happy to submit your review with it. |
| Submitted, yours | **To address**, **Addressed** or **Resolved** |
| Someone else's | **To address**, **To reply**, **Addressed** or **Resolved** |

See [what each one means](replying.md#mark-what-you-have-addressed).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/status-menu-dark.png">
  <img src="../images/status-menu-light.png" width="800" alt="The status menu on a pending comment, with Draft, Needs editing and Ready.">
</picture>

A point in a bot's summary can be **To address** or **Addressed**. Only you see these, except **Resolved**, which resolves the conversation on GitHub for everyone.

## Say what should change

Annotations are notes to your agent, and only you and your agent see them. You can add them to any comment or reply. Select some words, press the highlighter, type what you want, then press Enter. Select a highlight to edit or delete its annotation.

To annotate the whole comment, press the highlighter beside the emoji button. This merges any annotations already there into one.

With the keyboard, Tab to the comment and press Enter to choose sentences, or Cmd+A (Ctrl+A on Linux) for the whole comment.

Annotations go with the comment to your agent, whether you run an action, copy a prompt or use [MCP](work-with-your-agent.md). They don't change its status.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/annotations-dark.png">
  <img src="../images/annotations-light.png" width="800" alt="A pending comment with some of its words highlighted by an annotation.">
</picture>

## Move between your comments

**Files changed** has a progress bar at the top.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/progress-dark.png">
  <img src="../images/progress-light.png" width="800" alt="The progress bar in Files changed, with one grey, one green and one yellow cell, the file and comment switch, and the arrows.">
</picture>

- **The bar** has a cell for each comment: grey for Draft, yellow for Needs editing, green for Ready. Hover over a cell to preview the comment, or press it to go there. On a long list, a cell holds several.
- **The arrows** go to the previous and next comment.
- **The file and comment switch** swaps the bar to files. The arrows then go to files you haven't marked **Viewed** on GitHub, or that changed since. Without the [helper](getting-started.md#install-the-helper), this works only when the page holds every file.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/files-viewed-bar-dark.png">
  <img src="../images/files-viewed-bar-light.png" width="800" alt="The progress bar showing files, with arrows to the next one not viewed.">
</picture>

The comment side counts your pending comments. With the [helper](getting-started.md#install-the-helper), it also counts [submitted conversations](replying.md#see-how-many-are-left) on an open pull request, including the ones already done.

## Comments you haven't submitted

On **Conversation**, **Finish your review** takes you to **Files changed**. The [side panel](side-panel.md) lists the pull requests where you have pending comments.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/finish-warning-dark.png">
  <img src="../images/finish-warning-light.png" width="800" alt="The Conversation tab with a Finish your review button and a pending comment.">
</picture>

## Open the file

Select the three dots on a comment, then **Open in** followed by your [editor](settings.md#editor). This needs the [helper](getting-started.md#install-the-helper).

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/comment-menu-dark.png">
  <img src="../images/comment-menu-light.png" width="800" alt="The three-dot menu on a comment, with Open in VS Code.">
</picture>

## Submit your review

Use GitHub's own **Submit review**. A line there tells you how many pending comments aren't marked Ready. You can still submit.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/submit-check-dark.png">
  <img src="../images/submit-check-light.png" width="800" alt="The Submit review box warning that comments are not marked Ready.">
</picture>

## Edit

This needs the [helper](getting-started.md#install-the-helper) and an [agent adapter](getting-started.md#connect-an-agent-adapter).

On a pending comment, press the agent button, then **Edit**. **Edit with agent** in the three-dot menu does the same. Your agent follows any [annotations](#say-what-should-change).

The new wording is saved to your pending comment at once. **Undo** puts the old text back.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="../images/improve-dark.png">
  <img src="../images/improve-light.png" width="800" alt="A pending comment after an edit, with an Edited box and an Undo button.">
</picture>

To edit several, mark each one **Needs editing**, then choose **Marked comments** from the button at the top.
