# A sticky row stops where its parent ends

**Problem:** On classic Files changed, our row came unstuck after the first file.

**What we tried:** Inserting it straight before the first file. Classic GitHub wraps files in `copilot-diff-entry` and `.js-diff-progressive-container`, so our row ended up inside a wrapper. A sticky element only sticks while its parent is on screen.

**What worked:** Walking up from the first file until the parent is no longer one of those wrappers, then inserting there.

Test sticky UI by scrolling past at least two files. With one short file, the wrong parent looks fine.

**Commit:** a332bf5
