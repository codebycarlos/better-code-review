# Tooltips under sticky bars need the top layer

**Problem:** GitHub's sticky bars covered or clipped our tooltips.

**What we tried:** Absolutely positioned tooltips with a `z-index`, plus one-off alignment for buttons near the window's edge. A `z-index` only counts inside its own stacking context, and it cannot escape a parent that clips.

**What worked:** Showing each tooltip with `popover="manual"`, which puts it in the browser's top layer. We place it from the button's position, keep it inside the window and hide it on scroll.

One trap: popovers fire `toggle`, and our menus already listened for that event. The listeners had to ignore toggles from tooltips, or hovering would have counted as a menu opening.

**Commit:** f0de8fc
