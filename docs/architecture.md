# Architecture

Better Code Review is a Chrome extension. A helper program and an agent are optional.

In the diagrams, green is the extension, blue is the helper and what it provides, purple is the agent, and grey is outside this project. Dashed boxes and arrows are optional.

![The extension works with GitHub on its own. An optional helper talks to GitHub and to an optional agent, and has an MCP server for your agent.](images/architecture.svg)

To install it, see [Getting started](guides/getting-started.md).

## The parts

- **Extension.** Adds the review tools to GitHub pages. It works on its own.
- **[Helper](guides/helper.md).** A program on your computer that does what a web page can't. It uses your `gh` sign-in, is started by Chrome or by your agent with the `mcp` command, and opens no network port.
- **Agent adapter.** A program the helper runs to do what the agent buttons ask, on your own account. It has all your rights. One for Claude comes with the helper and uses auto permission mode. To use another agent, see [the adapter interface](../interface/INTERFACE.md).
- **MCP server.** Part of the helper, giving the agent you work in [tools for your comments](guides/work-with-your-agent.md).
- **Copy prompt.** Copies a comment as text to paste into any agent, without the helper.

## Statuses, annotations and drafts

![The extension and your agent share the helper's copy of your statuses, annotations and drafts](images/sync.svg)

The extension saves these in Chrome. The helper keeps a second copy, because your agent can't read Chrome's storage. The two sync while a pull request page is open. The later change is kept, except that two drafts written separately are joined.

## Where things are kept

| What | Where |
|---|---|
| The extension's data | `chrome.storage.local` |
| The helper's data, including the Claude adapter's settings and jobs | One SQLite database, `~/.local/share/better-code-review/helper.db` |
| Review files (JSON), the Claude adapter's included | The reviews folder, `~/.local/share/better-code-review/reviews/` unless you set another |
| Your own adapters | `~/.local/share/better-code-review/adapters/<name>/adapter` |

[The helper guide](guides/helper.md) covers its folders, log and removal. See also the [review file format](reviewer-contract.md).

## What leaves your computer

| Goes to | What is sent | When |
|---|---|---|
| GitHub | Requests to load pull requests, comments and replies, threads resolved or reopened, pending comments added or rewritten, and commits from Address or Revert | When you use the page, or an agent acts for you |
| Your AI provider | Your prompt, comments, annotations and any code the agent reads | When you press an agent button, paste a prompt or ask your agent |

## Who can do what

| Action | You | Extension | Agent |
|---|---|---|---|
| Set a status | Yes | When you choose it, or after Address | Yes |
| Resolve a thread | Yes | When you choose it | Yes |
| Write a draft | Yes | Yes | Yes |
| Annotate a comment | Yes | Saves it | When you ask |
| Rewrite your own pending comment | Yes | When you choose it | Yes |

The last column is the agent you work in, using the helper's tools. It may reach GitHub in other ways, such as by running commands, which its own permission settings control.

## Versions

The extension and the helper update separately. The extension asks you to update the helper when a feature needs a newer one.
