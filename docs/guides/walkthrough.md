# Walkthrough

A walkthrough explains a pull request before you read the code. It is for you: nothing is added to the pull request.

It is part of the extension, so it works with or without an AI review. It needs an [`answer` command](connect-your-own-reviewer.md#6-turn-on-the-other-ai-buttons).

## Create one

Open **Actions** and choose **Create walkthrough with AI**. Nothing runs until you do, and nothing is shown on the page before that. The walkthrough then appears under the description. You can press **Cancel** while it is written. **Actions** also has **Go to walkthrough**.

It is kept on your computer. The heading says which commit it was written for, and you can fold it. When the author pushes again, you still see it, with the number of new commits. Press **Update** to make a new one.

## What is in it

![A walkthrough with a summary, a picture, the points of the ticket, changes outside its scope and a box for each change.](../images/walkthrough.png)

| Part | What it tells you |
|---|---|
| Summary | What the pull request is for, sometimes with a picture |
| Does it do what the ticket asks? | How many points are met. Only when an AI review read the ticket |
| Ticket | Each point: Met, Partly, Not here or Not sure |
| Potentially out of scope | Changes that the description and ticket do not mention |
| One box for each change | Before, after, the code and the commits |

"Potentially out of scope" does not mean that something is wrong. Ask the author.

Open a box to see its code. **View in Files changed** shows the lines in the diff, and **Whole file** opens the file. Changes that fit nowhere else are in **Other changes**. A file that is too long to read in full is named.

## The ticket

The extension does not read tickets. Your AI reviewer does, if it can. The section appears only when an AI review of this pull request reports a ticket. It also says when no ticket is linked, or when the ticket could not be read.

## The picture

The picture shows how the change works. Parts that changed are marked **Changed**. It has its own switch, **Picture in the walkthrough**, in Preferences.

## Check what it says

An AI writes the walkthrough, and it can be wrong. Use it to decide where to look first, then read the code.

To turn it off, clear **Walkthrough** in [Preferences](settings.md#ai-features).
