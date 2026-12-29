# Small inefficiencies add up on large pull requests

**Problem:** Pages with hundreds of files and comments froze while loading. Any change by GitHub made us lay out every thread again.

**What went wrong:**

- Each block measured the page and then wrote styles, forcing a new layout per block.
- We refitted rows that had not moved.
- One CSS rule used `:has()` on an `aria-label`, which added milliseconds to every page change.

**What worked:**

- All blocks measure first, then all write.
- Each row remembers its last measurements and skips the work if they match.
- Whole-page lookups are kept until the page changes.
- The `:has()` rule now matches an attribute we set ourselves.

Measure positions relative to the card. Hidden elements report zeros, so ours seemed to move on every scroll until we special-cased them.

**Commits:** 7c69b79, 78945b0, 44d9192, fee1acf, 9dcb384
