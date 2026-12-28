# How to set up conventions

A convention is something your team has agreed about its code, such as "A name that holds a duration says its unit."

Conventions are optional, and the extension works without them. Only AI reviews use them, so you need the [helper](getting-started.md#install-the-helper) and [an AI reviewer](ai-review.md) first.

A good time to write one is when you make the same review comment for the third time.

## Where to put them

Your AI reviewer reads them, so it decides where they live.

The Claude and Codex adapters read `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` from the top of the pull request's base branch, with nothing to set up. Each file counts as one convention. Because they come from the base branch, a pull request cannot change the conventions it is checked against. A very long file is only partly read, and the review says so.

For conventions you do not want in the repository, each one also reads a folder on your computer. Its README says where.

## Write one

Give it a short name, what to do, the reason, and an example.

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

There are more in [`examples/conventions`](../../examples/conventions/README.md).

Two people should be able to read it and agree whether a line of code follows it:

| Hard to check | Easy to check |
|---|---|
| Write clean functions. | A function that changes data does not also return it. |
| Handle errors well. | An error message tells the shopper what to do next. |
| Test everything important. | A bug fix comes with a test that fails without it. |

Leave out anything your formatter or linter already checks.

## What you see in the extension

A comment that comes from a convention shows it in a box.

The **Checks** tab shows how many conventions were checked. Open that row to see those the reviewer listed, broken ones first. The Claude and Codex adapters list each one they can vouch for.

A note on the row names anything that could not be read, or was only partly read. Fix the file it names and run the review again.
