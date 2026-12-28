# What is an adapter?

Better Code Review works on its own, with no AI. If you want the AI features, an adapter is the small program that connects your AI to it. Claude and Codex come with the helper, so you only need this page to use another AI. When you press a button such as **Improve with AI**, the extension asks the helper, which runs the adapter for your AI.

![The extension works on GitHub pages by itself. An optional helper adds more counts and passes requests to your AI. Its MCP server gives your agent tools.](../docs/images/how-it-works.svg)

This is what happens when you press **Improve with AI**:

![When you press Improve with AI, the extension sends your comment to your adapter, which starts your AI on your account. The suggestion comes back and you decide whether to use it.](../docs/images/improve-with-ai.svg)

## Examples

- [Claude](../helper/adapters/claude/README.md) does every AI job.
- [Codex](../helper/adapters/codex/README.md) does every AI job, and is untried with the real program.
- [The example](example/README.md) has no AI. It is there to copy.
- An adapter of your own could use your company's own model.

## Make your own

In Preferences, under **Your AI**, choose **Other** and press **Copy prompt**. Paste it into your AI coding tool. It writes the adapter, tests it and tells you the adapter name to type.

The test makes real AI calls, which use your plan or add to your bill.

The full rules are in [the adapter interface](INTERFACE.md).

How the extension, the helper and adapters stay in step is in [versions](VERSIONS.md).
