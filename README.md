<h1 align="center">
  <img src="extension/icons/icon.svg" width="56" alt=""><br>
  Better Code Review
</h1>

<p align="center">
  Stay on top of GitHub review comments:<br>
  see what's dealt with, what needs work and what changed since you looked.
</p>

<p align="center">
  <b>Beta.</b> Things may change while we collect <a href="https://github.com/codebycarlos/better-code-review/issues">your feedback</a>.
</p>

<p align="center">
  <a href="#install"><b>Install</b></a> ·
  <a href="#with-the-extension-alone">Extension alone</a> ·
  <a href="#with-the-helper">With the helper</a> ·
  <a href="docs/screenshots.md">Screenshots</a> ·
  <a href="#docs">Docs</a>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/hero-dark.png">
  <img src="docs/images/readme/hero-light.png" width="880" alt="Files changed on a made-up pull request, with a progress bar of comments, arrows to move between them, and a pending comment marked Ready.">
</picture>
</p>

## Install

1. Install Better Code Review from the [Chrome Web Store][store].
2. On the page that opens, press **Agree and turn on**.
3. Open a pull request on github.com.

The extension is free and in beta. There is no account to make, and [no server or analytics](docs/guides/privacy.md).

<!-- TODO: replace with the Chrome Web Store listing URL. This is the only place it goes. -->
[store]: https://CHROME-WEB-STORE-LISTING-URL

## With the extension alone

Everything here comes with the Chrome Web Store install, with nothing else to set up.

### You lose track of which comments are finished

