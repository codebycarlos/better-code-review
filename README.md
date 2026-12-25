# Better Code Review

A Chrome extension for GitHub that helps you work through code review comments, whoever wrote them.

![A pull request with a strip that says 4 of 12 marked, Previous comment and Next comment buttons, and a comment with Copy prompt and Status: Ready.](docs/images/progress.png)

It is for people who review pull requests and for people who answer reviews.

## Features

- [Move from comment to comment](docs/guides/checking-comments.md#move-between-your-comments) and see how many you have marked.
- [Mark each comment](docs/guides/checking-comments.md#set-status) Improve or Ready.
- [Keep private notes](docs/guides/checking-comments.md#private-notes) on any comment.
- [Copy a prompt](docs/guides/checking-comments.md#copy-prompt) for your coding session, to address a comment or reply to it.
- [See which pull requests need you](docs/guides/side-panel.md) in a side panel.
- [Run your own AI reviewer](docs/guides/ai-review.md) from the page. Its comments stay pending until you submit.
- [Get AI help](docs/guides/checking-comments.md#improve-with-ai) with wording, questions, [replies](docs/guides/replying.md#draft-a-reply-with-ai) and [walkthroughs](docs/guides/walkthrough.md).

The extension never submits a review for you.

## Quick start

You need macOS or Linux, Google Chrome, Python 3 and the [GitHub command line tool](https://cli.github.com).

1. Sign in to GitHub with `gh auth login`.
2. Get the code and run the installer:

   ```sh
   git clone https://github.com/codebycarlos/better-code-review.git
   cd better-code-review
   ./install
   ```

3. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `~/Downloads/pr-review-extension`.
4. Open a pull request on github.com.

The AI features also need an AI of your choice, connected under **Your AI** in Preferences. Until then, nothing about AI is drawn on GitHub's pages, apart from AI reviews already saved. Everything else works without one.

## Docs

- [Getting started](docs/guides/getting-started.md): install, update, go back and uninstall
- [Checking comments](docs/guides/checking-comments.md): work through pending comments
- [Replying](docs/guides/replying.md): answer comments on your pull request
- [Coming back to a review](docs/guides/coming-back.md): check what changed
- [Side panel](docs/guides/side-panel.md) and [settings](docs/guides/settings.md)
- [AI review](docs/guides/ai-review.md), [walkthrough](docs/guides/walkthrough.md) and [team conventions](docs/guides/conventions.md)
- [Connect your own reviewer](docs/guides/connect-your-own-reviewer.md)
- [Privacy](docs/guides/privacy.md): what is saved and what is sent
- [Troubleshooting](docs/guides/troubleshooting.md)

## Development

Run `npm install` once, then `node --test tests/unit/*.cjs`. `node scripts/docs-pictures.js` retakes the pictures in the docs. A reviewer of your own follows the [reviewer contract](docs/reviewer-contract.md).

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira.
