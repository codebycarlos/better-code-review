# On Overview, the reply box is outside the thread

**Problem:** On Overview, our buttons sat in the wrong place and on the wrong background, though Files changed was fine.

**What we tried:** Looking for the reply box inside `[data-testid="review-thread"]`. That holds on new Files changed. On Overview the box is the thread's neighbour, so our colour code never found it.

**What worked:** Walking up from the thread to the nearest parent that also holds a reply box, and stopping before any parent that holds a second thread. Without that stop, we could attach to another conversation.

We also added a small Overview page to the tests. The same component name in two views does not mean the same structure.

**Commit:** 13826a1
