# Architecture

This page describes the design with one helper and agent tools. Some of it is still being built.

![How the pieces fit](images/architecture.svg)

## The pieces

- **Extension.** Adds review tools to GitHub pages. It runs no AI and works on its own.
- **Helper.** One optional program. Chrome starts it when the extension asks. Your AI tool starts it as `mcp`. It runs no background service and opens no network port.
- **Adapters.** The part of the helper that talks to Claude or Codex. You pick one at setup. Codex has not been tried yet. Another AI can be added with your own adapter.
- **Copy prompt.** Still there. It works with any AI and needs no helper.

## Statuses, notes and drafts

![How your agent and the extension stay in step](images/sync.svg)

Without the helper they stay in Chrome. With it, a second copy lives on your computer so your agent can use it.

## What leaves your computer

| Goes to | What | When |
|---|---|---|
| GitHub | Requests for the pull request, resolving a thread, and anything you send yourself | When you or your agent ask |
| Your AI provider | The comments and code involved, and your private notes | When you press an AI button, paste a prompt or ask your agent |

Private notes are never posted to GitHub. They are meant for your AI to read.

## Who can do what

| Action | You | Extension | Agent |
|---|---|---|---|
| Set a status, including resolve | Yes | When you choose it | Yes |
| Write a note or draft | Yes | Yes | Yes |
| Send a comment or submit a review | Yes | No | No |

The agent row covers the helper's tools. Your AI tool may have other ways to reach GitHub, such as running commands. Its own permission settings control those.

## Setup

![Setting it up](images/setup.svg)

## Versions

The extension and the helper each say which message version they speak. An older helper keeps working for everything it understands. You are asked to update only when it is too old for what you need.
