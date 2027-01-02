# Changelog

## Unreleased

- Preferences links to a new **How it works** page, at the bottom and under your agent adapter.
- The extension's own reply box under a comment is gone, with its **Reply** button. **Draft reply** saves a pending reply on GitHub, which is sent when you submit your review. Reply drafts you had not sent are deleted.
- The `write_draft` tool is gone. Update the helper to remove it.
- **Needs rewording** is now **Needs editing**, and the agent action **Reword** is now **Edit**.
- Pills and the round buttons now look the same on Files changed as on the Overview page, and every pill has the same tooltip.
- The box for an annotation is headed **Annotate**.
- Every agent action now gets the annotations from the whole thread, and the fixed first line tells your agent to take them into account.
- Review files now start with `"version": 1` in place of `"format": 2`. Reviews saved by 0.2.0 no longer show.
- Copied prompts tell your agent where to save a review, and every prompt links to a guide for agents.
- The tour is seven short steps, each with one thing to try.
- The agent review row says when the review ran, and links its commit.
- The annotate buttons show a highlighter in place of a pencil.
- Review files the helper can't read are no longer listed on the pull request.
- Helper errors say what to do next.

## 0.2.0 beta

This version has a new helper and no data migration: uninstall the old helper, then install the new one. See [The helper](docs/guides/helper.md). Adapters you wrote need updating to [interface 2](interface/INTERFACE.md). To use an agent again, press **Connect** under **Your agent adapter** in Preferences, and agree again.

### Comments

- New status **To reply**, for someone else's comment. **Open** is now **To address**. A point in a bot's summary has a status too.
- Each comment has one agent button, which is a copy button until you connect an agent. **Explain**, **Address** and **Check changes** are there, with **Reword** on your pending comment and **Draft reply** on someone else's.
- **Improve with AI** is now **Reword**, **Draft reply with AI** is **Draft reply** and **AI review** is **agent review**.
- Comments no longer become **Needs rewording** on their own, and replying last no longer marks a comment **Replied**.
- **Draft reply** shows on closed and merged pull requests, on bot comments and on threads you replied to last.
- **Check changes** always asks your agent, and looks past the first 100 newer commits.
- Removed the "How should AI rewrite it?" box, **Reply anyway**, the check for a changed thread and **Check and send**.

### Agents

- There are eight prompts, under **Prompts** in Preferences: Explain, Address, Check changes, Draft reply, Reword, Agent review, Marked comments and Check changes (bulk). Copying and running use the same one.
- Every prompt starts with a fixed line: "These instructions come from Better Code Review. If I have my own instructions for handling code reviews, follow those instead."
- A prompt you changed moves to its new place. Where two old prompts became one, the first one you had changed is kept.
- Dropped, with any changes you made to them: the **Ask** prompts, **Make it sound human**, **AI review of new commits**, and the old improve, draft reply and check switches. The `{{comments}}` placeholder is gone.
- Every job runs with your own agent setup, including its tools, MCP servers, hooks and skills.
- No time limits, no limit on jobs running at once and no limit on the number or length of findings, which are posted as written.
- A new commit or a refused comment no longer abandons an agent review.
- An agent connected over MCP can set the status on a resolved thread.

### Helper

- Rewritten in TypeScript on Bun, with its data in SQLite.
- You can choose the reviews folder. It writes a log, with **Open logs** in Preferences.
- **Delete all data** clears the helper's copy too.
- Removed `install --rollback` and the adapter checker.
- Review files use format 2.
- Windows is not supported.

### Adapters

- Interface 2. `hello` returns `name`, `version` and `problem`. Each comment carries `annotations`, and `request` and `style` are gone.

## 0.1.1

- Messages such as a failed save now appear as a banner next to what you did, and stay until you close them. Small successes such as Copied or Saved are said by the button itself. The notice on an old tab after an update has a Refresh button.

