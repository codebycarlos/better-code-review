# Walkthrough

Explains a pull request before you read the code. Not shown on GitHub.

It needs an AI that offers it, connected under **Your AI** in Preferences, and the installer's helper. A walkthrough is lost if Chrome closes while it is being written.

## Create one

Open **Review tools** and choose **Create walkthrough with AI**. It appears under the description.

When the author pushes again, the heading says how many commits are new. Press **Update walkthrough** to write a new one. Press **Write again** to replace one that is up to date.

## What is in it

![A walkthrough with a summary, a picture, the points of the ticket, changes outside its scope and a box for each change.](../images/walkthrough.png)

| Part | What it tells you |
|---|---|
| Summary | What the pull request is for, sometimes with a picture |
| Ticket | Each point of the ticket: Met, Partly, Not here or Not sure |
| Changes the ticket did not ask for | Changes that the description and ticket do not mention |
| One box for each change | Before, after, the code and the commits |

**View in Files changed** shows the lines in the diff. **Whole file** opens the file.

The ticket part appears only when an [AI review](ai-review.md) has read the ticket.

The AI can be wrong. Use the walkthrough to decide where to look first, then read the code.

To turn off the walkthrough or its picture, see [AI features](settings.md#ai-features).
