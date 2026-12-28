# Architecture

Better Code Review is a Chrome extension that works on its own. You can add a helper program, and then an AI, to get more. This page shows how they fit together.

All the diagrams use one key. Green is the extension, blue is the helper and what it provides (neither runs any AI), purple is only AI, and grey is outside this project.
A solid box is always there and a dashed box is optional. A solid arrow always happens and a dashed one only if you add the optional part. A shaded background shows a place or group.

This picture shows everything added.

![The extension works with GitHub on its own. An optional helper talks to GitHub and to an optional AI, and has an MCP server for your agent.](images/architecture.svg)

## The parts

- **Extension.** Adds the buttons, statuses, notes and drafts you see on GitHub pages. It has no AI in it, and you can use it without the helper.
- **Helper.** A program on your computer that talks to GitHub and to your AI. Chrome starts it when the extension needs it. Your AI agent can start it too, with the `mcp` command. It doesn't stay running in the background or open a network port.
- **Adapter.** The small piece of the helper that lets it talk to one AI. The helper comes with one for Claude and one for Codex, and you choose between them in setup. Nobody has tried the Codex one with the real Codex yet. If you use a different AI, ask your AI agent to write an adapter for it.
- **Copy prompt.** Copies a prompt for you to paste into any AI. You don't need the helper for this.

## Statuses, notes and drafts

![The extension and your agent both use a file of statuses, notes and drafts that the helper keeps](images/sync.svg)

The extension saves these in Chrome. If you install the helper, it keeps a second copy in a file on your computer, because your agent can't see what Chrome has saved.

## What leaves your computer

| Goes to | What is sent | When |
|---|---|---|
| GitHub | Requests to load the pull request, threads you resolve, and comments you send | When you use the page, or ask your agent to |
| Your AI provider | The comments, the code they are about, and your private notes | When you press an AI button, paste a prompt or ask your agent |

Your private notes are never posted to GitHub, but your AI does read them.

## Who can do what

| Action | You | Extension | Agent |
|---|---|---|---|
| Set a status, or resolve a thread | Yes | When you choose it | Yes |
| Write a note or draft | Yes | Yes | Yes |
| Send a comment or submit a review | Yes | No | No |

The last column is about the tools the helper gives your agent. The agent may be able to reach GitHub in other ways, such as by running commands. You control that in the agent's own permission settings.

## Setup

![Install the extension and you are done. Optionally, add the helper and choose an AI or none.](images/setup.svg)

## Versions

You can update the extension and the helper separately. An older helper still does everything it already could. The extension asks you to update it only when you use something it's too old for.