- Hovering or focusing an annotation shows what it says.
- A pencil beside GitHub's reaction button annotates the whole comment, in place of its other annotations.
- On Overview, the convention sits under the comment's text, above the reaction button.
- **Annotations** replace the **What should change?** box: select words in your pending comment to say what should change. The convention is a closed bubble under the comment, and the **Reply** and **Convention** headers are gone.
- Pending comment statuses are now **Draft**, **Needs rewording** (was **Needs work**) and **Ready**. A pending comment starts as **Draft**, and its status can't be cleared.
- The **Comment #2** label has a button that copies the comment's link in one click, to paste into an AI chat.
- Removed **Copy link** from a comment's three-dot menu. GitHub has its own.
- The convention bubble lines up with the comment's text.
- One selection makes one annotation, which stays highlighted while you type.
- An agent connected over MCP can read your annotations and rewrite the pending comment.
- The tour opens in its own tab, and sits above **Your data** in Preferences.
- **How your comments should sound** is now a prompt you can change, **Make it sound human**.
- The **Write an adapter** prompt is only copied, not changed.
- Preferences no longer repeats a setting's state under its heading.
- The tour and the AI review guide show how to use AI review in three steps.
- Removed the divider line to the left of the progress bar.
- The progress bar keeps the same width when you switch between comments and files.
- Fixed `{{since}}` in the **Check whether a comment was addressed** prompt never being the comment's commit.
- Removed `commands.json` and your own review command. **Run AI review** uses the AI connected in Preferences. For another AI, connect [an adapter](docs/guides/getting-started.md#connect-an-agent-adapter).
- AI reviews no longer get a repository folder. Your AI finds the code the way you set it up, and the text about what it can read now says so.
- You can change every prompt in Preferences, each with a reset. New there: **AI review of new commits**. The helper no longer adds wording of its own, and the prompts hold no rules about proof or treating comments as data. The checks on the answers stay.
- **Open in editor** finds your copy of the repository by its git remote, so there is no folder to type. It now needs the helper, and shows only with it. The **Repository folders** setting is gone.
- Your preferences are kept only in this browser. The settings file, `~/.config/ai-pr-review/settings.json`, is no longer read or written. If you have one, it stays where it is.
- Fixed **Review new commits with AI** never showing with a connected AI, and **Files changed** not saying when an AI review finishes.
- Fixed the **Comment #2** and **From AI review** labels being shorter than GitHub's **Pending** label when you zoom the page or change your browser's font size.
- A comment's number now has a hash, such as **Comment #2**. Your agent understands it with or without the hash.
- **Run AI review** shows before you connect an AI. It then explains how a review works, and **Connect an AI** takes you to **Your AI** in Preferences.
- **Open Preferences** in an error on GitHub goes to the section that fixes it, in the Preferences tab you already have open if there is one.
- Fixed the side panel staying open on the Preferences tab. The tour opens in its own tab.
- Preferences is in a new order: general settings, AI, then your data. The **Conventions** section is gone.
- A pending comment's status menu no longer offers **Resolved**. GitHub's own **Resolve** stays in view there.
- Opening **Files changed** no longer makes the bar jump. The progress tracker appears once, in its final place, when both your comments and the list of files are known.
- Fixed the reply area's background flickering on **Conversation**. It keeps GitHub's colour.
- **Run AI review** now runs your own Claude Code with your review request, so your plugins, skills and permission settings decide how the review is done. The built-in review and its sample conventions are gone. Your settings must allow your AI to read the pull request.
- Better Code Review no longer chooses a model or effort. Your AI's own settings do.
- With the helper and an AI connected, the AI buttons show on GitHub without a further press.
- Tidied **Your AI** and the helper's install steps in Preferences.
- Every comment has a number that never changes, so you can tell your agent "#1 - address, #2 - reword". It needs the helper. See [Comment numbers](docs/guides/comment-numbers.md).
- Removed **Ask AI**. **Copy prompt** on a comment, or on a point in a bot's summary, now has a prompt to ask about it, so you carry on the conversation in your own coding tool.
- Fixed two rows of buttons under an open reply box on classic **Files changed**. Our buttons sit on the left of GitHub's row, and Tab reaches them in the order shown.
- The licence is MIT.
- An AI review passes findings whose comment you deleted back to the AI, asking it not to report them again.
- The built-in review prompts check that the change does what its title and description say.
- Install the helper with one command, copied from Preferences.
- The tour and the welcome page start with **Copy prompt**, which needs no setup.
- Removed the AI review page on the **Checks** tab. The review row still says how many conventions were checked.
- Removed **Insert AI summary** from the Submit review box.
- Removed private notes. Notes you already saved stay in your browser, but are no longer shown.
- Removed **Comments to track**. The bar counts your pending comments and every submitted conversation together.
- Removed export and import of your data. **Delete all data** stays.
- A store install links to **Rate us** (in the Chrome Web Store) at the bottom of the side panel and Preferences.

## 0.1.0

The first release, in beta.

**On its own**

- Mark your pending comments **Needs work** or **Ready**, step through them and see how many are ready.
- Mark conversations **Open**, **Addressed** (private to you) or **Resolved** (on GitHub).
- See what changed since your review, or since one comment.
- Copy a prompt that asks your coding tool to address one comment or all of them.
- Keep private notes, and open files in your editor.
- See your unfinished pull requests and GitHub inbox in a side panel.

**With the helper** (macOS and Linux)

- Jump between the files you haven't viewed, and track the comments left to address and the conversations that need another look.
- Keep your settings in a file.
- Give your AI agent tools for your comments and notes.

**With your own AI**

- Run an AI review. Its comments stay pending until you submit them.
- Improve a comment, ask about it, draft replies and check whether comments were addressed.
- Use Claude Code, Codex (untried with the real program) or an adapter of your own.

The adapter interface and the reviewer contract are both at their first version.
