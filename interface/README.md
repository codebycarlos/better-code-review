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
- [`providers/codex`](../providers/codex/README.md) does reviews only, and has not been tried.
- [`providers/example`](../providers/example/README.md) has no AI. It is there to copy.
- A provider of your own could use your company's own model.

## Make your own

Open this repository in an AI coding tool and paste this:

```text
Write a provider for Better Code Review that uses the AI I choose. Ask me which one first.

1. Read interface/INTERFACE.md and follow it, including every point in its Safety section.
2. Test it with: python3 interface/check_provider.py /full/path/to/provider
   Fix what it reports until it prints "This provider follows the interface."
   If some things cannot be checked, "Nothing wrong was found." is enough: tell me what was not checked.
   The test makes real AI calls, so tell me before you run it.
3. Tell me how to connect the provider to Chrome.
4. Tell me who receives my code when I use it.
```

The test makes real AI calls, which use your plan or add to your bill.

The full rules are in [the provider interface](INTERFACE.md).
