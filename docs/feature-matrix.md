# Feature matrix

What each feature needs. The helper is installed by `./install`. Improve with AI and Ask AI need no helper: they use the AI connected under **Your AI** in Preferences. Draft reply with AI and Check with AI use it too, and need the helper to read the thread. The walkthrough uses Your AI and needs the helper. Run AI review uses Your AI, and needs the helper to show the row. The helper also needs Chrome's permission, which is asked when you press Connect under Your AI. "Reviewer" means a program that follows [the reviewer contract](reviewer-contract.md).

| Feature | Helper | A saved review file | `review` command | `answer` command |
|---|---|---|---|---|
| View changes since my review, on Conversation | No | No | No | No |
| View changes since this comment, on Conversation | No | No | No | No |
| AI review row under Reviewers | Yes | Yes | No | No |
| Findings, summary, what was checked on the Checks tab | Yes | Yes | No | No |
| Convention box under an AI comment | Yes | Yes | No | No |
| Run AI review, Stop, Try again, Run AI review again (when the conventions were not loaded) | Yes, and Your AI | No | Yes, or Your AI | No |
| Copy comments not added | Yes | Yes | No | No |
| Create walkthrough with AI, Go to walkthrough, Update walkthrough with AI | Yes, and Your AI | No | No | No |
| Improve, Ask AI | No, needs Your AI | No | No | No |
| Draft reply, Check with AI | Yes, and Your AI | No | No | No |
| walkthrough | Yes, and Your AI | No | No | No |
| Improve with AI (Try again, Cancel, Close, Update comment, Undo), Improve all marked comments (Improve comments with AI) | No, needs Your AI | No | No | No |
| Ask AI about this comment | No, needs Your AI | No | No | No |
| Draft reply with AI, Draft N replies with AI, Reply | Yes, and Your AI | No | No | No |
| Check with AI, Check changes with AI | Yes, and Your AI | No | No | No |
| Set status on a posted comment (Addressed, Clear status) | Yes | No | No | No |
| Review new commits with AI (the connected AI must offer it) | Yes, and Your AI | No | No | No |
| Points hidden in a code review bot's summary, with Copy prompt | Yes | No | No | No |
| Edit and delete your own pending AI comments | Yes | Yes | No | No |
| Copy prompt for all pending comments: Prompt to address these comments, Prompt to improve the wording | Yes | No | No | No |
| Copy prompt, Set status (and Clear status), Next comment, Previous comment | Yes | No | No | No |
| Review in codespace (moved into Review tools), Hide GitHub Copilot | Yes | No | No | No |
| Finish your review on Conversation, and the side panel's list of pull requests with unsubmitted comments | Yes | No | No | No |
| Move through unresolved conversations, with the Pending comments and Unresolved conversations switch and **See outdated conversation** for each outdated one | Yes | No | No | No |
| Add private note, Open in your editor | Yes | No | No | No |
| Review tools menu: Delete all AI comments | Yes | No | No | No |
| Delete all data, in Preferences | Yes | No | No | No |
| Tour in the side panel, from the Help menu (?) or Replay tour in Preferences: Before, After, Play, Pause, Back, Next, Skip tour, Done | No | No | No | No |

Draft reply with AI and Check with AI each have a switch in Preferences, on by default. Off: nothing is drawn and nothing starts.
