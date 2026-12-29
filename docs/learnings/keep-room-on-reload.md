# Keep room for your UI while the page loads

**Problem:** On every load of Files changed, GitHub's toolbar drew first. Our buttons then arrived, the toolbar moved and the diff shifted down.

**What worked:** After a full draw, we save the size of our parts in `sessionStorage`, per pull request. On the next load, a style added at `document_start` reserves that space, and we draw our parts once. `turbo:before-render` does the same when GitHub changes page without a reload.

The details that keep it safe:

- Ignore the saved size if the window width has changed.
- Remove the style after four seconds, whatever happens, or at once if the extension is off.
- Remove it before measuring, or you save your own padding.

A first visit has no saved size, so it can still move.

**Commit:** 45452fe (merged in d26bab7)
