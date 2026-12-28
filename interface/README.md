# What is a provider?

A provider is a small program on your computer that does the AI work for Better Code Review. The extension has no AI of its own. When you press a button such as **Improve with AI**, it asks your provider.

![The extension runs in Chrome and runs no AI. An optional helper reads GitHub for it. Separately, an optional provider passes requests to your own AI, on your account.](../docs/images/how-it-works.svg)

The helper is a different program. It reads GitHub for the extension.

This is what happens when you press **Improve with AI**:

![When you press Improve with AI, the extension sends your comment to your provider, which starts your AI on your account. The suggestion comes back and you decide whether to use it.](../docs/images/improve-with-ai.svg)

## Examples

- [`providers/claude`](../providers/claude/README.md) does every AI job.
- [`providers/codex`](../providers/codex/README.md) does every AI job, and is untried with the real program.
- [`providers/example`](../providers/example/README.md) has no AI. It is there to copy.
- A provider of your own could use your company's own model.

## Make your own

In Preferences, under **Your AI**, choose **Other** and press **Copy prompt**. Paste it into your AI coding tool. It writes the provider, tests it and tells you the connection name to type.

The test makes real AI calls, which use your plan or add to your bill.

The full rules are in [the provider interface](INTERFACE.md).
