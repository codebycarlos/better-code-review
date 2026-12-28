# What is an adapter?

An adapter is the small program that connects your AI to Better Code Review. [Claude Code](../helper/adapters/claude/README.md) and [Codex](../helper/adapters/codex/README.md) (untried with the real program) come with the helper, so you only need this page to use another AI.

![The extension works on GitHub pages by itself. An optional helper adds more counts and passes requests to your AI. Its MCP server gives your agent tools.](../docs/images/how-it-works.svg)

When you press **Improve with AI**:

![When you press Improve with AI, the extension sends your comment to your adapter, which starts your AI on your account. The suggestion comes back and you decide whether to use it.](../docs/images/improve-with-ai.svg)

## Make your own

In Preferences, under **Your AI**, choose **Other** and press **Copy prompt**. Paste it into your AI coding tool. It writes the adapter, tests it and tells you the name to type. The test makes real AI calls, which use your plan or add to your bill.

To write one by hand, copy [the example](example/README.md) and follow [the interface](INTERFACE.md). See also [versions](VERSIONS.md).
