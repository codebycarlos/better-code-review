# Better Code Review

A Chrome extension that helps you work through code review comments on GitHub.
[See what each feature looks like](docs/screenshots.md).

![Files changed with a progress bar of ready comments, arrows to move between them, and a comment with Copy prompt and Status: Needs work.](docs/images/progress.png)

## Features

Most of it works with only the extension. Some features need the **helper**, a small program on your computer that reads GitHub
for the extension. AI is optional, and you [connect your own](#ai-samples).

### When you review

| Feature | Needs |
|---|---|
| [Mark each comment](docs/guides/checking-comments.md#set-status) Needs work or Ready before you submit | Nothing else |
| [Step through your pending comments](docs/guides/checking-comments.md#move-between-your-comments) and see how many are ready | Nothing else |
| [See what changed](docs/guides/coming-back.md) since your review, or since one comment | Nothing else |
| Track the files you have viewed | Helper, on most pull requests |
| Step through the conversations you started that need another look | Helper |
| [Improve the wording](docs/guides/checking-comments.md#improve-with-ai) of a comment | AI |
| [Run an AI review](docs/guides/ai-review.md). Its comments stay pending until you submit them | AI. With the helper, its comments are labelled and you can delete them all at once |
| [Check if a comment was addressed](docs/guides/coming-back.md#check-if-a-comment-was-addressed) | Helper and AI |

### When you respond to a review

| Feature | Needs |
|---|---|
| [Copy a prompt](docs/guides/replying.md#address-the-comments-first) that asks your coding tool to address one comment, or all of them, in wording you can [change](docs/guides/settings.md#prompts) | Nothing else. Without the helper, "all" means those on the open page |
| [Copy a prompt for a point](docs/guides/replying.md#points-inside-a-summary) folded inside a review bot's summary | Nothing else |
| Step through the comments to address and see how many are done | Helper |
| [Draft replies](docs/guides/replying.md#draft-a-reply-with-ai) for you to check and send | Helper and AI |

### Both

| Feature | Needs |
|---|---|
| Mark a conversation Open, Addressed (private to you) or Resolved (on GitHub) | Nothing else, where GitHub shows its Resolve button |
| [Keep private notes](docs/guides/checking-comments.md#private-notes) | Nothing else |
| [Open the file in your editor](docs/guides/settings.md#editor) | Nothing else |
| [See your unfinished pull requests](docs/guides/side-panel.md) and GitHub inbox in a side panel | Nothing else |
| [Ask AI about a comment](docs/guides/checking-comments.md#ask-ai-about-a-comment) | AI |

The [feature matrix](docs/feature-matrix.md) has every feature and its limits.

## Quick start

There is no Chrome Web Store listing or release yet, so for now you build it from the code. You need Google Chrome and Node 22.13 or newer.

### Without the helper

```sh
git clone https://github.com/codebycarlos/better-code-review.git
cd better-code-review
node scripts/build.mjs
```

1. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose the `extension` folder.
2. On the page that opens, press **Agree and turn on**.
3. Open a pull request on github.com.

### With the helper

You also need macOS or Linux, Python 3 and the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

1. In the folder you cloned, run `./install`.
2. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose `~/Downloads/pr-review-extension`.
3. On the page that opens, press **Agree and turn on**.
4. In Preferences, under **Helper**, press **Allow the helper** and allow what Chrome asks.

Once there is a release, **Download the helper** in Preferences will replace the clone. Until then, Preferences shows a command that installs it from the code.

### With an AI

In Preferences, open **AI (optional)**, then **Your AI**, and follow the steps for the AI you choose.

## AI samples

A provider is a program on your computer that connects your AI to the extension.

- [Claude](providers/claude/README.md): Improve with AI, Ask AI, Draft reply, Check changes with AI and AI review. [SKILLS.md](providers/claude/SKILLS.md) says how to change them.
- [Codex](providers/codex/README.md): the same jobs. Untried with the real program.
- [Example](providers/example/README.md): made-up answers and no AI. Copy it to write your own, following [the interface](interface/INTERFACE.md).

For any other AI, choose **Other** under **Your AI** and press **Copy prompt**. Paste it into your AI coding tool, and it writes the provider.

## Docs

- [Getting started](docs/guides/getting-started.md)
- [Checking comments](docs/guides/checking-comments.md)
- [Replying](docs/guides/replying.md)
- [Coming back to a review](docs/guides/coming-back.md)
- [Side panel](docs/guides/side-panel.md)
- [AI review](docs/guides/ai-review.md)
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
