# Better Code Review

A Chrome extension that helps you work through code review comments on GitHub.

![A pull request with a strip that says 4 of 12 marked, Previous comment and Next comment buttons, and a comment with Copy prompt and Status: Ready.](docs/images/progress.png)

## Features

- [Move from comment to comment](docs/guides/checking-comments.md#move-between-your-comments), and see how many are left.
- [Mark comments](docs/guides/checking-comments.md#set-status) Improve or Ready before you submit.
- [Keep private notes](docs/guides/checking-comments.md#private-notes).
- [Copy a prompt](docs/guides/checking-comments.md#copy-prompt) that asks your coding tool to address a comment.
- [See which pull requests you have something unfinished on](docs/guides/side-panel.md) in a side panel, with your GitHub inbox under them.
- [Run an AI review](docs/guides/ai-review.md). Its comments stay pending until you submit them.
- [Get AI help](docs/guides/checking-comments.md#improve-with-ai) with wording, questions, [replies](docs/guides/replying.md#draft-a-reply-with-ai) and [walkthroughs](docs/guides/walkthrough.md).

## Quick start

There is no Chrome Web Store listing yet. To use it without the installer, get the code, open `chrome://extensions`, turn
on **Developer mode**, press **Load unpacked** and choose its `extension` folder. That gives you statuses, private notes,
Copy prompt, and, once you [connect Claude](providers/claude/README.md), Improve with AI and Ask AI.

The rest (AI reviews, replies, Check with AI, walkthroughs, the side panel) still needs the installer. For it you need macOS or Linux,
Google Chrome, Python 3 and the [GitHub command line tool](https://cli.github.com).

1. Sign in to GitHub with `gh auth login`.
2. Get the code and run the installer:

   ```sh
   git clone https://github.com/codebycarlos/better-code-review.git
   cd better-code-review
   ./install
   ```

3. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `~/Downloads/pr-review-extension`.
4. On the page that opens, press **Agree and turn on**.
5. In Preferences, under **Your AI**, type a connection name, press **Connect** and allow it. Chrome asks this once, and
   the installer's helper needs the permission too. With no AI to connect, any name will do: it says Not found.
6. Open a pull request on github.com.

AI is optional. Improve with AI, Ask AI, **Draft reply with AI** and **Check with AI** use the connection you make under
**Your AI** in Preferences. The last two also need the installer's helper, to read the thread. The walkthrough uses it too, and needs
the helper for the ticket and the count of new commits. **Run AI review** still uses the helper and your
[reviewer command](docs/guides/connect-your-own-reviewer.md).

## AI samples

A provider is a program on your computer that does the AI work. Improve with AI, Ask AI, Draft reply with AI, Check
with AI and the walkthrough use it. AI reviews do not yet: they use the [reviewer command](docs/guides/connect-your-own-reviewer.md).

- [Claude](providers/claude/README.md): Improve with AI, Ask AI, Draft reply, Check with AI and the walkthrough. [SKILLS.md](providers/claude/SKILLS.md) says how to change them.
- [Codex](providers/codex/README.md): AI review only, which no button uses yet.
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

Found a bug or have an idea? [Open an issue](https://github.com/codebycarlos/better-code-review/issues/new/choose), or use the links in the toolbar popup.

## Development

```sh
npm install
node --test tests/unit/*.cjs
node scripts/docs-pictures.js   # retakes the pictures in the docs
npm run storybook                # shows each part of the design
```

A design change updates its story in the same commit, and the tests check for missing stories.

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira.

## Privacy and trademarks

Read the [privacy page](docs/guides/privacy.md). This is an independent project. It is not made or endorsed by GitHub. GitHub is a trademark of GitHub, Inc.
