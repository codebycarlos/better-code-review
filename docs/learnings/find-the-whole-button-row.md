# Find GitHub's whole button row, not the box round two buttons

**Problem:** With a classic reply box open, there were two rows of buttons: GitHub's and ours.

**What we tried:** Climbing from a button until we found a parent with two controls, and calling that the row. On classic pages, Cancel and Add review comment sit in a small floated box inside `.form-actions`, so we stopped one level too early.

**What worked:** Using `.form-actions` when there is one, and making it a flex row.

An earlier fix had the same cause. Classic GitHub floats its review tools, so our unfloated buttons ended up to the right of Review changes until we floated them too. Check for floats before inserting anything on a classic page.

**Commits:** 3eb5307, 03717f1
