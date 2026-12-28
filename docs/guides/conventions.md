# How to set up conventions

A convention is something your team has agreed about its code, such as "A name that holds a duration says its unit."

[AI reviews](ai-review.md) check pull requests against them.

## Where to put them

The Claude and Codex adapters read:

- `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` at the top of the pull request's base branch. Each file counts as one convention.
- `.md` files in a folder on your computer, one convention per file: `~/.local/share/better-code-review/claude/conventions` or `~/.local/share/better-code-review/codex/conventions`.

[Your own reviewer](connect-your-own-reviewer.md) decides where it reads them from.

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

More are in [`examples/conventions`](../../examples/conventions/README.md).

Two people should be able to read it and agree whether a line of code follows it:

| Hard to check | Easy to check |
|---|---|
| Write clean functions. | A function that changes data does not also return it. |
| Handle errors well. | An error message tells the shopper what to do next. |

Leave out anything your formatter or linter checks.

## What you see in the extension

A comment that comes from a convention shows it in a box.

The **Checks** tab shows how many conventions were checked. Open that row to see them. If a note says one was not read, or only partly read, fix or shorten the file and run the review again.
