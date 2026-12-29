# GitHub's comment views

A review comment is built differently on Files changed and on Overview, and GitHub's reply box changes shape once you use it. A change that looks right in one view can be wrong in another.

This page comes from `extension/content/block.ts`, `extension/content/anchors/` and the saved pages in `tests/browser/fixtures/`. GitHub changes its page without notice, so trust the live page over this one.

## Checklist

Check every change to comment UI in each view:

- [ ] Files changed, with the reply box collapsed
- [ ] Files changed, with the reply box expanded, both empty and with text in it
- [ ] Files changed, on your own pending comment set to **Needs work**, so **What should change?** shows, with the reply box collapsed and expanded
- [ ] Overview, with all of the above

In each one:

- [ ] There is one row of buttons, at the bottom.
- [ ] The text boxes have the same left and right edges.
- [ ] Nothing touches the reply box.

## Overview and Files changed

GitHub calls the first tab **Overview** when its preview is on, and **Conversation** when it is off. Files changed also has a new (React) version and a classic one.

| | New Files changed | Overview |
|---|---|---|
| Address | `/pull/<n>/files` or `/changes` | `/pull/<n>` |
| `layout.kind()` | `react` | `preview` |
| Reply box | `#react-issue-comment-composer` | `[class*="composer__"]` |
| Where it is | Inside the thread's `ReviewThreadContainer__` | Beside `[data-testid="review-thread"]`, not in it |
| What we treat as the card | `[data-testid="review-thread"]` | The parent of both the thread and the reply box, found by `withComposer()` |
| Beside the collapsed input | Nothing, in the saved pending thread | GitHub's **Resolve**, in the same flex row |
| Reply area's colour | Left as GitHub paints it | Set to the page colour by `plainReply()` |

The saved Overview thread is invented and cut down, so check spacing and colour there on the live page.

The classic pages use `.review-thread-reply`. On classic Files changed it holds `.inline-comment-form-container`, and **Resolve conversation** has a row of its own below.

## The reply box expands

| | Collapsed | Expanded |
|---|---|---|
| New pages | One `button`, `CompactCommentInputContainer__`, reading "Write a reply". It is not a text field. | GitHub's editor, then a row with **Cancel** and **Add review comment** |
| Classic pages | A "Reply…" button | `.inline-comment-form-container` gains `open` |
| Background | `bgColor-inset`, darker than the page in dark mode | Not in a saved page, so check it live |

No saved page or story has the expanded box, so tests and Storybook will not show a problem with it. Its names above come from the comments and selectors in `block.ts`.

## What goes wrong

- **Two rows of buttons.** Our buttons normally join GitHub's row, through `inComposer()` and `inReply()`. As of December 2026, `barSpot()` skips both while **What should change?** shows and gives ours a separate row. Once the reply box expands, GitHub's row shows too.
- **Boxes that touch.** On new Files changed, the collapsed box has only 8px of padding (`p-2`), in its own colour. Any gap below that must come from us.
- **Different widths.** Our block and GitHub's reply box each have their own side padding. Measure GitHub's box in each view rather than using one fixed inset.
- **Moved nodes.** Insert beside GitHub's elements or restyle them. `block.ts` does not move them.
- **Focus.** On new Files changed, a thread is `aria-hidden` until you enter it. `follow()` keeps our controls out of the Tab order until then.
