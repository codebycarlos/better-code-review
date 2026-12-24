# How to set up conventions

A convention is a rule for code that your team has agreed on, such as "A name that holds a duration says its unit."

Conventions are optional. A good time to write one is when you make the same review comment for the third time.

## Where to put them

Your AI reviewer reads them, so it decides where they live. Many reviewers read a file in the repository, such as `AGENTS.md` or `CLAUDE.md`.

## Write one

Give it a short name, the rule, the reason, and an example.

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

![A pending comment with the AI review label and a Convention box.](../images/comment.png)

The **Checks** tab lists every convention, broken ones first.

If it says the conventions could not be read, open the file named in the note, check that your clone is up to date, and run the review again.
