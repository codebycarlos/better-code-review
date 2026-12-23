# How to set up conventions

A convention is a rule for code that your team agreed on and wrote down. For example: "A name that holds a duration says its unit."

## Do you need any?

No. Conventions are optional. AI reviews work without them, and your reviewer then uses its own judgement. A good time to write one is when you make the same review comment for the third time.

## Who reads them

Your **AI reviewer** reads your conventions. The extension never reads them. So where you save them, and in what form, depends on your reviewer. Many reviewers read a file in the repository, such as `AGENTS.md` or `CLAUDE.md`. Look in your reviewer's documentation.

## Write your first one

Choose something your team already agrees on. One small, clear convention is better than a long list.

A good convention has a short name, the rule in one or two sentences, the reason, and an example of right and wrong code. Say when it does not apply.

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

## Try some

[`examples/conventions`](../../examples/conventions/README.md) holds a small invented set for a made-up online shop. Point your reviewer at it to see how conventions show up.

## Make them easy to check

Could two people read it and agree whether a line of code follows it?

| Hard to check | Easy to check |
|---|---|
| Write clean functions. | A function that changes data does not also return it. |
| Handle errors well. | An error message tells the shopper what to do next. |
| Test everything important. | A bug fix comes with a test that fails without it. |

Leave out what a formatter or linter already checks. Leave out what your team does not agree on yet. If people often ignore a convention, change it or delete it.

## What you see in the extension

**Under a comment.** When a comment comes from a convention, a box shows its title and text. A long one shows its start, with **Show more**. You can close the box. It stays closed until you leave the page.

![A pending comment with the AI review label and a Convention box.](../images/comment.png)

**In Preferences.** After a review, your reviewer can report one of three states:

| Your reviewer reports | Preferences says |
|---|---|
| `used` | How many conventions were checked, and when |
| `none` | None set up. AI reviews still work |
| `not_loaded` | Set up, but the last review could not read them |

**On the Checks tab.** Open the Conventions row to see each convention: the broken ones first, then the rest by section. A reviewer that did not save the list gives only the count. With `none`, one line says that none were checked. With `not_loaded`, it says that the conventions could not be loaded, with your reviewer's note.

If you see "could not read them", read the note, look at the file it names, check that your clone is up to date, and run the review again.

## If you build a reviewer

Report conventions in the review file, and never report `none` when reading them failed. See the [reviewer contract](../reviewer-contract.md).
