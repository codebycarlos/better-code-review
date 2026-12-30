# What is an adapter?

An adapter is the small program that connects your agent to Better Code Review. [Claude Code](../helper/adapters/claude/README.md) comes with the helper, so you only need this page to use another agent.

![The extension works on GitHub pages by itself. An optional helper adds more counts and passes requests to your agent. Its MCP server gives your agent tools.](../docs/images/how-it-works.svg)

When you press **Reword**:

![When you press Reword, the extension sends your comment to your adapter, which starts your agent on your account. The new wording is saved to your pending comment, and you can undo it.](../docs/images/improve-with-ai.svg)

## Make your own

In Preferences, under **Your agent adapter**, choose **Other** and press **Copy prompt**. Paste it into your AI coding tool. It writes the adapter, tests it and tells you the name to type. The test makes real calls to your agent, which use your plan or add to your bill.

To write one by hand, copy [the example](example/README.md) and follow [the interface](INTERFACE.md). See also [versions](VERSIONS.md).
