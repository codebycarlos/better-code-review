# How conventions work

A convention is something your team has agreed about its code, such as "A name that holds a duration says its unit."

[AI reviews](ai-review.md) check pull requests against them.

## How it works

Your reviewer (the AI you connected, or your own review command) finds the conventions and applies them. It decides where they live. The extension and the helper never look for them.

The reviewer reports two things with a review, and the extension shows them:

- **On a comment:** the convention it rests on, in a **Convention** box.
- **For the review:** how many were checked, that there are none, or that they could not be read. The AI review row under **Reviewers** shows this. **Preferences**, under **Conventions**, shows it for the newest review the helper can read.

To build your own reviewer, see [what a review holds](../reviewer-contract.md).

## Where the bundled adapters look

The Claude and Codex adapters read:

- `AGENTS.md`, `CLAUDE.md` and `REVIEW.md` at the top of the pull request's base branch. Each file counts as one convention.
- `.md` files in a folder on your computer, one convention per file: `~/.local/share/better-code-review/claude/conventions` or `~/.local/share/better-code-review/codex/conventions`.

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
