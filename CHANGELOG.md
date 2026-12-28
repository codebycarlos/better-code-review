# Changelog

## Unreleased

- Preferences: **Prompts** lists every prompt and lets you change its wording, with placeholders and **Reset to default**. The AI review prompt has moved there. A connected AI is sent your prompts too. A review prompt you had changed, in the browser or the settings file, has to be saved again.
- Preferences: a switch for a feature your AI does not offer cannot be changed, and keeps your setting.
- Preferences: **Conventions** is one status line. The switches say what has to be set up for them.
- Removed: the walkthrough, with its button, box, switch and tour step. Walkthroughs saved in the browser stay until you press **Delete all data** or remove the extension.
- The sample reviewers read `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` from the pull request's base branch with nothing to set up, and setup no longer adds sample conventions. A convention says where it is written.
- Fixed in the sample reviewers: a convention is only called followed when it was checked, and one unreadable convention file no longer drops the rest.
- Fixed: on classic Files changed, code no longer shows through or between the rows stuck at the top as you scroll. GitHub's toolbar now stays solid and one height, with or without the comment row, which is part of it, so GitHub's status badge and title no longer appear there.
- With the helper, your preferences are also in a settings file, `~/.config/ai-pr-review/settings.json`, which you or your AI coding tool can edit. Preferences can open it and copy a prompt that fills in your repository folders.
- Preferences: the title is **Preferences**, **All AI features** turns the AI switches on or off together, and the page says what AI features need and why repository folders are asked for.
- The helper can be installed without cloning: Preferences, under **Helper**, has a download and one command for installing and updating it, on macOS and Linux. It checks again by itself.
- A clone can install the helper for the Chrome Web Store extension with `./install --extension-id ID`.
- A helper set up for another copy of the extension is no longer reported as not installed.
- Uninstalling also removes the earlier copies kept for going back, and says what is kept.
- Fixed in Preferences: **Replay tour** looks like a button, the folder-removing sentence shows only when there are folders, and **Your AI** no longer says AI reviews are set up separately.
- Fixed: on Files changed, the comment row above the files now sticks under GitHub's toolbar, so nothing appears late or jumps as you scroll. It stays one line down to 320px, with what does not fit in its menu.
- The toolbar icon no longer carries a badge, neither the count of pull requests nor **OFF**.
- The sticky bar no longer says how many comments have a status. The bar of segments and the count stay.
- **Needs work** is now yellow rather than blue, both the dot and its striped segment.
- The toolbar icon now opens the side panel, which holds the on/off switch, **Preferences**, warnings and everything else the popup did. The popup is gone.
- Fixed: a menu under a comment no longer closes by itself just after the page loads.
- Fixed: controls show at once on a pull request instead of after the helper has answered, with **Loading comments** until it does. A revisit starts from the last read.
- AI review uses your own `review` command from `commands.json` when you have one. With none, it uses the AI you connect in Preferences. Its reviews show on the side panel's cards.
- Stepping through comments: a **Step through** switch with both counts replaces the **Show unresolved** button, and **Go to comment** returns to the current one.
- **Actions** menu and messages: messages can be dismissed and are read out, **Delete AI comments** is set apart, and the menu stays inside the window.
- AI review: the page says when a review is running and finished, and **Run AI review** is unavailable while one runs.
- High contrast, forced colours and narrow windows: the comment row, menus and switch stay readable.
- Connecting an AI: choose **Claude Code** to copy its three setup commands with your extension ID filled in. A connection that is not found is no longer kept.
- Preferences: **Allow the helper** has its own button, the AI settings are in one **AI (optional)** section, and setting up a reviewer by hand is under **Advanced**.
- **Run AI review** shows when your own command can run it, with or without a connection.
- Fixed: the toolbar popup always keeps **Preferences**, Import no longer discards unsaved typing, and folder errors name the repository.
- On Files changed, the Previous comment and Next comment row sits directly under GitHub's toolbar buttons, level with the right edge of the review button.
- **Your AI** in Preferences says what connecting is and how to do it, and the toolbar's **Set up Your AI** can be dismissed.
- Finish your review on the Conversation tab.
- Previous comment and Next comment also move through unresolved comments.
- Pending counts clear after you submit a review.
- **View changes since my review** on the Conversation tab opens the commits added after your newest review. **View changes since this comment**, in the menu of your own comment, does the same from that comment's review, at its file.
- Fixed: **See what changed** on the AI review row showed unrelated changes after a force push. It now leaves out changes merged from the main branch, and is not shown when the reviewed commit was rewritten away.
- Statuses, private notes and unsent drafts are now kept in the browser and need no helper. Data the helper saved is not moved over.
- Open in editor is now a link. Choose your editor and each repository's folder.
- You can export and import your data in Preferences.
- Improve with AI uses the AI you connect in Preferences, and puts its suggestion in GitHub's comment box.
- The helper no longer searches your disk for clones, and `ai-pr-review reply save` has been removed.
- Nothing is read on GitHub until you agree on a page that opens after install. Connecting an AI asks first and says what is sent.
- The privacy page matches what the extension does.
- `python3 scripts/package.py` builds the zip for the Chrome Web Store.
- The side panel has an Inbox: the pull requests that need your review, need action or are ready to merge. It asks GitHub with your browser's sign-in when you open the panel. Long sections are read page by page, up to 100, and say when the list is not whole.
- Ask AI uses the AI you connect in Preferences too.
- Draft reply with AI and Check with AI use it too. They no longer use the `answer` command.
- Text sent to the AI loses HTML comments and hidden characters from diffs and commit messages, and the Claude sample keeps protocol-relative links out of pending comments.
- Fixed: two AI reviews made in the same second could be listed in either order.
- Fixed: what you type in a draft reply now reaches the AI as your notes when you draft again, and Improve with AI on a reply is given the thread and the code.

## Reviewer contract, format 1

- First version.
- The page shows the newest finished review made at its commit. A running or failed review never replaces it.
- A broken review file is named on its pull request, with the reason. The check command explains the rest.
- File names must start with a letter, a digit or `_`.
- `message` shows in any `state`.
- Comment counts come from `added` and `not_added`, with the first `why` shown as written.
- Delete all AI comments finds a review by its `id` and keeps any comment whose words have changed.
- The `answer` command gets only the environment variables it needs to run and sign in. Give it no tools.
- The `answer` command gets `CLAUDE_CODE_DISABLE_ARTIFACT=1`, and the safe Claude line also turns off connected tools.
- The old archive and note requests are gone. `get_part` now has two parts, `tab` and `conventions`.
