# AI PR Review Extension

Welcome. This is a Chrome extension for people who review pull requests on GitHub, and for people who answer those reviews. In Chrome it is called **Review pull requests**.

Open a pull request and you can check each comment, improve its wording and reply to it. This works for comments you typed, comments from your team, and comments an AI reviewer added.

![A pull request with the Actions menu open. It offers Delete all AI comments and Run AI review again.](docs/images/actions-menu.png)

You stay in control:

- Comments from an AI review are pending. Nobody else sees them until you submit your review.
- The extension never submits a review for you.
- It never adds, restores or removes a comment by itself.

## What it does

### Start an AI review from the page

The AI review row is under Reviewers. It starts your AI reviewer and says what happened at the end. [Guide](docs/guides/ai-review.md)

![The AI review row after a review. It says Changes requested, with 2 pending comments and Checked 12 conventions.](docs/images/review-row.png)

While it runs, you see the progress and a Stop button.

![The AI review row saying Reviewing, Checking the conventions, 3 of 12, with a Stop button.](docs/images/review-running.png)

### See why a comment was made

An AI review comment has a label. If it comes from one of your team's conventions, the convention is shown with it. [Guide](docs/guides/conventions.md)

![A pending comment with the AI review label, the convention it comes from, and the Copy prompt and Set status buttons.](docs/images/comment.png)

### Copy a prompt for your coding session

