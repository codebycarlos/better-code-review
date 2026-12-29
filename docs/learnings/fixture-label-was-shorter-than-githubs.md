# The reaction row's label was longer on GitHub

**Problem.** The annotate pencil sat above the convention on the new Files changed and Overview, not beside the reaction button. We looked for a toolbar labelled exactly `Reactions`. GitHub labels it `Reactions for sam's comment, ...`, so the pencil went to its fallback place. The stories and the test used the short label, so they passed.

**What worked.** GitHub's public script files show how the row is built. We match the start of the label, and the stories now have GitHub's label and nesting.

**Do this.** Match the fixed start of a label, never all of it. Copy labels and nesting from GitHub's page or scripts, not from the selector you are testing.
