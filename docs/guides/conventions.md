# Conventions

Better Code Review doesn't check conventions. Your AI does, and Better Code Review shows you what it reports.

A convention is something your team has agreed about its code, such as "A name that holds a duration says its unit."

## What you see

When your AI writes a pending comment during an [AI review](ai-review.md), it can say the comment is about a convention. That convention then shows in a bubble under the comment, closed until you open it. The bubble is only visible to you.

The AI review row under **Reviewers** also shows what your AI reported: how many conventions it checked, that there are none, or that it couldn't read them.

## Where conventions live

Wherever your AI already reads them, such as `AGENTS.md`, `CLAUDE.md`, a skill or a plugin. Better Code Review and its helper never look for them.

## Writing one

If you don't have any yet, give each one a short name, what to do, the reason, and an example.

````markdown
# Names say the unit

A name that holds a number with a unit says the unit.

Why: `350` can be pence or pounds. A wrong guess charges the wrong price.

Right:

```ts
const deliveryInPence = 350
```

Wrong:

```ts
const deliveryPrice = 350
```

Does not apply to: numbers with no unit, such as a count of items.
````

More are in [`examples/conventions`](../../examples/conventions/README.md).

Two people should be able to read one and agree whether a line of code follows it:

| Hard to check | Easy to check |
|---|---|
| Write clean functions. | A function that changes data does not also return it. |
| Handle errors well. | An error message tells the shopper what to do next. |

Leave out anything your formatter or linter checks.

To connect a different AI, see [the adapter interface](../../interface/INTERFACE.md).