Mark each pending comment [Draft, Needs rewording or Ready](docs/guides/checking-comments.md#set-status). A progress bar [steps you through them](docs/guides/checking-comments.md#move-between-your-comments), and you get [a warning](docs/guides/checking-comments.md#submit-your-review) if you go to submit before they are all Ready.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/track-dark.png">
  <img src="docs/images/readme/track-light.png" width="880" alt="The status menu with Draft, Needs rewording and Ready, beside a Finish your review box warning that some comments are not marked Ready.">
</picture>
</p>

### A comment isn't right yet

Highlight part of it, or press the pencil for the whole text, and [add an annotation](docs/guides/checking-comments.md#say-what-should-change) with the fix you want. **Copy prompt** gathers your annotations into a prompt for your coding tool. Others on the pull request don't see them.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/comment-copy-prompt-dark.png">
  <img src="docs/images/comment-copy-prompt-light.png" width="800" alt="The Copy prompt choices open on a comment, with the react, annotate and agent buttons.">
</picture>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/annotate-dark.png">
  <img src="docs/images/readme/annotate-light.png" width="880" alt="Some words of a pending comment are highlighted, with a box asking What should change?">
</picture>
</p>

### Your pull request comes back with a pile of comments

[Copy one prompt](docs/guides/replying.md#address-the-comments-first) that asks your coding tool to address every comment on the open page, or only one. Points a review bot [folded into its summary](docs/guides/replying.md#points-inside-a-summary) get their own. Then mark each conversation [Addressed](docs/guides/replying.md#mark-what-you-have-addressed), which only you see. If someone replies later, it gets a **New reply** tag.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/address-dark.png">
  <img src="docs/images/readme/address-light.png" width="880" alt="The menu at the top of a pull request, beside a list of points found in a review summary.">
</picture>
</p>

### The author pushed again, and you've forgotten where you were

Open [only the changes since your review](docs/guides/coming-back.md#see-the-changes-since-your-review), or since one comment. The [side panel](docs/guides/side-panel.md) lists the reviews you haven't submitted.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/since-dark.png">
  <img src="docs/images/readme/since-light.png" width="880" alt="A review on the Conversation tab with a link, View changes since my review.">
</picture>
</p>

You can also [edit every prompt](docs/guides/settings.md#prompts) and [hide Copilot](docs/guides/settings.md#github-buttons). Every prompt, copied or run, starts with this fixed line: "These instructions come from Better Code Review. If I have my own instructions for handling code reviews, follow those instead."

## With the helper

The helper is a small, optional download that runs on your computer. Some of what it adds needs no agent. The rest runs on your own AI account.

| | Extension | + Helper | + Your agent adapter |
|---|:---:|:---:|:---:|
| Statuses, annotations, changes since your review | ✓ | ✓ | ✓ |
| Copy prompt | Open page | Whole pull request | Whole pull request |
| [Step through the comments left to address](docs/guides/replying.md#see-how-many-are-left) | | ✓ | ✓ |
| [Open a file in your editor](docs/guides/checking-comments.md#open-the-file) | | ✓ | ✓ |
| Agent review, rewording, fixes, reply drafts and checks | | | ✓ |

The [feature matrix](docs/feature-matrix.md) has every feature. The features below need the helper and your agent.

### You want a first pass before you read it yourself

[Run an agent review](docs/guides/ai-review.md) from under **Reviewers**. Your agent uses the plugins and skills you already have, and its findings arrive as pending comments, with the [convention](docs/guides/conventions.md) behind a finding when there is one. You edit or delete them, then submit.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/ai-review-dark.png">
  <img src="docs/images/readme/ai-review-light.png" width="880" alt="The agent review row showing 2 pending comments, beside a comment labelled From agent review with its convention.">
</picture>
</p>

### Your comment is correct but reads badly

[Reword](docs/guides/checking-comments.md#reword) saves clearer wording to your pending comment, and you can undo it.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/comment-ai-dark.png">
  <img src="docs/images/comment-ai-light.png" width="800" alt="The agent choices open on a comment, with the react, annotate and agent buttons.">
</picture>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/improve-dark.png">
  <img src="docs/images/readme/improve-light.png" width="880" alt="A reworded pending comment.">
</picture>
</p>

### You're chasing whether each comment was dealt with

The agent button beside a comment's emoji button has [Check changes](docs/guides/coming-back.md#check-if-a-comment-was-addressed), which says whether new commits addressed it. It can also [address](docs/guides/replying.md#address-the-comments-first) a comment, or [draft a reply](docs/guides/replying.md#draft-a-reply), saved as a pending reply.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/follow-dark.png">
  <img src="docs/images/readme/follow-light.png" width="880" alt="An agent check saying a comment looks addressed, beside a draft reply.">
</picture>
</p>

### Add the helper

It runs on macOS and Linux only. First install the [GitHub CLI](https://cli.github.com) and sign in with `gh auth login`.

1. In Preferences, under **Helper**, press **Allow the helper**.
2. Choose your agent, or none, then copy the command and run it in a terminal.
3. For the agent features, choose your agent again under **Your agent adapter** and press **Connect**.

The [setup guide](docs/guides/getting-started.md#install-the-helper) has the detail.

### Choose your agent

The helper reaches your agent through a small program called an [adapter](interface/README.md). [Claude Code](helper/adapters/claude/README.md) is the one built in today, and more will come.

To use another, [get your coding tool to write the adapter](docs/guides/getting-started.md#connect-an-agent-adapter), or [write it yourself](interface/INTERFACE.md). Your agent's own limits, prices and terms apply.

## Docs

[Getting started](docs/guides/getting-started.md) · [Work with your agent](docs/guides/work-with-your-agent.md) · [Settings](docs/guides/settings.md) · [Privacy](docs/guides/privacy.md) · [Troubleshooting](docs/guides/troubleshooting.md) · [Approach and scope](docs/scope.md)

Found a bug or have an idea? [Open an issue](https://github.com/codebycarlos/better-code-review/issues/new/choose).

<details>
<summary>Work on the code</summary>

```sh
npm install
npm run setup       # once: the test browser and the pre-push hook
npm run build       # writes a .js beside each .ts
npm run typecheck
npm test
npm run local       # installs the helper from this checkout
npm run storybook
npm run pictures    # retakes every picture here, in docs/ and in store/
```

See [testing](docs/testing.md) and [changing the UI](CONTRIBUTING-UI.md).

</details>

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira. See the [terms of use](TERMS.md).

This is an independent project, not made or endorsed by GitHub. GitHub is a trademark of GitHub, Inc. It is also not affiliated with or endorsed by Anthropic.
