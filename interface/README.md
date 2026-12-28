# What is a provider?

A provider is a small program on your computer that does the AI work for Better Code Review. The extension has no AI of its own. When you press a button such as **Improve with AI**, it asks your provider.

```mermaid
flowchart LR
  A[You press a button] --> B[Extension]
  B -->|request| C[Your provider]
  C --> D[An AI model]
  C -->|answer| B
```

## Examples

- [`providers/claude`](../providers/claude/README.md) does every AI job.
- [`providers/codex`](../providers/codex/README.md) does every AI job, and is untried with the real program.
- [`providers/example`](../providers/example/README.md) has no AI. It is there to copy.
- A provider of your own could use your company's own model.

## Make your own

In Preferences, under **Your AI**, choose **Other** and press **Copy prompt**. Paste it into your AI coding tool. It writes the provider, tests it and tells you the connection name to type.

The test makes real AI calls, which use your plan or add to your bill.

The full rules are in [the provider interface](INTERFACE.md).
