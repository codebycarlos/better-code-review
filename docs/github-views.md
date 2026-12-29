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
| Beside the collapsed input | Nothing, in the saved pending thread | GitHub's **Resolve**, in the same flex row, on a pending thread too. We hide it only where our status menu holds **Resolved**, which a pending comment's does not |

The saved Overview thread is invented and cut down, so check spacing and colour there on the live page.

The classic pages use `.review-thread-reply`. On classic Files changed, `.review-thread-component` is a bordered box holding it and `.inline-comment-form-container`, and **Resolve conversation** is a form of its own below. A new comment has the same form, in `tr.inline-comments`.

## The reply box expands

| | Collapsed | Expanded |
|---|---|---|
| New pages | One `button`, `CompactCommentInputContainer__`, reading "Write a reply". It is not a text field. | GitHub's editor, then a row with **Cancel** and **Add review comment** |
| Classic pages | The avatar and a "Reply…" button, `.review-thread-reply-button` | `.inline-comment-form-container` gains `open` and shows `form.js-inline-comment-form`: a bordered `.CommentBox`, then `.form-actions` with **Cancel** and **Add review comment**, inside a floated `div.float-right` |
| Background | `bgColor-inset`, darker than the page in dark mode | Not in a saved page, so check it live |

`tests/browser/resolve.spec.ts` draws the classic expanded box. No saved page or story has the new pages' expanded box, so check it live.

GitHub never closes its reply box when it loses focus. The new pages close it on **Cancel**, and the classic ones on **Cancel**, or on Escape while it is empty. **What should change?** has no Cancel, so it goes back to one line when you leave it empty.

On **Files changed**, `overlay.css` lays the collapsed box out like **What should change?**: 32px high, 16px from each side, on the card's own background, with no avatar. The expanded box is GitHub's own. On **Overview** both are GitHub's own.

## What goes wrong

- **Two rows of buttons.** Our buttons join GitHub's row, through `inComposer()` and `inReply()`, with or without **What should change?**: the field sits above the row. AI's buttons move into the same row. A visible `form.js-resolvable-timeline-thread-form` is a row of its own, so `overlay.css` hides it where our status menu holds **Resolved**.
- **A box in a box.** GitHub's thread, its article and its editor are already bordered. Our card adds separators and header bars inside them, never a second border.
- **Boxes that touch.** On new Files changed, the collapsed box has only 8px of padding (`p-2`), in its own colour. Any gap below that must come from us.
- **Different widths.** Our block and GitHub's reply box each have their own side padding. Measure GitHub's box in each view rather than using one fixed inset.
- **Late moves.** When GitHub's reply box opens or closes, `block.ts` moves our row inside a `MutationObserver` callback, before the browser paints. Never put a wait or the redraw loop's debounce in front of that move.
- **Moved nodes.** Insert beside GitHub's elements or restyle them. `block.ts` does not move them.
- **Focus.** On new Files changed, a thread is `aria-hidden` until you enter it. `follow()` keeps our controls out of the Tab order until then.
