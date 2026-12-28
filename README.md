# Better Code Review

A Chrome extension that helps you work through code review comments on GitHub.
[See what each feature looks like](docs/screenshots.md).

![A pull request with a count of ready comments, Previous comment and Next comment buttons, and a comment with Copy prompt and Status: Ready.](docs/images/progress.png)

## Features

- [Move from comment to comment](docs/guides/checking-comments.md#move-between-your-comments), and see how many are left.
- [Mark comments](docs/guides/checking-comments.md#set-status) Needs work or Ready before you submit.
- [Keep private notes](docs/guides/checking-comments.md#private-notes).
- [Copy a prompt](docs/guides/checking-comments.md#copy-prompt) that asks your coding tool to address a comment.
- [See which pull requests you have something unfinished on](docs/guides/side-panel.md) in a side panel, with your GitHub inbox under them.
- [Run an AI review](docs/guides/ai-review.md), or [review only the new commits](docs/guides/coming-back.md#review-only-the-new-commits). Its comments stay pending until you submit them.
- [Get AI help](docs/guides/checking-comments.md#improve-with-ai) with wording, questions, [replies](docs/guides/replying.md#draft-a-reply-with-ai) and [walkthroughs](docs/guides/walkthrough.md).
- [Take the tour](docs/guides/side-panel.md#tour), and [turn the extension off](docs/guides/side-panel.md#top-and-foot-of-the-panel) from the side panel.

## Quick start

There is no Chrome Web Store listing yet. Once you have it from the store,
[install the helper for it](docs/guides/getting-started.md#install-from-the-chrome-web-store): Preferences has a download, with no need to clone. Until then, to use it without the installer, get the code, run `node scripts/build.mjs` in it (Node 22.13 or newer),
open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose its `extension` folder. That gives you statuses, private notes,
Copy prompt, and, once you [connect Claude](providers/claude/README.md), Improve with AI and Ask AI.

The rest (AI reviews, replies, Check changes with AI, walkthroughs) still needs the installer. For it you need macOS or Linux,
Google Chrome, Python 3 and the [GitHub command line tool](https://cli.github.com), plus Node 22.13 or newer to build the extension.

1. Sign in to GitHub with `gh auth login`.
2. Get the code and run the installer:

   ```sh
   git clone https://github.com/codebycarlos/better-code-review.git
   cd better-code-review
   ./install
   ```

3. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `~/Downloads/pr-review-extension`.
4. On the page that opens, press **Agree and turn on**.
5. In Preferences, under **Helper**, press **Allow the helper** and allow what Chrome asks. To use an AI, open
   **AI (optional)**.
6. Open a pull request on github.com.

AI is optional. Improve with AI, Ask AI, **Draft reply with AI** and **Check changes with AI** use the connection you make under
**Your AI** in Preferences. The last two also need the installer's helper, to read the thread. The walkthrough uses it too, and needs
the helper for the ticket and the count of new commits. **Run AI review** uses your own `review` command if you have one, and that
connection otherwise. It needs the helper.

## AI samples

A provider is a program on your computer that does the AI work. Improve with AI, Ask AI, Draft reply with AI, Check
with AI, the walkthrough and the AI review use it.

- [Claude](providers/claude/README.md): Improve with AI, Ask AI, Draft reply, Check changes with AI, the walkthrough and AI review. [SKILLS.md](providers/claude/SKILLS.md) says how to change them.
- [Codex](providers/codex/README.md): AI review only. Not tried with the real program.
- [Example](providers/example/README.md): made-up answers and no AI. Copy it to write your own, following [the interface](interface/INTERFACE.md).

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

Found a bug or have an idea? [Open an issue](https://github.com/codebycarlos/better-code-review/issues/new/choose), or use the links at the foot of the side panel.

## Development

```sh
npm install
npm run build                    # writes the .js Chrome loads beside each .ts
npm run typecheck
npx playwright install chromium
git config core.hooksPath .githooks   # run all the tests before a push
node tests/browser/run-all.ts
node scripts/docs-pictures.ts   # retakes the pictures in the docs
npm run storybook                # shows each part of the design
npm run layout                   # the layout rules only, while editing
npm run compare                  # before and after pictures of the stories that changed, against main
```

The browser tests don't run in CI on each push. The pre-push hook runs the full suite when a push changes the extension, the helper, what the helper loads, the tests or `package.json`. Skip it once with `git push --no-verify`.

A design change updates its story in the same commit, and the tests check for missing stories. See [CONTRIBUTING-UI.md](CONTRIBUTING-UI.md).

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira.

## Privacy and trademarks

Read the [privacy page](docs/guides/privacy.md). This is an independent project. It is not made or endorsed by GitHub. GitHub is a trademark of GitHub, Inc.
