# Feature matrix

What each feature needs. The helper is installed by `./install`. Features that start the AI also need an AI connected under **Your AI** in Preferences. Until then, GitHub's pages draw nothing about AI, apart from AI reviews already saved. "Reviewer" means a program that follows [the reviewer contract](reviewer-contract.md).

| Feature | Helper | A saved review file | `review` command | `answer` command |
|---|---|---|---|---|
| View changes since my review, on Conversation | No | No | No | No |
| View changes since this comment, on Conversation | No | No | No | No |
| AI review row under Reviewers | Yes | Yes | No | No |
| Findings, summary, what was checked on the Checks tab | Yes | Yes | No | No |
| Convention box under an AI comment | Yes | Yes | No | No |
| Run AI review, Stop, Try again | Yes | No | Yes | No |
| Copy comments not added | Yes | Yes | No | No |
| Create walkthrough with AI, Go to walkthrough, Update walkthrough with AI | Yes | No | No | Yes |
| Improve, Ask AI, Draft reply, Check with AI, walkthrough | Yes | No | No | Yes |
| Improve with AI (Try again, Cancel, Close, Update comment, Undo), Improve all marked comments (Improve comments with AI) | Yes | No | No | Yes |
| Ask AI about this comment | Yes | No | No | Yes |
| Draft reply with AI, Draft N replies with AI, Reply | Yes | No | No | Yes |
| Check with AI, Check with AI what was addressed | Yes | No | No | Yes |
| Set status on a posted comment (Addressed, Clear status) | Yes | No | No | No |
| Review new commits with AI (the command must take `{since}`) | Yes | No | Yes | No |
| Points hidden in a code review bot's summary, with Copy prompt | Yes | No | No | No |
| Edit and delete your own pending AI comments | Yes | Yes | No | No |
| Copy prompt, Set status (and Clear status), Next comment, Previous comment | Yes | No | No | No |
| Finish your review on Conversation, and the toolbar number of pull requests with unsubmitted comments | Yes | No | No | No |
| Move through unresolved comments, with the Show unresolved and Show pending button and See the first outdated | Yes | No | No | No |
| Add private note, Open in your editor | Yes | No | No | No |
| Actions menu: Delete all AI comments | Yes | No | No | No |
| Popup and notes | Yes | No | No | No |

Draft reply with AI and Check with AI each have a switch in Preferences, on by default. Off: nothing is drawn and nothing starts.
