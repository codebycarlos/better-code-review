# Better Code Review

A Chrome extension that helps you work through code review comments on GitHub.

![A pull request with a strip that says 4 of 12 marked, Previous comment and Next comment buttons, and a comment with Copy prompt and Status: Ready.](docs/images/progress.png)

## Features

- [Move from comment to comment](docs/guides/checking-comments.md#move-between-your-comments), and see how many are left.
- [Mark comments](docs/guides/checking-comments.md#set-status) Improve or Ready before you submit.
- [Keep private notes](docs/guides/checking-comments.md#private-notes).
- [Copy a prompt](docs/guides/checking-comments.md#copy-prompt) that asks your coding tool to address a comment.
- [See which pull requests need you](docs/guides/side-panel.md) in a side panel.
- [Run an AI review](docs/guides/ai-review.md). Its comments stay pending until you submit them.
- [Get AI help](docs/guides/checking-comments.md#improve-with-ai) with wording, questions, [replies](docs/guides/replying.md#draft-a-reply-with-ai) and [walkthroughs](docs/guides/walkthrough.md).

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

The AI features need [an AI reviewer](docs/guides/connect-your-own-reviewer.md). Everything else works without one.

## Docs

- [Getting started](docs/guides/getting-started.md)
- [Checking comments](docs/guides/checking-comments.md)
- [Replying](docs/guides/replying.md)
- [Coming back to a review](docs/guides/coming-back.md)
- [Side panel](docs/guides/side-panel.md)
- [AI review](docs/guides/ai-review.md)
- [Walkthrough](docs/guides/walkthrough.md)
- [Conventions](docs/guides/conventions.md)
- [Settings](docs/guides/settings.md)
- [Connect your own reviewer](docs/guides/connect-your-own-reviewer.md)
- [Privacy](docs/guides/privacy.md)
- [Troubleshooting](docs/guides/troubleshooting.md)

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/codebycarlos/better-code-review/issues/new/choose), or use the links in the toolbar popup.

## Development

```sh
npm install
npx playwright install chromium
git config core.hooksPath .githooks   # run all the tests before a push
node tests/browser/run-all.js
node scripts/docs-pictures.js   # retakes the pictures in the docs
```

The browser tests don't run in CI on each push. The pre-push hook runs the full suite when a push changes the extension, the helper, what the helper loads, the tests or `package.json`. Skip it once with `git push --no-verify`.

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira.
