# Architecture

Better Code Review is a Chrome extension. A helper program and an AI are optional.

In the diagrams, green is the extension, blue is the helper and what it provides, purple is AI, and grey is outside this project.
A solid box is always there and a dashed box is optional. A solid arrow always happens and a dashed one needs an optional part. A shaded background shows a place or group.

![The extension works with GitHub on its own. An optional helper talks to GitHub and to an optional AI, and has an MCP server for your agent.](images/architecture.svg)

## The parts

- **Extension.** Adds the review tools to GitHub pages. It works on its own.
- **Helper.** Connects the extension and your agent to GitHub and your AI. It runs on your computer, started by Chrome or by your agent with the `mcp` command, and opens no network port.
- **Adapter.** Lets the helper talk to one AI. Adapters for Claude and Codex come with it (Codex is untested with the real program), and your agent can write one for another AI.
- **MCP server.** Gives your agent tools for your comments. It is part of the helper.
- **Your AI.** Does the writing and reviewing when you ask, on your own account.
- **Copy prompt.** Hands a comment to any AI as text to paste, with no helper needed.

## Statuses, notes and drafts

![The extension and your agent both use a file of statuses and drafts that the helper keeps](images/sync.svg)

The extension saves these in Chrome. The helper keeps a second copy in a file, because your agent can't read Chrome's storage.

## What leaves your computer

| Goes to | What is sent | When |
|---|---|---|
| GitHub | Requests to load the pull request, threads you resolve, comments you send, and pending comments your agent rewrites | When you use the page, or ask your agent to |
| Your AI provider | The comments and the code they are about | When you press an AI button, paste a prompt or ask your agent |

## Who can do what

| Action | You | Extension | Agent |
|---|---|---|---|
| Set a status, or resolve a thread | Yes | When you choose it | Yes |
| Write a draft | Yes | Yes | Yes |
| Annotate a pending comment | Yes | Saves it | Reads it |
| Rewrite your own pending comment | Yes | When you choose it | Yes |

The last column covers only the helper's tools. Your agent may reach GitHub in other ways, such as by running commands, which its own permission settings control.

## Setup

![Install the extension and you are done. Optionally, add the helper and choose an AI or none.](images/setup.svg)

## Versions

The extension and the helper update separately. The extension asks you to update the helper when a feature needs a newer one.
