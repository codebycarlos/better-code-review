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
  <a href="#docs">Docs</a>
</p>

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/hero-dark.png">
  <img src="docs/images/readme/hero-light.png" width="880" alt="Files changed on a made-up pull request, with a progress bar of comments and an annotation being written on a pending comment marked Needs editing.">
</picture>
</p>

## Deal with a comment someone left you

Press the agent button on it. Your agent can explain it, [address it](docs/guides/replying.md#address-the-comments-first), [check whether later commits dealt with it](docs/guides/coming-back.md#check-if-a-comment-was-addressed) or [draft the reply](docs/guides/replying.md#draft-a-reply) for you to edit. With no agent connected, each choice copies a prompt instead.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/reply-dark.png">
  <img src="docs/images/readme/reply-light.png" width="880" alt="Another reviewer's comment with the agent menu open: Explain, Address, Check changes and Draft reply.">
</picture>

## Install

1. Install Better Code Review from the [Chrome Web Store][store].
2. On the page that opens, press **Agree and turn on**.
3. Open a pull request on github.com.

The extension is free and in beta. There is no account to make, and [no server or analytics](docs/guides/privacy.md).

<!-- TODO: replace with the Chrome Web Store listing URL. This is the only place it goes. -->
[store]: https://CHROME-WEB-STORE-LISTING-URL

## With the extension alone

### You lose track of which comments are finished

Mark each pending comment [Draft, Needs editing or Ready](docs/guides/checking-comments.md#set-status). A progress bar [steps you through them](docs/guides/checking-comments.md#move-between-your-comments), and GitHub's submit box [warns you](docs/guides/checking-comments.md#submit-your-review) if any aren't Ready.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/track-dark.png">
  <img src="docs/images/readme/track-light.png" width="880" alt="The status menu with Draft, Needs editing and Ready, beside a Finish your review box warning that some comments are not marked Ready.">
</picture>
</p>

### A comment isn't right yet

Select some words, or press the highlighter for the whole comment, and [add an annotation](docs/guides/checking-comments.md#say-what-should-change) saying what to change. **Copy prompt** includes your annotations. Only you and your agent see them.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/annotate-dark.png">
  <img src="docs/images/readme/annotate-light.png" width="880" alt="Some words of a pending comment are highlighted, with a box headed Annotate">
</picture>
</p>

### Your pull request comes back with a pile of comments

[Copy one prompt](docs/guides/replying.md#address-the-comments-first) for the comments still to address on the open page, or for just one. [Points folded into a review bot's summary](docs/guides/replying.md#points-inside-a-summary) get their own. Then mark each conversation [Addressed](docs/guides/replying.md#mark-what-you-have-addressed), which only you see. If someone replies later, it gets a **New reply** tag.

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

You can also [change every prompt](docs/guides/settings.md#prompts). GitHub's Copilot controls are hidden unless you [turn them back on](docs/guides/settings.md#github-buttons).

## With the helper

The helper is a small, optional program that runs on your computer (macOS or Linux). The agent features use your own agent account.

| | Extension | + Helper | + Your agent adapter |
|---|:---:|:---:|:---:|
| Statuses, annotations, changes since your review | ✓ | ✓ | ✓ |
| [Copy prompt](docs/guides/checking-comments.md#run-or-copy-a-prompt) | Open page | Whole pull request | Whole pull request |
| [Step through the comments left to address](docs/guides/replying.md#see-how-many-are-left) | | ✓ | ✓ |
| [Open a file in your editor](docs/guides/checking-comments.md#open-the-file) | | ✓ | ✓ |
| [Ask the agent you work in](docs/guides/work-with-your-agent.md) to read and change your comments | | ✓ | ✓ |
| Agent review, editing, fixes, reply drafts and checks | | | ✓ |

The [feature matrix](docs/feature-matrix.md) has every feature. The ones below need an agent adapter.

### You want a first pass before you read it yourself

[Run an agent review](docs/guides/ai-review.md) from under **Reviewers**. Your agent reviews with your own plugins and skills, and its findings arrive as pending comments for you to edit, delete or submit. A finding can show the [convention](docs/guides/ai-review.md) behind it.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/ai-review-dark.png">
  <img src="docs/images/readme/ai-review-light.png" width="880" alt="The agent review row showing 2 pending comments, beside a comment labelled From agent review with its convention.">
</picture>
</p>

### Your comment is correct but reads badly

[Edit](docs/guides/checking-comments.md#edit) saves clearer wording to your pending comment, and you can undo it.

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/improve-dark.png">
  <img src="docs/images/readme/improve-light.png" width="880" alt="An edited pending comment.">
</picture>
</p>

### You're chasing whether each comment was dealt with

Press the agent button on a comment, then [Check changes](docs/guides/coming-back.md#check-if-a-comment-was-addressed) to see whether new commits addressed it. You can also have your agent [address it](docs/guides/replying.md#address-the-comments-first) or [draft a reply](docs/guides/replying.md#draft-a-reply).

<p align="center">
<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/readme/follow-dark.png">
  <img src="docs/images/readme/follow-light.png" width="880" alt="An agent check saying a comment looks addressed, with the commit it checked.">
</picture>
</p>

### Add the helper

Open Preferences and press **Allow the helper**, then follow the [setup guide](docs/guides/getting-started.md#install-the-helper). You need the [GitHub CLI](https://cli.github.com), signed in.

### Choose your agent

[Claude Code](helper/adapters/claude/README.md) works today. For another agent, your coding tool can [write the adapter](docs/guides/getting-started.md#connect-an-agent-adapter), or you can [write it yourself](helper/adapters/README.md). Your agent's own limits, prices and terms apply.

## Docs

[Getting started](docs/guides/getting-started.md) · [Work with your agent](docs/guides/work-with-your-agent.md) · [Comment numbers](docs/guides/comment-numbers.md) · [The helper](docs/guides/helper.md) · [Settings](docs/guides/settings.md) · [Privacy](docs/guides/privacy.md) · [Troubleshooting](docs/guides/troubleshooting.md) · [Approach and scope](docs/scope.md)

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

See [architecture](docs/architecture.md), the [extension contract](extension/CONTRACT.md), [testing](docs/testing.md), [changing the UI](CONTRIBUTING-UI.md) and [publishing to the store](store/README.md).

</details>

## Licence

[MIT](LICENSE). Copyright 2026 Carlos Vieira. See the [terms of use](TERMS.md).

An independent project, not made or endorsed by GitHub or Anthropic.
