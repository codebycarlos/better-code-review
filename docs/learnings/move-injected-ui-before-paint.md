# Move your injected UI before the browser paints

**Problem:** On classic Files changed, opening or cancelling a reply made the page jump. GitHub changed its box, and our buttons caught up a moment later or briefly vanished.

**What we tried:** Leaving the move to our normal redraw pass, which waits for page changes to stop. That wait let a frame with the wrong layout reach the screen.

**What worked:** A `MutationObserver` on each thread card, which moves our row inside its callback. The callback runs before the next paint, so both changes show together. Keep timers and debounces out of that path.

The test samples the layout after every painted frame for 700ms and fails if any frame differs from the final one. Checking only the end state would have missed the bug.

**Commit:** 97c925c
