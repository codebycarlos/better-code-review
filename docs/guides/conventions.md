# Conventions

Better Code Review doesn't check conventions. Your agent does, and Better Code Review shows you what it reports.

## What you see

During an [agent review](ai-review.md), your agent can say that a pending comment is about a convention. The convention then shows in a bubble under the comment, closed until you open it. The bubble is only visible to you.

The agent review row under **Reviewers** also shows whether your agent checked any conventions.

## How your agent reports it

Your agent adapter adds a `convention` to the finding behind the comment:

```json
{"id": "f1",
 "body": "`total` is never reset, so the second basket starts with the first one's price.",
 "convention": {"title": "Reset state when clearing", "source": "AGENTS.md"}}
```

[The adapter interface](../../interface/INTERFACE.md#reviews) lists every field.
