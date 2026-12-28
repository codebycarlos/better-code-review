# Better Code Review

A Chrome extension that helps you work through code review comments on GitHub.
[See what each feature looks like](docs/screenshots.md).

![Files changed with a progress bar of ready comments, arrows to move between them, and a comment with Copy prompt and Status: Needs work.](docs/images/progress.png)

## How it works

The extension adds buttons to GitHub. It runs no AI itself.

Some buttons need the Better Code Review Helper, a small program you install on your computer. It reads GitHub for the extension, and it only changes something there when you press a button for it. If you want the AI features, the helper also passes your request to Claude Code or Codex. You choose which.

The AI runs on your own subscription or API account, so its limits, prices and privacy terms apply. We never receive your code.

![The extension in Chrome talks to the Better Code Review Helper on your computer. The helper reads GitHub, and passes AI requests to the AI you chose.](docs/images/how-it-works.svg)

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

### Needs the helper and an AI

- [Improve the wording](docs/guides/checking-comments.md#improve-with-ai) of a comment
- [Run an AI review](docs/guides/ai-review.md). Its comments stay pending until you submit them
- [Check if a comment was addressed](docs/guides/coming-back.md#check-if-a-comment-was-addressed)
- [Draft replies](docs/guides/replying.md#draft-a-reply-with-ai) for you to check and send
- [Ask AI about a comment](docs/guides/checking-comments.md#ask-ai-about-a-comment)

The [feature matrix](docs/feature-matrix.md) has every feature and its limits.

## Quick start

Better Code Review is in beta. You need Google Chrome.

1. Install Better Code Review from the [Chrome Web Store][store].
2. On the page that opens, press **Agree and turn on**.
3. Open a pull request on github.com.

<!-- TODO: replace with the Chrome Web Store listing URL. This is the only place it goes. -->
[store]: https://CHROME-WEB-STORE-LISTING-URL

### Add the helper

You also need macOS or Linux, Python 3 and the [GitHub command line tool](https://cli.github.com), signed in with `gh auth login`.

The first release of the helper is still a draft, so it has no download yet. Until it is published, [install it from the code](docs/guides/getting-started.md#install-the-helper).

1. In Preferences, under **Helper**, press **Allow the helper** and allow what Chrome asks.
2. Say which AI you want to use, then press **Download the helper**.
3. Run `sh ~/Downloads/better-code-review-helper.sh` in a terminal. Preferences notices when it is done.

### Or ask your AI agent

Paste this into Claude Code or Codex. For Codex, change `--ai claude` to `--ai codex`.

```text
Set up Better Code Review on this computer.
1. Ask me to install Better Code Review from the Chrome Web Store, and wait until I have.
2. Download https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review-helper.sh and run it with: sh better-code-review-helper.sh --ai claude
3. Check that gh auth status succeeds.
Then tell me how to allow the helper in Preferences and connect my AI there.
```

## Choose your AI

In Preferences, open **AI (optional)**, then **Your AI**, and press **Connect** on one:

- [Claude Code](helper/adapters/claude/README.md). To change how it does each job, see [its skills](helper/adapters/claude/SKILLS.md).
- [Codex](helper/adapters/codex/README.md). Nobody has tried it with real Codex yet, and it may be able to read other files on your computer. Read its page first.
- **Other.** Press **Copy prompt** and paste it into your AI coding tool. It writes a small adapter for your AI. The code runs on your computer, so read it first.

To write an adapter by hand, copy the [example](interface/example/README.md) and follow [the interface](interface/INTERFACE.md).

## Connect your AI agent

Adding the helper also connects Claude Code and Codex, if they're installed. If you install one later, run the helper's install command again. Your agent can read your comments, statuses, private notes and drafts, set a status, write a note or draft, and resolve or reopen a conversation. It can't submit a review or send a comment.

For another agent, add a local (stdio) MCP server whose command is the full path to `.local/share/ai-pr-review/helper/<version>/launcher` in your home folder (not `~`) and whose argument is `mcp`. Use the version folder you find there, and update the path after each helper update.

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

## Install by hand

If you can't use the Chrome Web Store, download [better-code-review.zip](https://github.com/codebycarlos/better-code-review/releases/latest/download/better-code-review.zip), unzip it, turn on **Developer mode** on `chrome://extensions` and press **Load unpacked**. This copy does not update itself. The download works once the first release is published.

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