Copy prompt puts the comment, its thread and clear instructions on your clipboard. Paste it into any coding assistant. [Guide](docs/guides/checking-comments.md#copy-prompt)

![The Copy prompt menu on your own pull request, with Address all 3 comments and Reply to all 3 comments.](docs/images/copy-prompt.png)

### Work through your pending comments

Mark each comment Improve or Ready. A strip counts them, and Previous comment and Next comment move you through them. [Guide](docs/guides/checking-comments.md#set-status)

![The progress strip above the changed files, with Previous comment and Next comment buttons.](docs/images/progress.png)

### Keep private notes

The three dots on a comment let you add a note. It stays on your computer, and Copy prompt includes it. [Guide](docs/guides/checking-comments.md#private-notes)

![The three dots menu on a comment, with Improve with AI, Ask AI about this comment, Add private note and Open in the editor.](docs/images/comment-menu.png)

![A private note on a comment.](docs/images/private-note.png)

### Improve a comment with AI

Get better wording as a suggestion. Your comment changes only when you press Update comment. [Guide](docs/guides/checking-comments.md#improve-with-ai)

![An AI suggestion under a comment, with Try again and Update comment.](docs/images/improve.png)

### Ask AI about a comment

Ask if a comment is right, or what it means. The answer is shown to you alone. [Guide](docs/guides/checking-comments.md#ask-ai-about-a-comment)

![A question to the AI about a comment, with its answer.](docs/images/ask-ai.png)

### Delete all AI comments at once

Comments you wrote or edited stay. [Guide](docs/guides/checking-comments.md#delete-ai-comments)

![A box asking Delete 17 AI comments. It says that comments you wrote or edited stay, and that you cannot undo this.](docs/images/delete-ai-comments.png)

### Submit with a summary

Insert AI summary, above GitHub's box, puts the review's summary in it. You can edit it before you submit. [Guide](docs/guides/checking-comments.md#submit-your-review)

![GitHub's Finish your review box with an Insert AI summary button and a note that 2 comments are still marked Improve.](docs/images/submit-check.png)

### Draft a reply with AI

The AI reads the comment and the commits, then writes a draft. You edit it and press Reply. [Guide](docs/guides/replying.md#draft-a-reply-with-ai)

![A draft reply under a comment, with its Reply button.](docs/images/reply-draft.png)

### Check what was addressed

When the author pushes again, ask the AI what changed for a comment. You decide if it is done. [Guide](docs/guides/coming-back.md)

![A posted comment with an AI answer saying it looks addressed.](docs/images/looks-addressed.png)

![The Actions menu after new commits, with Run AI review again and Review new commits with AI.](docs/images/coming-back.png)

### Read the points inside a summary

Some review bots put extra points inside one long summary. Each one gets its own Copy prompt. [Guide](docs/guides/replying.md#points-inside-a-summary)

![A list of further points in a review summary, each with a Copy prompt button.](docs/images/summary-points.png)

### Read a walkthrough of the change

Choose Create walkthrough with AI in Actions. Under the description you get a short summary, a small picture and one box for each change. [Guide](docs/guides/walkthrough.md)

![A walkthrough with a summary, a picture of the change, the points of the ticket, changes outside its scope and a box for each change.](docs/images/walkthrough.png)

### See what was checked

The Checks tab lists each check your reviewer reports, and says why something was not checked. [Guide](docs/guides/ai-review.md#see-what-was-checked)

![The AI review table on the Checks tab, with a row for each check such as Conventions, Security and Tests.](docs/images/checks-list.png)

### Keep your reviews in a side panel

One card for each pull request, in three groups: Your turn, Waiting and Done. [Guide](docs/guides/side-panel.md)

<img src="docs/images/side-panel.png" width="360" alt="The side panel with pull requests grouped under Your turn, Waiting and Done.">

### Settings in one place

The popup has a switch and two buttons. Everything else is in Preferences. [Guide](docs/guides/settings.md)

<img src="docs/images/popup.png" width="320" alt="The popup with an on and off switch, Open side panel and Preferences.">

![The Preferences page, a list of sections: AI review prompt, conventions, how your comments should sound, AI features, editor, code folder and helper.](docs/images/preferences.png)

## What you need

- macOS or Linux. The installer does not run on Windows.
- Google Chrome. The installer also sets up Chromium, Edge and Brave if it finds them, and Arc on macOS.
- Python 3.
- The [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.
- github.com. GitHub Enterprise addresses are not supported.
- For the AI features only, an AI reviewer of your choice. See [Connect your own reviewer](docs/guides/connect-your-own-reviewer.md).

## Install

```sh
git clone https://github.com/codebycarlos/ai-pr-review-extension.git
cd ai-pr-review-extension
./install
```

Then open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `~/Downloads/pr-review-extension`. [Getting started](docs/guides/getting-started.md) shows each step, and how to update.

## Go back or uninstall

To go back to the version you had before:

```sh
./install --rollback
```

To remove the helper and the `ai-pr-review` command:

```sh
./install --uninstall
```

Your reviews and comments are kept. Remove the extension itself on `chrome://extensions`.

## Privacy in short

- Your statuses, notes, drafts and AI answers are files on your computer. They are not put on GitHub.
- Your comments on GitHub change only when you press a button. An AI reviewer that you start adds pending comments itself.
- A button that needs AI sends text to the command **you** set up, with whatever account that program is signed in to.
- Nothing is measured. There are no analytics and no usage reports.

[More about privacy](docs/guides/privacy.md)

## Guides

| Guide | Read it to |
|---|---|
| [Getting started](docs/guides/getting-started.md) | Install, update and go back |
| [AI review](docs/guides/ai-review.md) | Start a review and understand the messages |
| [Checking comments](docs/guides/checking-comments.md) | Work through pending comments |
| [Replying](docs/guides/replying.md) | Answer comments on your pull request |
| [Coming back to a review](docs/guides/coming-back.md) | Check what changed since your review |
| [Walkthrough](docs/guides/walkthrough.md) | Understand a change before you read the code |
| [Side panel](docs/guides/side-panel.md) | See which pull requests need you |
| [Settings](docs/guides/settings.md) | Change what the extension does |
| [Conventions](docs/guides/conventions.md) | Write your team's conventions, if you want any |
| [Connect your own reviewer](docs/guides/connect-your-own-reviewer.md) | Build or connect an AI reviewer |
| [Privacy](docs/guides/privacy.md) | See what is saved and what is sent |
| [Troubleshooting](docs/guides/troubleshooting.md) | Solve a problem |

To retake the pictures in `docs/images`, run `npm install` once, then `node scripts/docs-pictures.js`.

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira.
