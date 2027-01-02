# How it works

Better Code Review has three parts. You only need the first.

| Part | What it does | Uses your AI account |
|---|---|---|
| Extension | Adds review tools to GitHub pages | No |
| Helper (optional) | Does what a web page cannot, using your `gh` sign-in | Only when an agent you work in uses its tools |
| Agent adapter (optional) | Connects the agent buttons to your own agent | Yes, when you press one |

**Agent features use your own AI account. You may be charged extra.**

We have no server and do not receive your data.

## The extension

The extension reads the pull requests you open on GitHub. It adds statuses, annotations, and **Copy prompt**. Your statuses and annotations are saved in Chrome. Choosing **Resolved** also resolves the conversation on GitHub, where everyone can see it.

## The helper

The helper is a small program on your computer, for macOS and Linux. It finds your copy of the repository for **Open in editor**, and runs your agent adapter. It writes the [logs](helper.md#the-log).

When you open a pull request, it asks GitHub for the comments and the list of files. It keeps a copy of your statuses and annotations on your computer.

Installing it also gives a supported agent, if you have one, [tools to read and change your comments](work-with-your-agent.md). Whatever the agent reads through them is sent to its AI company, even if you never connect an adapter.

[The helper](helper.md) covers its folders and its log.

## The agent adapter

An adapter is a small program that passes requests from the helper to one agent. One [comes with the helper](../../helper/adapters/claude/README.md). For another agent, you can [add your own](getting-started.md#connect-an-agent-adapter).

A connected adapter is also asked about itself and your saved reviews when you open a pull request, without a press.

The [adapter's page](../../helper/adapters/claude/README.md) says what it is allowed to do. See [Agent review](ai-review.md).

When you press an agent button:

1. The extension passes your request to the helper.
2. The helper runs the adapter, which passes it to your agent.
3. The result comes back to the pull request.

| Button | What happens |
|---|---|
| **Run agent review** | Adds findings as pending comments. See [Agent review](ai-review.md) |
| **Edit**, **Draft reply** | Saves the text to GitHub as pending |
| **Explain**, **Check changes** | Shows you the answer and saves it in Chrome |
| **Address** | Can change code in your copy of the repository, then commit and push it |

Only you see pending comments and replies until you submit your review.

## What you may pay

Better Code Review is free. Each press of an agent button draws on your own AI account. Work your agent does with the helper's tools draws on it too. Check your plan first: your AI company sets the prices and limits.

## What your agent receives

The agent buttons send none of your comments until you connect an adapter and press one.

- **Run agent review** sends your prompt and the pull request's address.
- **The other buttons** also send the comment and its thread, the code around it, and your annotations.

Your agent can read more as it works, and may send what it reads to an AI company. Privacy lists [what each button sends](privacy.md#what-goes-to-your-agent).

## Turn it off

To stop using the agent buttons, disconnect your agent in Preferences, under **Your agent adapter**. You can also [remove the helper](helper.md#remove-the-helper). The extension still works without them.
