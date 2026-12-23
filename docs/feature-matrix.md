# Feature matrix

What each feature needs. The helper is installed by `./install`. "Reviewer" means a program that follows [the reviewer contract](reviewer-contract.md).

| Feature | Helper | A saved review file | `review` command | `answer` command |
|---|---|---|---|---|
| AI review row under Reviewers | Yes | Yes | No | No |
| Read findings, summary, what was checked on the Checks tab | Yes | Yes | No | No |
| Convention box under an AI comment | Yes | Yes | No | No |
| Run AI review, Stop, Try again | Yes | No | Yes | No |
| Improve, Ask AI, Draft reply, Check with AI, walkthrough | Yes | No | No | Yes |
| Improve with AI (Try again, Cancel, Dismiss, Update comment, Undo), Improve all marked comments (Improve comments with AI) | Yes | No | No | Yes |
| Ask AI about this comment | Yes | No | No | Yes |
| Draft reply with AI, Draft N replies with AI, Reply | Yes | No | No | Yes |
| Drafts saved by `ai-pr-review reply save`, shown under their comment, and Reply | Yes | No | No | No |
| Check with AI if addressed, Check with AI what was addressed | Yes | No | No | Yes |
| Set status on a posted comment (Addressed, Clear status) | Yes | No | No | No |
| Review new commits (the command must take `{since}`) | Yes | No | Yes | No |
| Points hidden in a code review bot's summary, with Copy prompt | Yes | No | No | No |
| Edit and delete your own pending AI comments | Yes | Yes | No | No |
| Copy prompt, Set status (and Clear status), Next comment | Yes | No | No | No |
| Add private note, Open in your editor | Yes | No | No | No |
| Actions menu: Delete all AI comments | Yes | No | No | No |
| Popup and notes | Yes | No | No | No |

Updated for release 3b: the extension has its own repository and installer.

Draft reply with AI and Check with AI each have a switch in Preferences, on by default. Off: nothing is drawn and nothing starts.
