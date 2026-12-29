# Use one sticky row, not two that swap

**Problem:** Our comment row sat above the files, and a thinner copy appeared under GitHub's bar once you scrolled past it. File headers jumped at the swap.

**What we tried:** First we made the headers leave room for the second row before it showed, and moved keyboard focus from one copy to the other. That stopped the header jump but left two rows to keep in step.

**What worked:** One row with `position: sticky`. The rewrite removed more code than it added, and there was no swap left to hide.

If you are writing code to disguise a handover between two copies of a control, try having one copy.

**Commits:** b7f7c4e, 40e45e1, e0ebd27
