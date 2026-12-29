# Architecture

Better Code Review is a Chrome extension. A helper program and an AI are optional.

In the diagrams, green is the extension, blue is the helper and what it provides, purple is AI, and grey is outside this project.
A solid box is always there and a dashed box is optional. A solid arrow always happens and a dashed one needs an optional part. A shaded background shows a place or group.

![The extension works with GitHub on its own. An optional helper talks to GitHub and to an optional AI, and has an MCP server for your agent.](images/architecture.svg)

## The parts

- **Extension.** Adds the buttons, statuses, notes and drafts to GitHub pages.
- **Helper.** A program on your computer that talks to GitHub and to your AI. Chrome starts it when needed, and your agent can start it with the `mcp` command. It opens no network port.
- **Adapter.** The part of the helper that talks to one AI. It comes with Claude and Codex (untested with the real Codex). For another AI, ask your agent to write one.
- **Copy prompt.** Copies a prompt to paste into any AI. Works without the helper.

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
| Say what should change in a pending comment | Yes | Saves it | Reads it |
| Rewrite your own pending comment | Yes | When you choose it | Yes |
| Send a comment or submit a review | Yes | No | No |

The last column covers only the helper's tools. Your agent may reach GitHub in other ways, such as by running commands, which its own permission settings control.

## Setup

![Install the extension and you are done. Optionally, add the helper and choose an AI or none.](images/setup.svg)

## Versions

The extension and the helper update separately. The extension asks you to update the helper when a feature needs a newer one.
