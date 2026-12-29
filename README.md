# Better Code Review

A Chrome extension that helps you with code review on GitHub. Today it is mostly about review comments.
[See what each feature looks like](docs/screenshots.md).

![Files changed with a progress bar of ready comments and arrows to move between them. A comment from an AI review shows its convention and a suggested rewording.](docs/images/progress.png)

## Quick start

In beta. You need Google Chrome.

1. Install Better Code Review from the [Chrome Web Store][store].
2. On the page that opens, press **Agree and turn on**.
3. Open a pull request on github.com.
4. Press the **Copy prompt** icon under a line comment and paste it into your coding tool. It needs no setup.

<!-- TODO: replace with the Chrome Web Store listing URL. This is the only place it goes. -->
[store]: https://CHROME-WEB-STORE-LISTING-URL

## Features

### What you get when you install it

- [Mark each comment](docs/guides/checking-comments.md#set-status) Needs work or Ready before you submit
- [Annotate your own comment](docs/guides/checking-comments.md#say-what-should-change) to say what should change, and copy it all as a prompt
- [Step through your pending comments](docs/guides/checking-comments.md#move-between-your-comments) and see how many are ready
- [Open the changes](docs/guides/coming-back.md#see-the-changes-since-your-review) since your review from the review itself, or since one comment
- [Copy a prompt](docs/guides/replying.md#address-the-comments-first) that asks your coding tool to address one comment, all of them, or [a point in a bot's summary](docs/guides/replying.md#points-inside-a-summary)
- [Ask follow-up questions about a comment](docs/guides/checking-comments.md#ask-about-a-comment) in your coding tool, with a copied prompt
- [Mark a conversation Addressed](docs/guides/replying.md#mark-what-you-have-addressed), private to you and separate from GitHub's Resolved, and spot new replies to it
- [Change every prompt](docs/guides/settings.md#prompts): what you copy and what each AI button asks. Nothing is hidden, and each has a reset
- [Get a warning](docs/guides/checking-comments.md#submit-your-review) if you finish a review with comments not marked Ready
- [See your unfinished pull requests](docs/guides/side-panel.md#not-submitted-yet) and GitHub inbox in a side panel
- [Hide Copilot](docs/guides/settings.md#github-buttons)

### If you add the helper

- [Open the file in your editor](docs/guides/checking-comments.md#open-the-file), in the copy of the repository it finds
- [Jump between the files](docs/guides/checking-comments.md#jump-between-unviewed-files) you haven't viewed
- [Step through](docs/guides/replying.md#see-how-many-are-left) your pending comments and every submitted conversation
- [Work with your agent](docs/guides/work-with-your-agent.md): an agent such as Claude Code or Codex can read your comments and rewrite pending ones
- [Point your agent at a comment](docs/guides/comment-numbers.md): say its number, such as "#1 - address, #2 - reword", or copy its link

### If you also connect your AI

- [Improve the wording](docs/guides/checking-comments.md#improve-with-ai) of a comment
- [Run an AI review](docs/guides/ai-review.md#read-the-result)
- [Check if a comment was addressed](docs/guides/coming-back.md#check-if-a-comment-was-addressed)
- [Draft replies](docs/guides/replying.md#draft-a-reply-with-ai)

The [feature matrix](docs/feature-matrix.md) has every feature and its limits.

## Optional: add the helper

The helper is a small program on your computer. You need it for two separate things:

- **Features that need no AI.** It reads the whole pull request, not only what's on the open page, so you can step through every comment and unviewed file and copy a prompt for all of them. It also lets your coding agent work with your comments.
- **Every AI button.** Improve with AI, AI review and reply drafts reach your AI through the helper.

Everything else works without it. It runs on macOS and Linux only for now; Windows is coming soon. To install it, you need Python 3 and the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

In Preferences, under **Helper**, press **Allow the helper** and [follow the steps](docs/guides/getting-started.md#install-the-helper).

![The extension works on GitHub pages by itself. An optional helper adds more counts and passes requests to your AI. Its MCP server gives your agent tools.](docs/images/how-it-works.svg)

## Optional: add your AI

This needs the helper. The AI runs on your own account, so its limits, prices and privacy terms apply.

In Preferences, under **Your AI**, choose one and press **Connect**:

- [Claude Code](helper/adapters/claude/README.md)
- [Codex](helper/adapters/codex/README.md). Untested with real Codex, and it may be able to read other files on your computer. Read its page first.
- **Other.** [Get your AI coding tool to write an adapter](docs/guides/getting-started.md#connect-an-ai), or [write one yourself](interface/INTERFACE.md).

### Set up the helper and AI with your AI agent

Install the extension from the Chrome Web Store first.

Paste this into your AI coding tool. It sets up Claude Code. For Codex, change `--ai claude` to `--ai codex`.

```text
Set up Better Code Review on this computer.
1. Run: curl -fsSL https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review-helper.sh | sh -s -- --ai claude
2. Check that gh auth status succeeds.
Then tell me how to allow the helper in Preferences and connect my AI there.
```

## Docs

- [Getting started](docs/guides/getting-started.md)
- [Work with your agent](docs/guides/work-with-your-agent.md)
- [Comment numbers and links](docs/guides/comment-numbers.md)
- [Conventions](docs/guides/conventions.md)
- [Settings](docs/guides/settings.md)
- [Approach and scope](docs/scope.md)
- [Troubleshooting](docs/guides/troubleshooting.md)

## Install by hand

If you can't use the Chrome Web Store, download [better-code-review.zip](https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review.zip), unzip it, turn on **Developer mode** on `chrome://extensions` and press **Load unpacked**. You have to update this copy yourself.

## Feedback

Found a bug or have an idea? [Open an issue](https://github.com/codebycarlos/better-code-review/issues/new/choose), or use the links at the foot of the side panel.

## Development

```sh
npm install
npm run setup       # once: the test browser and the pre-push hook
npm run build       # writes a .js beside each .ts
npm run typecheck
npm test
npm run local       # installs the helper and extension from here
npm run storybook
npm run compare     # pictures of changed stories, against main
npm run pictures    # retakes the docs pictures
```

The pre-push hook runs the full test suite, including the browser tests that CI skips. Skip it once with `git push --no-verify`.

See [docs/testing.md](docs/testing.md) for what to test, and [CONTRIBUTING-UI.md](CONTRIBUTING-UI.md) for design changes.

## Licence

[MIT with the Commons Clause](LICENSE): you may use, copy and change it, but not sell it, or a product or service whose value comes substantially from it. Copyright 2026 Carlos Vieira.

## Terms and privacy

Use it at your own risk. This is an independent project. It is not made or endorsed by GitHub. GitHub is a trademark of GitHub, Inc. Read the [terms of use](TERMS.md) and the [privacy page](docs/guides/privacy.md).
