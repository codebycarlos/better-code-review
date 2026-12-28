# Better Code Review

A Chrome extension that helps you work through code review comments on GitHub.
[See what each feature looks like](docs/screenshots.md).

![Files changed with a progress bar of ready comments, arrows to move between them, and a comment with Copy prompt and Status: Needs work.](docs/images/progress.png)

## No AI inside

**Better Code Review runs no AI.** It gives you the buttons and shows the answers. If you want the AI features, you connect your own AI, such as Claude Code or Codex.

![The extension runs in Chrome and runs no AI. An optional helper reads GitHub for it. Separately, an optional provider passes requests to your own AI, on your account.](docs/images/how-it-works.svg)

| Part | What it does | Do you need it? |
|---|---|---|
| **Extension** | Adds the review tools to GitHub. Runs no AI | Yes |
| **Helper** | A small program on your computer that reads GitHub for the extension. It changes something there only when you press a button for it. No AI of its own | Only for some features |
| **Provider** | A small program on your computer that passes requests to your AI and brings back the answers | Only for AI features |

The AI uses your own subscription or API account, so its limits, prices and privacy terms apply. We never receive your code.

There are providers for [Claude Code and Codex](#connect-your-own-ai). For any other AI, you can make one that follows [the interface](interface/INTERFACE.md).

## Features

### Extension only

- [Mark each comment](docs/guides/checking-comments.md#set-status) Needs work or Ready before you submit
- [Step through your pending comments](docs/guides/checking-comments.md#move-between-your-comments) and see how many are ready
- [See what changed](docs/guides/coming-back.md) since your review, or since one comment
- [Copy a prompt](docs/guides/replying.md#address-the-comments-first) that asks your coding tool to address one comment, or all of them, in wording you can [change](docs/guides/settings.md#prompts)
- [Copy a prompt for a point](docs/guides/replying.md#points-inside-a-summary) folded inside a review bot's summary
- Mark a conversation Open, Addressed (private to you) or Resolved (on GitHub)
- [Keep private notes](docs/guides/checking-comments.md#private-notes)
- [Open the file in your editor](docs/guides/settings.md#editor)
- [See your unfinished pull requests](docs/guides/side-panel.md) and GitHub inbox in a side panel

### Needs the helper

- Track the files you have viewed
- Step through the conversations you started that need another look
- Step through the comments to address and see how many are done

### Needs the helper and your AI

- [Improve the wording](docs/guides/checking-comments.md#improve-with-ai) of a comment
- [Run an AI review](docs/guides/ai-review.md). Its comments stay pending until you submit them
- [Check if a comment was addressed](docs/guides/coming-back.md#check-if-a-comment-was-addressed)
- [Draft replies](docs/guides/replying.md#draft-a-reply-with-ai) for you to check and send
- [Ask AI about a comment](docs/guides/checking-comments.md#ask-ai-about-a-comment)

The [feature matrix](docs/feature-matrix.md) has every feature and its limits.

## Quick start

Better Code Review is in beta. You need Google Chrome.

1. Download [better-code-review.zip](https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review.zip) and unzip it. Keep the folder: Chrome loads the extension from it.
2. Open `chrome://extensions`, turn on **Developer mode**, press **Load unpacked** and choose the folder.
3. On the page that opens, press **Agree and turn on**.
4. Open a pull request on github.com.

### Add the helper

You also need macOS or Linux, Python 3 and the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

1. In Preferences, under **Helper**, press **Download the helper**.
2. Run `sh ~/Downloads/better-code-review-helper.sh` in a terminal.
3. In Preferences, press **Allow the helper** and allow what Chrome asks.

### Or ask your AI agent

Paste this into Claude Code or Codex. For Codex, change `--ai claude` to `--ai codex`.

```text
Set up Better Code Review on this computer.
1. Download https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review.zip and unzip it to ~/better-code-review-extension.
2. Download https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review-helper.sh and run it with: sh better-code-review-helper.sh --ai claude
3. Check that gh auth status succeeds.
Then tell me the steps to load that folder in chrome://extensions and allow the helper in Preferences.
```

## Connect your own AI

In Preferences, open **AI (optional)**, then **Your AI**, and choose one:

- [Claude Code](providers/claude/README.md) does every AI job. [SKILLS.md](providers/claude/SKILLS.md) says how to change them.
- [Codex](providers/codex/README.md) does the same jobs. Nobody has tried it with real Codex yet, and it may be able to read other files on your computer. Read its page first.
- **Other:** press **Copy prompt** and paste it into your AI coding tool. It writes a provider for your AI. The code runs on your computer, so read it first.

The [example provider](providers/example/README.md) has no AI. Copy it to write your own by hand.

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
npm run setup       # once: the test browser, and all the tests before each push
npm run build       # writes the .js Chrome loads beside each .ts
npm run typecheck
npm test
npm run local       # installs the helper and the extension from this folder
npm run storybook   # shows each part of the design
npm run layout      # the layout rules only, while editing
npm run compare     # before and after pictures of the stories that changed, against main
npm run pictures    # retakes the pictures in the docs
```

The browser tests don't run in CI on each push. The pre-push hook runs the full suite when a push changes the extension, the helper, what the helper loads, the tests or `package.json`. Skip it once with `git push --no-verify`.

A design change updates its story in the same commit, and the tests check for missing stories. See [CONTRIBUTING-UI.md](CONTRIBUTING-UI.md).

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira.

## Terms and privacy

Use it at your own risk. This is an independent project. It is not made or endorsed by GitHub. GitHub is a trademark of GitHub, Inc. Read the [terms of use](TERMS.md) and the [privacy page](docs/guides/privacy.md).
