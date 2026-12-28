# What is an adapter?

An adapter is a small program on your computer that does the AI work for Better Code Review. The extension has no AI of its own. When you press a button such as **Improve with AI**, it asks the Better Code Review Helper, which runs the adapter for your AI.

![The extension in Chrome talks to the Better Code Review Helper on your computer. The helper reads GitHub, and passes AI requests to the AI you chose.](../docs/images/how-it-works.svg)

The Better Code Review Helper runs the adapter. Claude and Codex come with it.

This is what happens when you press **Improve with AI**:

![When you press Improve with AI, the extension sends your comment to your adapter, which starts your AI on your account. The suggestion comes back and you decide whether to use it.](../docs/images/improve-with-ai.svg)

## Examples

- [Claude](../helper/adapters/claude/README.md) does every AI job.
- [Codex](../helper/adapters/codex/README.md) does every AI job, and is untried with the real program.
- [The example](example/README.md) has no AI. It is there to copy.
- An adapter of your own could use your company's own model.

## Make your own

In Preferences, under **Your AI**, choose **Other** and press **Copy prompt**. Paste it into your AI coding tool. It writes the adapter, tests it and tells you the connection name to type.

The test makes real AI calls, which use your plan or add to your bill.

The full rules are in [the adapter interface](INTERFACE.md).

How the extension, the helper and adapters stay in step is in [versions](VERSIONS.md).
