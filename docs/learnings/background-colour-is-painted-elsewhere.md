# The background you see may belong to another element

**Problem:** Our row under a thread was a different colour from GitHub's reply area beside it.

**What we tried:** Reading the colour from GitHub's row and copying it to ours. The row is often transparent, with the colour painted by a child or a wrapper, so we had to search both ways. We also had to redraw when the theme changed. It still missed Overview, where the reply box is elsewhere.

**What worked:** On the Conversation tab, marking the elements that paint the reply area and setting them all to `var(--bgColor-default)`. The variable follows the theme by itself.

The first version of that rule did not win everywhere, even with `!important`. Repeating the attribute selector raised its specificity.

**Commits:** d5870fe, 13826a1, 3de6ce4, 5d430a0
