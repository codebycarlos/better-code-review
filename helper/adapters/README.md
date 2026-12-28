# Adapters

An adapter is how the Better Code Review Helper talks to one AI.

- [Claude Code](claude/README.md)
- [Codex](codex/README.md). Nobody has tried it with real Codex yet.

To use another AI, write your own and save it as `~/.local/share/better-code-review/adapters/<name>/adapter`. Then type
`<name>` under **Your AI** in Preferences. Start with [the example](../../interface/example/README.md) and
[the interface](../../interface/INTERFACE.md).
