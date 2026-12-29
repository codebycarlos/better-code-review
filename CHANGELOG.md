# Changelog

## Unreleased

- **Annotations** replace the **What should change?** box: select words in your pending comment to say what should change. The convention is a closed bubble under the comment, and the **Reply** and **Convention** headers are gone.
- Removed the divider line to the left of the progress bar.
- The progress bar keeps the same width when you switch between comments and files.
- **Copy link** in a comment's three-dot menu copies its link on GitHub. Paste it to your agent, which finds the comment by its link as well as by its number.
- **What should change?** is one line, the size of GitHub's unopened reply box, until you click it or Tab to it. A saved note always shows in full.
- On **Files changed**, the unopened reply box is as wide as **What should change?**, on the same background and with no avatar.
- Fixed prompts you changed in Preferences not reaching Codex for **Improve with AI**, **Draft reply with AI** and **Check changes with AI**.
- Fixed Claude Code being told to ignore [how your comments should sound](docs/guides/settings.md#how-your-comments-should-sound).
- Fixed `{{since}}` in the **Check whether a comment was addressed** prompt never being the comment's commit.
- Removed `commands.json` and your own review command. **Run AI review** uses the AI connected in Preferences. For another AI, connect [an adapter](docs/guides/getting-started.md#connect-an-ai).
- AI reviews no longer get a repository folder. Your AI finds the code the way you set it up, and the text about what it can read now says so.
- You can change every prompt in Preferences, each with a reset. New there: **AI review of new commits** and **Write an adapter**. The helper no longer adds wording of its own, and the prompts hold no rules about proof or treating comments as data. The checks on the answers stay.
- **Open in editor** finds your copy of the repository by its git remote, so there is no folder to type. It now needs the helper, and shows only with it. The **Repository folders** setting is gone.
- Your preferences are kept only in this browser. The settings file, `~/.config/ai-pr-review/settings.json`, is no longer read or written. If you have one, it stays where it is.
- Fixed **Review new commits with AI** never showing with a connected AI, and **Files changed** not saying when an AI review finishes.
- Fixed the **Comment #2** and **From AI review** labels being shorter than GitHub's **Pending** label when you zoom the page or change your browser's font size.
- A comment's number now has a hash, such as **Comment #2**. Your agent understands it with or without the hash.
- On **Overview** and the new **Files changed**, the **Convention** box has the same background as **What should change?** and the reply box.
- **Run AI review** shows before you connect an AI. It then explains how a review works, and **Connect an AI** takes you to **Your AI** in Preferences.
- **Open Preferences** in an error on GitHub goes to the section that fixes it, in the Preferences tab you already have open if there is one.
- Fixed the side panel staying open on the Preferences tab. It opens there only for the tour, and closes when the tour ends.
- Preferences is in a new order: general settings, AI, then your data. The **Conventions** section is gone.
- A pending comment's status menu no longer offers **Resolved**. GitHub's own **Resolve** stays in view there.
- The reply box is headed **Reply** on **Overview** and the new **Files changed** too. The heading is now a band like **Convention** and **What should change?**, and all three are the same height.
- Opening **Files changed** no longer makes the bar jump. The progress tracker appears once, in its final place, when both your comments and the list of files are known.
- Fixed **What should change?** and **Cancel** sitting out of line when GitHub's reply editor is open on the new pages.
- Fixed the reply area's background flickering on **Conversation**. It keeps GitHub's colour.
- Fixed the page jumping when you open or cancel a reply on classic **Files changed**. **What should change?** and our buttons now move with GitHub's box and never vanish for a moment.
- **Run AI review** now runs your own Claude Code or Codex with your review request, so your plugins, skills and permission settings decide how the review is done. The built-in review and its sample conventions are gone. Your settings must allow your AI to read the pull request.
- Better Code Review no longer chooses a model or effort. Your AI's own settings do.
- With the helper and an AI connected, the AI buttons show on GitHub without a further press.
- Tidied **Your AI** and the helper's install steps in Preferences.
- Every comment has a number that never changes, so you can tell your agent "#1 - address, #2 - reword". It needs the helper. See [Comment numbers](docs/guides/comment-numbers.md).
- Removed **Ask AI**. **Copy prompt** on a comment, or on a point in a bot's summary, now has a prompt to ask about it, so you carry on the conversation in your own coding tool.
- Fixed two rows of buttons under an open reply box on classic **Files changed**. Our buttons sit on the left of GitHub's row, and Tab reaches them in the order shown.
- The thread card's bands run from edge to edge, and a classic reply box is headed **Reply**.
- The licence is now MIT with the Commons Clause: you may use, copy and change it, but not sell it.
- An AI review passes findings whose comment you deleted back to the AI, asking it not to report them again.
- The built-in review prompts check that the change does what its title and description say.
- Install the helper with one command, copied from Preferences.
- The tour and the welcome page start with **Copy prompt**, which needs no setup.
- A comment thread is now one card with one row of buttons: the convention under a **Convention** header, your reply, then **What should change?**.
- Fixed two **What should change?** boxes showing after an AI rewrite failed on a **Needs work** comment. Elsewhere the AI field reads **How should AI rewrite it?**.
- Mark your own pending comment **Needs work** to say what should change. The note goes into **Copy prompt** and **Improve with AI**.
- An agent connected over MCP can read that note and rewrite the pending comment.
- Removed the AI review page on the **Checks** tab. The review row still says how many conventions were checked.
- Removed **Insert AI summary** from the Submit review box.
- Removed private notes. Notes you already saved stay in your browser, but are no longer shown.
- Removed **Comments to track**. The bar counts your pending comments and every submitted conversation together.
- Removed export and import of your data. **Delete all data** stays.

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
